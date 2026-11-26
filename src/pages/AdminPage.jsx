import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import Alert from '../components/Alert.jsx'
import Card from '../components/Card.jsx'
import EnvErrorAlert from '../components/EnvErrorAlert.jsx'
import PageHeader from '../components/PageHeader.jsx'
import { useAuth } from '../lib/auth.jsx'
import { formatCompactPercent, formatDate, formatPrice } from '../lib/format.js'
import {
  getAllLatestPricesMap,
  getCrops,
  getMarkets,
  getPendingPrices,
  importPricesBatch,
  updatePriceStatuses,
} from '../lib/prices.js'
import { isSupabaseConfigured } from '../lib/supabase.js'

const BATCH_SIZE = 200

function getTodayIso() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function isValidIsoDate(dateStr) {
  const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const dt = new Date(Date.UTC(year, month - 1, day))
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  )
}

function parseCsvRows(text) {
  const rows = []
  let currentRow = []
  let currentField = ''
  let inQuotes = false

  const cleaned = String(text || '').replace(/^\uFEFF/, '')

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i]

    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          currentField += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        currentField += ch
      }
      continue
    }

    if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      currentRow.push(currentField.trim())
      currentField = ''
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && cleaned[i + 1] === '\n') {
        i++
      }
      currentRow.push(currentField.trim())
      currentField = ''
      if (currentRow.some((cell) => cell !== '')) {
        rows.push(currentRow)
      }
      currentRow = []
    } else {
      currentField += ch
    }
  }

  currentRow.push(currentField.trim())
  if (currentRow.some((cell) => cell !== '')) {
    rows.push(currentRow)
  }

  return rows
}

function validateCsvDataset(rawText, crops, markets, todayIso) {
  const rawRows = parseCsvRows(rawText)
  if (rawRows.length === 0) {
    return {
      headerError: 'The CSV file is empty.',
      rows: [],
    }
  }

  const header = rawRows[0].map((h) => h.trim().toLowerCase())
  const cropIdx = header.indexOf('crop')
  const marketIdx = header.indexOf('market')
  const priceIdx = header.indexOf('price_rwf')
  const dateIdx = header.indexOf('price_date')

  if (cropIdx === -1 || marketIdx === -1 || priceIdx === -1 || dateIdx === -1) {
    return {
      headerError:
        'Missing required CSV headers. Expected: crop, market, price_rwf, price_date',
      rows: [],
    }
  }

  const cropByLower = new Map()
  for (const c of crops) {
    cropByLower.set(c.name.trim().toLowerCase(), c)
  }

  const marketByLower = new Map()
  for (const m of markets) {
    marketByLower.set(m.name.trim().toLowerCase(), m)
  }

  const validated = []
  for (let i = 1; i < rawRows.length; i++) {
    const cells = rawRows[i]
    const rawCrop = (cells[cropIdx] ?? '').trim()
    const rawMarket = (cells[marketIdx] ?? '').trim()
    const rawPrice = (cells[priceIdx] ?? '').trim()
    const rawDate = (cells[dateIdx] ?? '').trim()

    const matchedCrop = cropByLower.get(rawCrop.toLowerCase()) || null
    const matchedMarket = marketByLower.get(rawMarket.toLowerCase()) || null
    const numericPrice = rawPrice === '' ? NaN : Number(rawPrice)

    let problem = null
    if (!matchedCrop) {
      problem = `Unknown crop "${rawCrop || 'empty'}"`
    } else if (!matchedMarket) {
      problem = `Unknown market "${rawMarket || 'empty'}"`
    } else if (!Number.isFinite(numericPrice)) {
      problem = 'Price is not a number'
    } else if (numericPrice < 10 || numericPrice > 100000) {
      problem = 'Price out of range (10 to 100,000 RWF)'
    } else if (!isValidIsoDate(rawDate)) {
      problem = 'Bad date (use YYYY-MM-DD)'
    } else if (rawDate > todayIso) {
      problem = 'Future date is not allowed'
    }

    validated.push({
      rowNumber: i + 1,
      rawCrop,
      rawMarket,
      rawPrice,
      rawDate,
      crop_id: matchedCrop?.id ?? null,
      crop_name: matchedCrop?.name || rawCrop || '—',
      market_id: matchedMarket?.id ?? null,
      market_name: matchedMarket?.name || rawMarket || '—',
      price_rwf: Number.isFinite(numericPrice) ? numericPrice : null,
      price_date: rawDate,
      valid: problem === null,
      problem,
    })
  }

  return {
    headerError: null,
    rows: validated,
  }
}

