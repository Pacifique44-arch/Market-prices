import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import Alert from '../components/Alert.jsx'
import Card from '../components/Card.jsx'
import ChangeBadge from '../components/ChangeBadge.jsx'
import CropSelect from '../components/CropSelect.jsx'
import EnvErrorAlert from '../components/EnvErrorAlert.jsx'
import PageHeader from '../components/PageHeader.jsx'
import SourceChip from '../components/SourceChip.jsx'
import { useAuth } from '../lib/auth.jsx'
import { formatDate, formatPrice } from '../lib/format.js'
import {
  getCrops,
  getMarketRanking,
  getMarkets,
  getUserSubmissions,
  submitPrice,
} from '../lib/prices.js'
import { isSupabaseConfigured } from '../lib/supabase.js'

function getTodayIso() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function StatusChip({ status }) {
  const normalized = (status || '').toLowerCase()
  if (normalized === 'approved') {
    return (
      <span className="chip-neutral border border-[#1E6B45]/30 text-[#1E6B45]">
        approved
      </span>
    )
  }
  if (normalized === 'rejected') {
    return (
      <span className="chip-neutral border border-[#B42318]/30 text-[#B42318]">
        rejected
      </span>
    )
  }
  return <span className="chip-neutral">pending</span>
}

function formatTriggerError(err) {
  const msg = err?.message || ''
  if (!msg) {
    return 'Could not save the price. Please check your entries and try again.'
  }
  return msg.replace(/^ERROR:\s*/i, '').trim()
}

export default function SubmitPage() {
  const { user, profile, loading: authLoading } = useAuth()
  const todayIso = useMemo(() => getTodayIso(), [])

  const [crops, setCrops] = useState([])
  const [markets, setMarkets] = useState([])
  const [selectedCropId, setSelectedCropId] = useState('')
  const [selectedMarketId, setSelectedMarketId] = useState('')
  const [priceInput, setPriceInput] = useState('')
  const [priceDate, setPriceDate] = useState(todayIso)

  const [cropRankings, setCropRankings] = useState([])
  const [loadingLatest, setLoadingLatest] = useState(false)

  const [submissions, setSubmissions] = useState([])
  const [loadingInitial, setLoadingInitial] = useState(isSupabaseConfigured)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [submitError, setSubmitError] = useState(null)
  const [successMessage, setSuccessMessage] = useState(null)

  const clearFeedback = () => {
    setSuccessMessage(null)
    setSubmitError(null)
  }

  const loadInitialData = useCallback(async () => {
    if (!isSupabaseConfigured || !user) {
      setLoadingInitial(false)
      return
    }

    setLoadingInitial(true)
    setError(null)
    try {
      const [cropList, marketList, userRows] = await Promise.all([
        getCrops(),
        getMarkets(),
        getUserSubmissions(user.id),
      ])

      setCrops(cropList)
      setMarkets(marketList)
      setSubmissions(userRows)

      if (cropList.length > 0) {
        setSelectedCropId((prev) => prev || String(cropList[0].id))
      }
      if (marketList.length > 0) {
        setSelectedMarketId((prev) => prev || String(marketList[0].id))
      }
    } catch (err) {
      setError(err?.message || 'Could not load form options from Supabase.')
    } finally {
      setLoadingInitial(false)
    }
  }, [user])

  const loadCropRankings = useCallback(async (cropId) => {
    if (!isSupabaseConfigured || !cropId) {
      setCropRankings([])
      return
    }

    setLoadingLatest(true)
    try {
      const rows = await getMarketRanking(Number(cropId))
      setCropRankings(rows)
    } catch {
      setCropRankings([])
    } finally {
      setLoadingLatest(false)
    }
  }, [])

  useEffect(() => {
    if (!authLoading && user) {
      loadInitialData()
    }
  }, [authLoading, user, loadInitialData])

  useEffect(() => {
    if (selectedCropId) {
      loadCropRankings(selectedCropId)
    }
  }, [selectedCropId, loadCropRankings])

  const latestApproved = useMemo(() => {
    if (!selectedMarketId || cropRankings.length === 0) return null
    return (
      cropRankings.find(
        (r) => String(r.market_id) === String(selectedMarketId),
      ) || null
    )
  }, [cropRankings, selectedMarketId])

  const selectedCropName = useMemo(
    () =>
      crops.find((c) => String(c.id) === String(selectedCropId))?.name ||
      'Selected crop',
    [crops, selectedCropId],
  )

  const selectedMarketName = useMemo(
    () =>
      markets.find((m) => String(m.id) === String(selectedMarketId))?.name ||
      'Selected market',
    [markets, selectedMarketId],
  )

  const isFarFromLatest = useMemo(() => {
    const entered = Number(priceInput)
    const refPrice = latestApproved?.latest_price
    if (
      !priceInput ||
      !Number.isFinite(entered) ||
      entered <= 0 ||
      !Number.isFinite(refPrice) ||
      refPrice <= 0
    ) {
      return false
    }
    const diffRatio = Math.abs(entered - refPrice) / refPrice
    return diffRatio > 0.3
  }, [priceInput, latestApproved])

  if (!isSupabaseConfigured) {
    return (
      <section className="space-y-[36px]">
        <PageHeader
          title="Submit a price"
          description="Report a market price in RWF per kg."
        />
        <EnvErrorAlert />
      </section>
    )
  }

  if (authLoading) {
    return (
      <section className="space-y-[36px]">
        <PageHeader
          title="Submit a price"
          description="Report a market price in RWF per kg."
        />
        <Card>
          <p className="text-[16px] font-normal text-[#505050]">
            Checking your account...
          </p>
        </Card>
      </section>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  const role = profile?.role || 'farmer'

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSubmitError(null)
    setSuccessMessage(null)

    const numericPrice = Number(priceInput)
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setSubmitError('Please enter a valid price in RWF per kg.')
      return
    }

    setSubmitting(true)
    try {
      await submitPrice({
        cropId: selectedCropId,
        marketId: selectedMarketId,
        priceRwf: numericPrice,
        priceDate,
        userId: user.id,
      })

      setPriceInput('')
      if (role === 'agent' || role === 'admin') {
        setSuccessMessage('Saved. The price is now live.')
      } else {
        setSuccessMessage(
          'Thank you. Your price will appear after an admin checks it.',
        )
      }

      const [updatedRows, updatedRankings] = await Promise.all([
        getUserSubmissions(user.id),
        getMarketRanking(Number(selectedCropId)),
      ])
      setSubmissions(updatedRows)
      setCropRankings(updatedRankings)
    } catch (err) {
      setSubmitError(formatTriggerError(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="space-y-[36px]">
      <PageHeader
        title="Submit a price"
        description="Report a market price in RWF per kg for any crop and market."
      />

      {loadingInitial ? (
        <Card>
          <p className="text-[16px] font-normal text-[#505050]">
            Loading form...
          </p>
        </Card>
      ) : error ? (
        <Alert variant="error" title="Could not load form options">
          <p className="text-[#505050]">{error}</p>
          <div className="mt-[14px]">
            <button
              type="button"
              onClick={loadInitialData}
              className="btn-secondary"
            >
              Retry
            </button>
          </div>
        </Alert>
      ) : (
        <>
          {/* Two-column layout on desktop (~60% form card, ~40% side column) */}
          <div className="grid grid-cols-1 items-start gap-[24px] md:grid-cols-12">
            {/* Form card (~60%) */}
            <Card className="md:col-span-7">
              <form onSubmit={handleSubmit} className="space-y-[24px]">
                <div className="grid grid-cols-1 gap-[14px] sm:grid-cols-2">
                  <div className="w-full">
                    <CropSelect
                      id="submit-crop-select"
                      crops={crops}
                      value={selectedCropId}
                      onChange={(val) => {
                        setSelectedCropId(val)
                        clearFeedback()
                      }}
                    />
                  </div>

                  <div className="w-full">
                    <label
                      htmlFor="submit-market-select"
                      className="mb-[6px] block text-[14px] font-normal text-[#505050]"
                    >
                      Market
                    </label>
                    <select
                      id="submit-market-select"
                      value={selectedMarketId}
                      onChange={(e) => {
                        setSelectedMarketId(e.target.value)
                        clearFeedback()
                      }}
                      className="h-[48px] w-full rounded-[4px] border border-[#0E0E0E33] bg-[#FFFFFF] px-[14px] text-[16px] font-normal text-[#0E0E0E] focus:border-[#1A6FD4] focus:outline-none"
                    >
                      {markets.map((market) => (
                        <option key={market.id} value={market.id}>
                          {market.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-[14px] sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="submit-price-input"
                      className="mb-[6px] block text-[14px] font-normal text-[#505050]"
                    >
                      Price (RWF per kg)
                    </label>
                    <input
                      id="submit-price-input"
                      type="number"
                      step="5"
                      min="10"
                      max="100000"
                      required
                      value={priceInput}
                      onChange={(e) => {
                        setPriceInput(e.target.value)
                        clearFeedback()
                      }}
                      placeholder="e.g. 450"
                      className="h-[48px] w-full rounded-[4px] border border-[#0E0E0E33] bg-[#FFFFFF] px-[14px] text-[16px] font-normal text-[#0E0E0E] tabular-nums focus:border-[#1A6FD4] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="submit-date-input"
                      className="mb-[6px] block text-[14px] font-normal text-[#505050]"
                    >
                      Date
                    </label>
                    <input
                      id="submit-date-input"
                      type="date"
                      required
                      max={todayIso}
                      value={priceDate}
                      onChange={(e) => {
                        setPriceDate(e.target.value)
                        clearFeedback()
                      }}
                      className="h-[48px] w-full rounded-[4px] border border-[#0E0E0E33] bg-[#FFFFFF] px-[14px] text-[16px] font-normal text-[#0E0E0E] tabular-nums focus:border-[#1A6FD4] focus:outline-none"
                    />
                  </div>
                </div>

                {isFarFromLatest && (
                  <Alert variant="error">
                    This is far from the latest price. Please check it before
                    sending.
                  </Alert>
                )}

                <div className="space-y-[14px]">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn-primary w-full sm:w-auto"
                  >
                    {submitting ? 'Saving...' : 'Submit price'}
                  </button>

                  {submitError && (
                    <Alert variant="error">{submitError}</Alert>
                  )}

                  {successMessage && (
                    <Alert variant="success">{successMessage}</Alert>
                  )}
                </div>
              </form>
            </Card>

            {/* Side column (~40%) */}
            <div className="space-y-[24px] md:col-span-5">
              {/* (a) Latest recorded card */}
              <Card className="space-y-[14px]">
                <div className="space-y-[6px]">
                  <span className="block text-[14px] font-normal text-[#505050]">
                    Latest recorded
                  </span>
                  <h2 className="text-[18px] font-normal leading-[1.3] text-[#0E0E0E]">
                    {selectedCropName} in {selectedMarketName}
                  </h2>
                </div>

                {loadingLatest ? (
                  <p className="text-[16px] font-normal text-[#505050]">
                    Checking latest recorded price...
                  </p>
                ) : latestApproved ? (
                  <div className="space-y-[14px] border-t border-[#E5E7EB] pt-[14px]">
                    <div className="flex items-baseline justify-between gap-[14px]">
                      <p className="text-[28px] font-light leading-[1.2] text-[#0E0E0E] tabular-nums">
                        {formatPrice(latestApproved.latest_price)}{' '}
                        <span className="text-[16px] font-normal text-[#505050]">
                          RWF/kg
                        </span>
                      </p>
                      <ChangeBadge changePct={latestApproved.change_pct} />
                    </div>

                    <div className="flex items-center justify-between gap-[14px] text-[14px] text-[#505050]">
                      <span className="tabular-nums">
                        {formatDate(latestApproved.latest_date)}
                      </span>
                      <SourceChip source={latestApproved.source} />
                    </div>
                  </div>
                ) : (
                  <p className="border-t border-[#E5E7EB] pt-[14px] text-[16px] font-normal text-[#505050]">
                    No approved price recorded yet for this crop and market.
                  </p>
                )}
              </Card>

              {/* (b) What happens next card */}
              <Card className="space-y-[14px]">
                <div className="flex items-center justify-between gap-[14px]">
                  <h2 className="text-[18px] font-normal leading-[1.3] text-[#0E0E0E]">
                    What happens next
                  </h2>
                  <span className="chip-neutral">{role}</span>
                </div>
                <p className="text-[16px] font-normal leading-[1.6] text-[#505050]">
                  {role === 'agent' || role === 'admin'
                    ? 'Your account is verified as an agent or admin. Prices you submit are approved automatically and appear across the app right away.'
                    : 'Farmer submissions are saved as pending and reviewed by an administrator first. Once approved, they appear in rankings, trends, and the price assistant.'}
                </p>
              </Card>
            </div>
          </div>

          {/* Full-width My submissions section */}
          <div className="space-y-[14px]">
            <div className="flex items-center justify-between gap-[14px]">
              <h2 className="text-[21px] font-light leading-[1.3] text-[#0E0E0E]">
                My submissions
              </h2>
              <span className="chip-neutral tabular-nums">
                {submissions.length}{' '}
                {submissions.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            {submissions.length === 0 ? (
              <Card>
                <p className="text-[16px] font-normal text-[#505050]">
                  You have not submitted any prices yet.
                </p>
              </Card>
            ) : (
              <>
                {/* Stacked cards under 768px */}
                <div className="space-y-[14px] md:hidden">
                  {submissions.map((row) => (
                    <Card key={row.id} as="article" className="space-y-[14px]">
                      <div className="flex items-start justify-between gap-[14px]">
                        <div>
                          <h3 className="text-[16px] font-medium text-[#0E0E0E]">
                            {row.crop_name}
                          </h3>
                          <p className="text-[14px] text-[#505050]">
                            {row.market_name}
                          </p>
                        </div>
                        <StatusChip status={row.status} />
                      </div>
                      <div className="flex items-baseline justify-between gap-[14px] border-t border-[#E5E7EB] pt-[14px]">
                        <span className="text-[18px] text-[#0E0E0E] tabular-nums">
                          {formatPrice(row.price_rwf)} RWF/{row.unit}
                        </span>
                        <span className="text-[14px] text-[#505050] tabular-nums">
                          {formatDate(row.price_date)}
                        </span>
                      </div>
                    </Card>
                  ))}
                </div>

                {/* Shared table on >= 768px */}
                <Card noPadding className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-[16px] font-normal">
                    <thead>
                      <tr className="border-b border-[#E5E7EB] bg-[#F5F5F5] text-[14px] text-[#0E0E0E]">
                        <th className="px-[16px] py-[14px] font-medium">
                          Crop
                        </th>
                        <th className="px-[16px] py-[14px] font-medium">
                          Market
                        </th>
                        <th className="px-[16px] py-[14px] text-right font-medium">
                          Price
                        </th>
                        <th className="px-[16px] py-[14px] font-medium">
                          Date
                        </th>
                        <th className="px-[16px] py-[14px] font-medium">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {submissions.map((row) => (
                        <tr
                          key={row.id}
                          className="border-b border-[#E5E7EB] last:border-b-0"
                        >
                          <td className="px-[16px] py-[14px] text-[#0E0E0E]">
                            {row.crop_name}
                          </td>
                          <td className="px-[16px] py-[14px] text-[#505050]">
                            {row.market_name}
                          </td>
                          <td className="px-[16px] py-[14px] text-right text-[#0E0E0E] tabular-nums whitespace-nowrap">
                            {formatPrice(row.price_rwf)} RWF/{row.unit}
                          </td>
                          <td className="px-[16px] py-[14px] text-[#505050] tabular-nums whitespace-nowrap">
                            {formatDate(row.price_date)}
                          </td>
                          <td className="px-[16px] py-[14px]">
                            <StatusChip status={row.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card>
              </>
            )}
          </div>
        </>
      )}
    </section>
  )
}