export default function AdminPage() {
  const { user, profile, loading: authLoading } = useAuth()
  const todayIso = useMemo(() => getTodayIso(), [])

  const [activeTab, setActiveTab] = useState('pending')

  const [pendingRows, setPendingRows] = useState([])
  const [latestMap, setLatestMap] = useState(() => new Map())
  const [selectedIds, setSelectedIds] = useState([])
  const [loadingPending, setLoadingPending] = useState(isSupabaseConfigured)
  const [actingIds, setActingIds] = useState(false)
  const [pendingError, setPendingError] = useState(null)

  const [crops, setCrops] = useState([])
  const [markets, setMarkets] = useState([])
  const [csvFileName, setCsvFileName] = useState('')
  const [csvHeaderError, setCsvHeaderError] = useState(null)
  const [csvRows, setCsvRows] = useState([])
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState(null)
  const [importError, setImportError] = useState(null)

  const isAdmin = profile?.role === 'admin'

  const loadAdminData = useCallback(async () => {
    if (!isSupabaseConfigured || !user || !isAdmin) {
      setLoadingPending(false)
      return
    }

    setLoadingPending(true)
    setPendingError(null)
    try {
      const [pending, latest, cropList, marketList] = await Promise.all([
        getPendingPrices(),
        getAllLatestPricesMap(),
        getCrops(),
        getMarkets(),
      ])
      setPendingRows(pending)
      setLatestMap(latest)
      setCrops(cropList)
      setMarkets(marketList)
      setSelectedIds([])
    } catch (err) {
      setPendingError(
        err?.message || 'Could not load pending submissions from Supabase.',
      )
    } finally {
      setLoadingPending(false)
    }
  }, [user, isAdmin])

  useEffect(() => {
    if (!authLoading && user && isAdmin) {
      loadAdminData()
    }
  }, [authLoading, user, isAdmin, loadAdminData])

  const enrichedPending = useMemo(() => {
    return pendingRows.map((row) => {
      const latest = latestMap.get(`${row.crop_id}_${row.market_id}`) || null
      const latestPrice = latest?.price_rwf ?? null
      const diffPct =
        latestPrice && latestPrice > 0
          ? ((row.price_rwf - latestPrice) / latestPrice) * 100
          : null
      const isFar = diffPct !== null && Math.abs(diffPct) > 30

      return {
        ...row,
        latestPrice,
        latestDate: latest?.price_date ?? null,
        diffPct,
        isFar,
      }
    })
  }, [pendingRows, latestMap])

  const validCsvRows = useMemo(
    () => csvRows.filter((r) => r.valid),
    [csvRows],
  )
  const invalidCsvRows = useMemo(
    () => csvRows.filter((r) => !r.valid),
    [csvRows],
  )

  if (!isSupabaseConfigured) {
    return (
      <section className="space-y-[36px]">
        <PageHeader
          title="Admin review & import"
          description="Approve or reject pending farmer submissions and import bulk prices from CSV."
        />
        <EnvErrorAlert />
      </section>
    )
  }

  if (authLoading) {
    return (
      <section className="space-y-[36px]">
        <PageHeader
          title="Admin review & import"
          description="Approve or reject pending farmer submissions and import bulk prices from CSV."
        />
        <Card>
          <p className="text-[16px] font-normal text-[#505050]">
            Checking permissions...
          </p>
        </Card>
      </section>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  if (!isAdmin) {
    return (
      <section className="space-y-[36px]">
        <PageHeader
          title="Not allowed"
          description="This page is restricted to administrators."
        />
        <Card className="max-w-lg space-y-[14px]">
          <p className="text-[16px] font-normal text-[#505050]">
            Your account role is{' '}
            <strong className="font-medium text-[#0E0E0E]">
              {profile?.role || 'farmer'}
            </strong>
            . Only administrators can review pending prices or import CSV files.
          </p>
          <div>
            <Link to="/" className="btn-secondary">
              Back to prices
            </Link>
          </div>
        </Card>
      </section>
    )
  }

  const toggleSelectRow = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const toggleSelectAll = () => {
    if (selectedIds.length === enrichedPending.length) {
      setSelectedIds([])
    } else {
      setSelectedIds(enrichedPending.map((r) => r.id))
    }
  }

  const handleReviewAction = async (ids, newStatus) => {
    if (!Array.isArray(ids) || ids.length === 0 || actingIds) return

    setActingIds(true)
    setPendingError(null)
    try {
      await updatePriceStatuses(ids, newStatus)
      const idSet = new Set(ids)
      setPendingRows((prev) => prev.filter((r) => !idSet.has(r.id)))
      setSelectedIds((prev) => prev.filter((id) => !idSet.has(id)))

      if (newStatus === 'approved') {
        getAllLatestPricesMap()
          .then((updatedMap) => setLatestMap(updatedMap))
          .catch(() => {})
      }
    } catch (err) {
      setPendingError(
        err?.message || `Could not mark selected prices as ${newStatus}.`,
      )
    } finally {
      setActingIds(false)
    }
  }

  const handleDownloadTemplate = () => {
    const sampleCsv = [
      'crop,market,price_rwf,price_date',
      `Maize,Kimironko,480,${todayIso}`,
      `Dry beans,Musanze,790,${todayIso}`,
    ].join('\r\n')

    const blob = new Blob([sampleCsv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'agriprice_import_template.csv'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const handleFileChange = (e) => {
    const file = e.target.files?.[0]
    setImportResult(null)
    setImportError(null)

    if (!file) {
      setCsvFileName('')
      setCsvHeaderError(null)
      setCsvRows([])
      return
    }

    setCsvFileName(file.name)
    const reader = new FileReader()
    reader.onload = (event) => {
      const text = String(event.target?.result || '')
      const result = validateCsvDataset(text, crops, markets, todayIso)
      setCsvHeaderError(result.headerError)
      setCsvRows(result.rows)
    }
    reader.onerror = () => {
      setCsvHeaderError('Could not read the selected file.')
      setCsvRows([])
    }
    reader.readAsText(file)
  }

  const handleImportValidRows = async () => {
    if (validCsvRows.length === 0 || importing) return

    setImporting(true)
    setImportError(null)
    setImportResult(null)

    let importedCount = 0
    try {
      for (let i = 0; i < validCsvRows.length; i += BATCH_SIZE) {
        const batch = validCsvRows.slice(i, i + BATCH_SIZE)
        await importPricesBatch(batch, user.id)
        importedCount += batch.length
      }
      setImportResult(
        `Successfully imported ${importedCount} price row${importedCount === 1 ? '' : 's'}.`,
      )
      getAllLatestPricesMap()
        .then((updatedMap) => setLatestMap(updatedMap))
        .catch(() => {})
    } catch (err) {
      const msg = (err?.message || 'Batch import failed.')
        .replace(/^ERROR:\s*/i, '')
        .trim()
      setImportError(
        `Imported ${importedCount} of ${validCsvRows.length} rows before an error occurred: ${msg}`,
      )
    } finally {
      setImporting(false)
    }
  }

  return (
    <section className="space-y-[36px]">
      <PageHeader
        title="Admin review & import"
        description="Approve or reject pending farmer submissions and import historical or bulk prices from CSV."
      />

      {/* Underlined tabs with count badge on Pending prices */}
      <div
        role="tablist"
        aria-label="Admin sections"
        className="flex flex-wrap gap-[24px] border-b border-[#E5E7EB]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'pending'}
          onClick={() => setActiveTab('pending')}
          className={[
            'inline-flex min-h-[48px] cursor-pointer items-center gap-[10px] border-b-2 pb-[10px] text-[16px] font-normal transition-colors',
            activeTab === 'pending'
              ? 'border-[#1A6FD4] text-[#1A6FD4]'
              : 'border-transparent text-[#505050] hover:text-[#0E0E0E]',
          ].join(' ')}
        >
          <span>Pending prices</span>
          <span className="chip-neutral tabular-nums">
            {enrichedPending.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'import'}
          onClick={() => setActiveTab('import')}
          className={[
            'inline-flex min-h-[48px] cursor-pointer items-center border-b-2 pb-[10px] text-[16px] font-normal transition-colors',
            activeTab === 'import'
              ? 'border-[#1A6FD4] text-[#1A6FD4]'
              : 'border-transparent text-[#505050] hover:text-[#0E0E0E]',
          ].join(' ')}
        >
          Import prices (CSV)
        </button>
      </div>

      {activeTab === 'pending' ? (
        <div className="space-y-[24px]">
          {pendingError && <Alert variant="error">{pendingError}</Alert>}

          {loadingPending ? (
            <Card>
              <p className="text-[16px] font-normal text-[#505050]">
                Loading pending prices...
              </p>
            </Card>
          ) : enrichedPending.length === 0 ? (
            <Card>
              <p className="text-[16px] font-normal text-[#505050]">
                No prices waiting for review.
              </p>
            </Card>
          ) : (
            <>
              <div className="flex items-center justify-between gap-[14px]">
                <p className="text-[16px] font-normal text-[#505050] tabular-nums">
                  <strong className="font-medium text-[#0E0E0E]">
                    {enrichedPending.length}
                  </strong>{' '}
                  pending submission{enrichedPending.length === 1 ? '' : 's'}
                </p>

                <label className="inline-flex cursor-pointer items-center gap-[10px] text-[15px] text-[#0E0E0E] md:hidden">
                  <input
                    type="checkbox"
                    checked={
                      enrichedPending.length > 0 &&
                      selectedIds.length === enrichedPending.length
                    }
                    onChange={toggleSelectAll}
                    className="h-4 w-4 accent-[#1A6FD4]"
                  />
                  <span>Select all</span>
                </label>
              </div>

              {/* Sticky batch action bar when at least one row is checked */}
              {selectedIds.length > 0 && (
                <Card className="sticky top-[14px] z-20 flex flex-wrap items-center justify-between gap-[14px] border-[#0E0E0E]">
                  <span className="text-[16px] font-normal text-[#0E0E0E] tabular-nums">
                    {selectedIds.length} selected
                  </span>
                  <div className="flex flex-wrap items-center gap-[14px]">
                    <button
                      type="button"
                      disabled={actingIds}
                      onClick={() =>
                        handleReviewAction(selectedIds, 'approved')
                      }
                      className="btn-primary px-[16px]"
                    >
                      Approve selected ({selectedIds.length})
                    </button>
                    <button
                      type="button"
                      disabled={actingIds}
                      onClick={() =>
                        handleReviewAction(selectedIds, 'rejected')
                      }
                      className="btn-secondary px-[16px]"
                    >
                      Reject selected ({selectedIds.length})
                    </button>
                  </div>
                </Card>
              )}

              {/* Stacked cards under 768px */}
              <div className="space-y-[14px] md:hidden">
                {enrichedPending.map((row) => {
                  const isSelected = selectedIds.includes(row.id)
                  return (
                    <Card key={row.id} as="article" className="space-y-[14px]">
                      <div className="flex items-start justify-between gap-[14px]">
                        <label className="flex items-center gap-[10px] text-[16px] font-medium text-[#0E0E0E]">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectRow(row.id)}
                            className="h-4 w-4 accent-[#1A6FD4]"
                          />
                          <span>
                            {row.crop_name} · {row.market_name}
                          </span>
                        </label>
                        {row.isFar && (
                          <span className="text-[13px] font-medium text-[#B42318]">
                            Check this price
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-[14px] border-t border-[#E5E7EB] pt-[14px]">
                        <div>
                          <span className="block text-[13px] text-[#505050]">
                            Submitted price
                          </span>
                          <span className="text-[18px] text-[#0E0E0E] tabular-nums">
                            {formatPrice(row.price_rwf)} RWF/{row.unit}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[13px] text-[#505050]">
                            Latest approved
                          </span>
                          <span className="text-[16px] text-[#505050] tabular-nums">
                            {row.latestPrice !== null
                              ? `${formatPrice(row.latestPrice)} RWF/${row.unit}`
                              : 'None'}
                          </span>
                          {row.diffPct !== null && (
                            <span
                              className={[
                                'ml-[6px] text-[14px] tabular-nums',
                                row.isFar
                                  ? 'font-medium text-[#B42318]'
                                  : 'text-[#505050]',
                              ].join(' ')}
                            >
                              ({row.diffPct > 0 ? '+' : ''}
                              {formatCompactPercent(row.diffPct)}%)
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-[14px] text-[14px] text-[#505050]">
                        <span className="tabular-nums">
                          {formatDate(row.price_date)}
                        </span>
                        <span>
                          By {row.submitter_name} ({row.submitter_role})
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-[14px] border-t border-[#E5E7EB] pt-[14px]">
                        <button
                          type="button"
                          disabled={actingIds}
                          onClick={() =>
                            handleReviewAction([row.id], 'approved')
                          }
                          className="btn-primary px-[14px]"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={actingIds}
                          onClick={() =>
                            handleReviewAction([row.id], 'rejected')
                          }
                          className="btn-secondary px-[14px]"
                        >
                          Reject
                        </button>
                      </div>
                    </Card>
                  )
                })}
              </div>

              {/* Shared table on >= 768px */}
              <Card noPadding className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-[16px] font-normal">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F5F5F5] text-[14px] text-[#0E0E0E]">
                      <th className="w-10 px-[16px] py-[14px]">
                        <input
                          type="checkbox"
                          aria-label="Select all pending rows"
                          checked={
                            enrichedPending.length > 0 &&
                            selectedIds.length === enrichedPending.length
                          }
                          onChange={toggleSelectAll}
                          className="h-4 w-4 accent-[#1A6FD4]"
                        />
                      </th>
                      <th className="px-[16px] py-[14px] font-medium">Crop</th>
                      <th className="px-[16px] py-[14px] font-medium">
                        Market
                      </th>
                      <th className="px-[16px] py-[14px] text-right font-medium">
                        Submitted
                      </th>
                      <th className="px-[16px] py-[14px] font-medium">Date</th>
                      <th className="px-[16px] py-[14px] font-medium">
                        Submitter
                      </th>
                      <th className="px-[16px] py-[14px] text-right font-medium">
                        Latest approved
                      </th>
                      <th className="px-[16px] py-[14px] text-right font-medium">
                        Difference
                      </th>
                      <th className="px-[16px] py-[14px] text-right font-medium">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {enrichedPending.map((row) => {
                      const isSelected = selectedIds.includes(row.id)
                      return (
                        <tr
                          key={row.id}
                          className="border-b border-[#E5E7EB] last:border-b-0"
                        >
                          <td className="px-[16px] py-[14px]">
                            <input
                              type="checkbox"
                              aria-label={`Select ${row.crop_name} in ${row.market_name}`}
                              checked={isSelected}
                              onChange={() => toggleSelectRow(row.id)}
                              className="h-4 w-4 accent-[#1A6FD4]"
                            />
                          </td>
                          <td className="px-[16px] py-[14px] text-[#0E0E0E]">
                            {row.crop_name}
                          </td>
                          <td className="px-[16px] py-[14px] text-[#505050]">
                            {row.market_name}
                          </td>
                          <td className="px-[16px] py-[14px] text-right text-[#0E0E0E] tabular-nums whitespace-nowrap">
                            <div>
                              {formatPrice(row.price_rwf)} RWF/{row.unit}
                            </div>
                            {row.isFar && (
                              <div className="text-[12px] font-medium text-[#B42318]">
                                Check this price
                              </div>
                            )}
                          </td>
                          <td className="px-[16px] py-[14px] text-[#505050] tabular-nums whitespace-nowrap">
                            {formatDate(row.price_date)}
                          </td>
                          <td className="px-[16px] py-[14px] text-[#505050]">
                            <span className="text-[#0E0E0E]">
                              {row.submitter_name}
                            </span>{' '}
                            <span className="text-[13px] text-[#505050]">
                              ({row.submitter_role})
                            </span>
                          </td>
                          <td className="px-[16px] py-[14px] text-right text-[#505050] tabular-nums whitespace-nowrap">
                            {row.latestPrice !== null
                              ? `${formatPrice(row.latestPrice)} RWF/${row.unit}`
                              : '—'}
                          </td>
                          <td className="px-[16px] py-[14px] text-right tabular-nums whitespace-nowrap">
                            {row.diffPct === null ? (
                              <span className="text-[#505050]">—</span>
                            ) : (
                              <span
                                className={
                                  row.isFar
                                    ? 'font-medium text-[#B42318]'
                                    : 'text-[#505050]'
                                }
                              >
                                {row.diffPct > 0 ? '+' : ''}
                                {formatCompactPercent(row.diffPct)}%
                              </span>
                            )}
                          </td>
                          <td className="px-[16px] py-[14px] text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-[6px]">
                              <button
                                type="button"
                                disabled={actingIds}
                                onClick={() =>
                                  handleReviewAction([row.id], 'approved')
                                }
                                className="btn-primary px-[14px]"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={actingIds}
                                onClick={() =>
                                  handleReviewAction([row.id], 'rejected')
                                }
                                className="btn-secondary px-[14px]"
                              >
                                Reject
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </Card>
            </>
          )}
        </div>
      ) : (
        /* Tab B: Import prices (CSV) */
        <div className="space-y-[24px]">
          <Card className="space-y-[14px]">
            <div className="space-y-[6px]">
              <h2 className="text-[21px] font-light leading-[1.3] text-[#0E0E0E]">
                Upload CSV file
              </h2>
              <p className="text-[16px] font-normal text-[#505050]">
                Required columns:{' '}
                <code className="rounded-[4px] bg-[#F5F5F5] px-[6px] py-[2px] text-[15px] text-[#0E0E0E]">
                  crop, market, price_rwf, price_date
                </code>{' '}
                (with{' '}
                <code className="rounded-[4px] bg-[#F5F5F5] px-[6px] py-[2px] text-[15px] text-[#0E0E0E]">
                  price_date
                </code>{' '}
                formatted as{' '}
                <code className="rounded-[4px] bg-[#F5F5F5] px-[6px] py-[2px] text-[15px] text-[#0E0E0E]">
                  YYYY-MM-DD
                </code>
                ).
              </p>
              <p className="text-[14px] font-normal text-[#505050]">
                Note: Excel spreadsheets (
                <code className="rounded-[4px] bg-[#F5F5F5] px-[6px] py-[2px] text-[13px] text-[#0E0E0E]">
                  .xlsx
                </code>{' '}
                or{' '}
                <code className="rounded-[4px] bg-[#F5F5F5] px-[6px] py-[2px] text-[13px] text-[#0E0E0E]">
                  .xls
                </code>
                ) must first be saved as{' '}
                <strong className="font-medium text-[#0E0E0E]">
                  CSV (Comma delimited) (*.csv)
                </strong>{' '}
                before uploading. Crop and market names must match existing
                records in the system.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-[14px]">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="btn-secondary"
              >
                Download template
              </button>

              <label className="inline-flex cursor-pointer items-center gap-[10px] text-[16px] text-[#0E0E0E]">
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileChange}
                  className="block max-w-full text-[15px] text-[#505050] file:mr-[14px] file:min-h-[48px] file:cursor-pointer file:rounded-[4px] file:border file:border-[#0E0E0E33] file:bg-[#FFFFFF] file:px-[16px] file:py-[10px] file:text-[15px] file:font-normal file:text-[#0E0E0E] hover:file:border-[#0E0E0E]"
                />
              </label>
            </div>

            {csvHeaderError && (
              <Alert variant="error">{csvHeaderError}</Alert>
            )}
          </Card>

          {csvRows.length > 0 && (
            <div className="space-y-[24px]">
              <Card className="space-y-[14px]">
                <div className="flex flex-wrap items-center justify-between gap-[14px]">
                  <p className="text-[16px] font-normal text-[#505050] tabular-nums">
                    {csvFileName && (
                      <span className="mr-[6px] text-[#0E0E0E]">
                        {csvFileName}:
                      </span>
                    )}
                    <strong className="font-medium text-[#1E6B45]">
                      {validCsvRows.length}
                    </strong>{' '}
                    valid row{validCsvRows.length === 1 ? '' : 's'}
                    <span className="mx-[10px] text-[#E5E7EB]">|</span>
                    <strong
                      className={
                        invalidCsvRows.length > 0
                          ? 'font-medium text-[#B42318]'
                          : 'font-medium text-[#0E0E0E]'
                      }
                    >
                      {invalidCsvRows.length}
                    </strong>{' '}
                    row{invalidCsvRows.length === 1 ? '' : 's'} with problems
                  </p>

                  <button
                    type="button"
                    disabled={validCsvRows.length === 0 || importing}
                    onClick={handleImportValidRows}
                    className="btn-primary"
                  >
                    {importing
                      ? 'Importing...'
                      : `Import valid rows (${validCsvRows.length})`}
                  </button>
                </div>

                {importError && <Alert variant="error">{importError}</Alert>}
                {importResult && (
                  <Alert variant="success">{importResult}</Alert>
                )}
              </Card>

              {/* Stacked preview cards under 768px */}
              <div className="space-y-[14px] md:hidden">
                {csvRows.map((row) => (
                  <Card
                    key={row.rowNumber}
                    as="article"
                    className="space-y-[10px]"
                  >
                    <div className="flex items-center justify-between gap-[14px]">
                      <span className="text-[14px] text-[#505050] tabular-nums">
                        Row #{row.rowNumber}
                      </span>
                      {row.valid ? (
                        <span className="text-[14px] text-[#1E6B45]">
                          Valid
                        </span>
                      ) : (
                        <span className="text-[14px] text-[#B42318]">
                          {row.problem}
                        </span>
                      )}
                    </div>
                    <div className="flex items-baseline justify-between gap-[14px]">
                      <span className="text-[16px] text-[#0E0E0E]">
                        {row.crop_name} · {row.market_name}
                      </span>
                      <span className="text-[16px] text-[#0E0E0E] tabular-nums">
                        {row.price_rwf !== null
                          ? `${formatPrice(row.price_rwf)} RWF/kg`
                          : row.rawPrice || '—'}
                      </span>
                    </div>
                    <div className="text-[14px] text-[#505050] tabular-nums">
                      {row.rawDate || '—'}
                    </div>
                  </Card>
                ))}
              </div>

              {/* Shared table on >= 768px */}
              <Card noPadding className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-[16px] font-normal">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F5F5F5] text-[14px] text-[#0E0E0E]">
                      <th className="w-16 px-[16px] py-[14px] font-medium">
                        Row
                      </th>
                      <th className="px-[16px] py-[14px] font-medium">Crop</th>
                      <th className="px-[16px] py-[14px] font-medium">
                        Market
                      </th>
                      <th className="px-[16px] py-[14px] text-right font-medium">
                        Price (RWF/kg)
                      </th>
                      <th className="px-[16px] py-[14px] font-medium">Date</th>
                      <th className="px-[16px] py-[14px] font-medium">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {csvRows.map((row) => (
                      <tr
                        key={row.rowNumber}
                        className="border-b border-[#E5E7EB] last:border-b-0"
                      >
                        <td className="px-[16px] py-[14px] text-[#505050] tabular-nums">
                          {row.rowNumber}
                        </td>
                        <td className="px-[16px] py-[14px] text-[#0E0E0E]">
                          {row.crop_name}
                        </td>
                        <td className="px-[16px] py-[14px] text-[#505050]">
                          {row.market_name}
                        </td>
                        <td className="px-[16px] py-[14px] text-right text-[#0E0E0E] tabular-nums whitespace-nowrap">
                          {row.price_rwf !== null
                            ? `${formatPrice(row.price_rwf)} RWF/kg`
                            : row.rawPrice || '—'}
                        </td>
                        <td className="px-[16px] py-[14px] text-[#505050] tabular-nums whitespace-nowrap">
                          {row.rawDate || '—'}
                        </td>
                        <td className="px-[16px] py-[14px]">
                          {row.valid ? (
                            <span className="text-[#1E6B45]">Valid</span>
                          ) : (
                            <span className="text-[#B42318]">
                              {row.problem}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
