import { useCallback, useEffect, useMemo, useState } from 'react'
import Alert from '../components/Alert.jsx'
import Card from '../components/Card.jsx'
import ChangeBadge from '../components/ChangeBadge.jsx'
import CropSelect from '../components/CropSelect.jsx'
import EnvErrorAlert from '../components/EnvErrorAlert.jsx'
import PageHeader from '../components/PageHeader.jsx'
import { formatCompactPercent, formatDate, formatPrice } from '../lib/format.js'
import {
  computeTwelveWeekStats,
  getCrops,
  getMarketRanking,
  getTwelveWeekPrices,
} from '../lib/prices.js'
import { isSupabaseConfigured } from '../lib/supabase.js'

const MAX_MARKETS = 3

function getWinningIds(entries) {
  let bestVal = -Infinity
  for (const [, value] of entries) {
    if (
      value !== null &&
      value !== undefined &&
      Number.isFinite(Number(value))
    ) {
      const num = Number(value)
      if (num > bestVal) bestVal = num
    }
  }
  if (!Number.isFinite(bestVal)) return new Set()
  const winners = new Set()
  for (const [id, value] of entries) {
    if (
      value !== null &&
      value !== undefined &&
      Number.isFinite(Number(value)) &&
      Math.abs(Number(value) - bestVal) < 1e-9
    ) {
      winners.add(id)
    }
  }
  return winners
}

export default function ComparePage() {
  const [crops, setCrops] = useState([])
  const [selectedCropId, setSelectedCropId] = useState('')
  const [rankings, setRankings] = useState([])
  const [selectedMarketIds, setSelectedMarketIds] = useState([])
  const [historyRows, setHistoryRows] = useState([])

  const [loadingCrops, setLoadingCrops] = useState(isSupabaseConfigured)
  const [loadingRankings, setLoadingRankings] = useState(false)
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [error, setError] = useState(null)

  const loadCrops = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoadingCrops(false)
      return
    }

    setLoadingCrops(true)
    setError(null)
    try {
      const list = await getCrops()
      setCrops(list)
      if (list.length > 0) {
        setSelectedCropId((prev) => prev || String(list[0].id))
      }
    } catch (err) {
      setError(err?.message || 'Could not load crops from Supabase.')
    } finally {
      setLoadingCrops(false)
    }
  }, [])

  const loadRankingsForCrop = useCallback(async (cropId) => {
    if (!isSupabaseConfigured || !cropId) return

    setLoadingRankings(true)
    setSelectedMarketIds([])
    setHistoryRows([])
    setError(null)
    try {
      const data = await getMarketRanking(Number(cropId))
      const sorted = [...data].sort(
        (a, b) =>
          b.latest_price - a.latest_price ||
          a.market_name.localeCompare(b.market_name),
      )
      setRankings(sorted)
      setSelectedMarketIds(sorted.slice(0, MAX_MARKETS).map((m) => m.market_id))
    } catch (err) {
      setError(err?.message || 'Could not load market rankings from Supabase.')
    } finally {
      setLoadingRankings(false)
    }
  }, [])

  useEffect(() => {
    loadCrops()
  }, [loadCrops])

  useEffect(() => {
    if (selectedCropId) {
      loadRankingsForCrop(selectedCropId)
    }
  }, [selectedCropId, loadRankingsForCrop])

  const selectedMarkets = useMemo(() => {
    const idSet = new Set(selectedMarketIds)
    return rankings.filter((r) => idSet.has(r.market_id))
  }, [rankings, selectedMarketIds])

  const latestReferenceDate = useMemo(() => {
    let maxDate = null
    for (const m of selectedMarkets) {
      if (m.latest_date && (!maxDate || m.latest_date > maxDate)) {
        maxDate = m.latest_date
      }
    }
    return maxDate
  }, [selectedMarkets])

  const selectedIdsKey = selectedMarketIds.join(',')

  const loadHistory = useCallback(async () => {
    if (
      !isSupabaseConfigured ||
      loadingRankings ||
      !selectedCropId ||
      selectedMarketIds.length < 2
    ) {
      setHistoryRows([])
      setLoadingHistory(false)
      return
    }

    setLoadingHistory(true)
    setError(null)
    try {
      const rows = await getTwelveWeekPrices(
        Number(selectedCropId),
        selectedMarketIds,
        latestReferenceDate,
      )
      setHistoryRows(rows)
    } catch (err) {
      setError(
        err?.message || 'Could not load 12-week price history from Supabase.',
      )
    } finally {
      setLoadingHistory(false)
    }
  }, [selectedCropId, selectedIdsKey, latestReferenceDate, loadingRankings]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadHistory()
  }, [loadHistory])

  const statsByMarket = useMemo(
    () => computeTwelveWeekStats(historyRows, selectedMarketIds),
    [historyRows, selectedMarketIds],
  )

  const toggleMarket = (marketId) => {
    setSelectedMarketIds((prev) => {
      if (prev.includes(marketId)) {
        return prev.filter((id) => id !== marketId)
      }
      if (prev.length >= MAX_MARKETS) {
        return prev
      }
      return [...prev, marketId]
    })
  }

  const bestSelectedPrice = useMemo(() => {
    if (selectedMarkets.length === 0) return null
    return Math.max(...selectedMarkets.map((m) => m.latest_price))
  }, [selectedMarkets])

  const rowWinners = useMemo(() => {
    if (selectedMarkets.length < 2) {
      return {
        latest: new Set(),
        change: new Set(),
        avg: new Set(),
        high: new Set(),
        low: new Set(),
        diff: new Set(),
      }
    }

    return {
      latest: getWinningIds(
        selectedMarkets.map((m) => [m.market_id, m.latest_price]),
      ),
      change: getWinningIds(
        selectedMarkets.map((m) => [m.market_id, m.change_pct]),
      ),
      avg: getWinningIds(
        selectedMarkets.map((m) => [
          m.market_id,
          statsByMarket[m.market_id]?.average ?? null,
        ]),
      ),
      high: getWinningIds(
        selectedMarkets.map((m) => [
          m.market_id,
          statsByMarket[m.market_id]?.highest ?? null,
        ]),
      ),
      low: getWinningIds(
        selectedMarkets.map((m) => [
          m.market_id,
          statsByMarket[m.market_id]?.lowest ?? null,
        ]),
      ),
      diff: getWinningIds(
        selectedMarkets.map((m) => [
          m.market_id,
          bestSelectedPrice !== null
            ? m.latest_price - bestSelectedPrice
            : null,
        ]),
      ),
    }
  }, [selectedMarkets, statsByMarket, bestSelectedPrice])

  const handleRetry = () => {
    if (crops.length === 0) {
      loadCrops()
    } else if (rankings.length === 0 && selectedCropId) {
      loadRankingsForCrop(selectedCropId)
    } else {
      loadHistory()
    }
  }

  const cellHighlight = (isWinner) =>
    isWinner ? 'bg-[#F5F5F5] text-[#0E0E0E]' : 'bg-[#FFFFFF]'

  return (
    <section className="space-y-[36px]">
      <PageHeader
        title="Compare markets"
        description="Choose a crop and 2 to 3 markets to compare latest prices and 12-week ranges side by side."
      />

      {!isSupabaseConfigured ? (
        <EnvErrorAlert />
      ) : loadingCrops ? (
        <Card>
          <p className="text-[16px] font-normal text-[#505050]">
            Loading crops...
          </p>
        </Card>
      ) : error ? (
        <Alert variant="error" title="Could not load comparison data">
          <p className="text-[#505050]">{error}</p>
          <div className="mt-[14px]">
            <button
              type="button"
              onClick={handleRetry}
              className="btn-secondary"
            >
              Retry
            </button>
          </div>
        </Alert>
      ) : crops.length === 0 ? (
        <Card>
          <p className="text-[16px] font-normal text-[#505050]">
            No crops found in the database. Run the seed migration to add sample
            crops and prices.
          </p>
        </Card>
      ) : (
        <div className="space-y-[24px]">
          <Card className="space-y-[24px]">
            <CropSelect
              id="compare-crop-select"
              crops={crops}
              value={selectedCropId}
              onChange={setSelectedCropId}
            />

            {loadingRankings ? (
              <p className="text-[16px] font-normal text-[#505050]">
                Loading markets...
              </p>
            ) : rankings.length === 0 ? (
              <p className="text-[16px] font-normal text-[#505050]">
                No approved prices found for this crop.
              </p>
            ) : (
              <fieldset className="space-y-[14px]">
                <legend className="text-[14px] font-normal text-[#505050]">
                  Markets to compare ({selectedMarketIds.length}/{MAX_MARKETS}{' '}
                  selected, pick 2 to 3)
                </legend>
                <div className="flex flex-wrap gap-[10px]">
                  {rankings.map((market) => {
                    const isChecked = selectedMarketIds.includes(
                      market.market_id,
                    )
                    const isDisabled =
                      !isChecked && selectedMarketIds.length >= MAX_MARKETS

                    return (
                      <label
                        key={market.market_id}
                        className={[
                          'inline-flex min-h-[48px] items-center gap-[10px] rounded-[9999px] border px-[16px] py-[10px] text-[15px] font-normal transition-colors select-none',
                          isChecked
                            ? 'cursor-pointer border-[#0E0E0E] bg-[#0E0E0E] text-[#FFFFFF]'
                            : isDisabled
                              ? 'cursor-not-allowed border-[#E5E7EB] bg-[#F5F5F5] text-[#505050] opacity-55'
                              : 'cursor-pointer border-[#0E0E0E33] bg-[#FFFFFF] text-[#0E0E0E] hover:border-[#0E0E0E]',
                        ].join(' ')}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={isDisabled}
                          onChange={() => toggleMarket(market.market_id)}
                          className="h-4 w-4 accent-[#1A6FD4]"
                        />
                        <span>{market.market_name}</span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>
            )}
          </Card>

          {!loadingRankings && rankings.length > 0 && (
            <>
              {selectedMarkets.length < 2 ? (
                <Alert variant="info">
                  Select at least 2 markets above to compare them side by side.
                </Alert>
              ) : loadingHistory ? (
                <Card>
                  <p className="text-[16px] font-normal text-[#505050]">
                    Calculating 12-week statistics...
                  </p>
                </Card>
              ) : (
                <>
                  {/* Stacked comparison cards under 768px */}
                  <div className="space-y-[14px] md:hidden">
                    {selectedMarkets.map((market) => {
                      const stats = statsByMarket[market.market_id] || {}
                      const diff =
                        bestSelectedPrice !== null
                          ? market.latest_price - bestSelectedPrice
                          : null
                      const diffPct =
                        bestSelectedPrice && bestSelectedPrice > 0
                          ? (diff / bestSelectedPrice) * 100
                          : null

                      const isBestLatest = rowWinners.latest.has(
                        market.market_id,
                      )
                      const isBestChange = rowWinners.change.has(
                        market.market_id,
                      )
                      const isBestAvg = rowWinners.avg.has(market.market_id)
                      const isBestHigh = rowWinners.high.has(market.market_id)
                      const isBestLow = rowWinners.low.has(market.market_id)

                      return (
                        <Card
                          key={market.market_id}
                          as="article"
                          className={[
                            'space-y-[14px]',
                            isBestLatest
                              ? 'border-l-[3px] border-l-[#1A6FD4]'
                              : '',
                          ].join(' ')}
                        >
                          <div className="flex items-start justify-between gap-[14px]">
                            <div>
                              <h2 className="text-[18px] font-medium text-[#0E0E0E]">
                                {market.market_name}
                              </h2>
                              <p className="text-[14px] text-[#505050]">
                                {[market.district, market.province]
                                  .filter(Boolean)
                                  .join(', ')}
                              </p>
                            </div>
                            <span className="text-[13px] text-[#505050] tabular-nums">
                              {formatDate(market.latest_date)}
                            </span>
                          </div>

                          <dl className="grid grid-cols-2 gap-[14px] border-t border-[#E5E7EB] pt-[14px] text-[15px]">
                            <div>
                              <dt className="text-[13px] text-[#505050]">
                                Latest price
                              </dt>
                              <dd
                                className={[
                                  'tabular-nums',
                                  isBestLatest
                                    ? 'font-medium text-[#1A6FD4]'
                                    : 'text-[#0E0E0E]',
                                ].join(' ')}
                              >
                                {formatPrice(market.latest_price)} RWF/kg
                              </dd>
                            </div>

                            <div>
                              <dt className="text-[13px] text-[#505050]">
                                4-week change
                              </dt>
                              <dd className="flex items-center gap-[6px]">
                                <ChangeBadge changePct={market.change_pct} />
                                {isBestChange && (
                                  <span className="text-[12px] text-[#1A6FD4]">
                                    Best
                                  </span>
                                )}
                              </dd>
                            </div>

                            <div>
                              <dt className="text-[13px] text-[#505050]">
                                12-week average
                              </dt>
                              <dd
                                className={[
                                  'tabular-nums',
                                  isBestAvg
                                    ? 'font-medium text-[#1A6FD4]'
                                    : 'text-[#0E0E0E]',
                                ].join(' ')}
                              >
                                {stats.average !== null &&
                                stats.average !== undefined
                                  ? `${formatPrice(stats.average)} RWF/kg`
                                  : '—'}
                              </dd>
                            </div>

                            <div>
                              <dt className="text-[13px] text-[#505050]">
                                12-week highest
                              </dt>
                              <dd
                                className={[
                                  'tabular-nums',
                                  isBestHigh
                                    ? 'font-medium text-[#1A6FD4]'
                                    : 'text-[#0E0E0E]',
                                ].join(' ')}
                              >
                                {stats.highest !== null &&
                                stats.highest !== undefined
                                  ? `${formatPrice(stats.highest)} RWF/kg`
                                  : '—'}
                              </dd>
                            </div>

                            <div>
                              <dt className="text-[13px] text-[#505050]">
                                12-week lowest
                              </dt>
                              <dd
                                className={[
                                  'tabular-nums',
                                  isBestLow
                                    ? 'font-medium text-[#1A6FD4]'
                                    : 'text-[#0E0E0E]',
                                ].join(' ')}
                              >
                                {stats.lowest !== null &&
                                stats.lowest !== undefined
                                  ? `${formatPrice(stats.lowest)} RWF/kg`
                                  : '—'}
                              </dd>
                            </div>

                            <div>
                              <dt className="text-[13px] text-[#505050]">
                                Vs. best selected
                              </dt>
                              <dd className="tabular-nums">
                                {diff === null ? (
                                  '—'
                                ) : Math.abs(diff) < 1e-9 ? (
                                  <span className="font-medium text-[#1A6FD4]">
                                    Best (0 RWF / 0%)
                                  </span>
                                ) : (
                                  <span className="text-[#505050]">
                                    -{formatPrice(Math.abs(diff))} RWF (-
                                    {formatCompactPercent(Math.abs(diffPct))}%)
                                  </span>
                                )}
                              </dd>
                            </div>
                          </dl>
                        </Card>
                      )
                    })}
                  </div>

                  {/* Shared table on >= 768px */}
                  <Card noPadding className="hidden overflow-x-auto md:block">
                    <table className="w-full border-collapse text-left text-[16px] font-normal">
                      <thead>
                        <tr className="border-b border-[#E5E7EB] bg-[#F5F5F5] text-[#0E0E0E]">
                          <th className="min-w-[220px] border-r border-[#E5E7EB] bg-[#F5F5F5] px-[16px] py-[14px] text-[14px] font-medium">
                            Metric
                          </th>
                          {selectedMarkets.map((market) => (
                            <th
                              key={market.market_id}
                              className="min-w-[180px] px-[16px] py-[14px] text-right font-medium"
                            >
                              <div className="text-[16px] font-medium text-[#0E0E0E]">
                                {market.market_name}
                              </div>
                              <div className="text-[13px] font-normal text-[#505050]">
                                {[market.district, market.province]
                                  .filter(Boolean)
                                  .join(', ')}
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {/* Row 1: Latest price */}
                        <tr className="border-b border-[#E5E7EB]">
                          <th
                            scope="row"
                            className="border-r border-[#E5E7EB] bg-[#FFFFFF] px-[16px] py-[14px] text-[15px] font-normal text-[#505050]"
                          >
                            Latest price
                          </th>
                          {selectedMarkets.map((market) => {
                            const isBest = rowWinners.latest.has(
                              market.market_id,
                            )
                            return (
                              <td
                                key={market.market_id}
                                className={[
                                  'px-[16px] py-[14px] text-right align-top',
                                  cellHighlight(isBest),
                                ].join(' ')}
                              >
                                <div className="whitespace-nowrap">
                                  <span
                                    className={[
                                      'text-[18px] tabular-nums',
                                      isBest
                                        ? 'font-medium text-[#1A6FD4]'
                                        : 'font-normal text-[#0E0E0E]',
                                    ].join(' ')}
                                  >
                                    {formatPrice(market.latest_price)} RWF/kg
                                  </span>
                                </div>
                                <div className="mt-[6px] text-[13px] text-[#505050] tabular-nums">
                                  {formatDate(market.latest_date)}
                                </div>
                              </td>
                            )
                          })}
                        </tr>

                        {/* Row 2: Change over 4 weeks */}
                        <tr className="border-b border-[#E5E7EB]">
                          <th
                            scope="row"
                            className="border-r border-[#E5E7EB] bg-[#FFFFFF] px-[16px] py-[14px] text-[15px] font-normal text-[#505050]"
                          >
                            Change over 4 weeks
                          </th>
                          {selectedMarkets.map((market) => {
                            const isBest = rowWinners.change.has(
                              market.market_id,
                            )
                            return (
                              <td
                                key={market.market_id}
                                className={[
                                  'px-[16px] py-[14px] text-right',
                                  cellHighlight(isBest),
                                ].join(' ')}
                              >
                                <div className="inline-flex items-center justify-end gap-[6px]">
                                  <ChangeBadge changePct={market.change_pct} />
                                  {isBest && (
                                    <span className="text-[12px] font-normal text-[#1A6FD4]">
                                      Best
                                    </span>
                                  )}
                                </div>
                              </td>
                            )
                          })}
                        </tr>

                        {/* Row 3: 12-week average */}
                        <tr className="border-b border-[#E5E7EB]">
                          <th
                            scope="row"
                            className="border-r border-[#E5E7EB] bg-[#FFFFFF] px-[16px] py-[14px] text-[15px] font-normal text-[#505050]"
                          >
                            12-week average
                          </th>
                          {selectedMarkets.map((market) => {
                            const avg = statsByMarket[market.market_id]?.average
                            const isBest = rowWinners.avg.has(market.market_id)
                            return (
                              <td
                                key={market.market_id}
                                className={[
                                  'px-[16px] py-[14px] text-right tabular-nums whitespace-nowrap',
                                  cellHighlight(isBest),
                                ].join(' ')}
                              >
                                <span
                                  className={
                                    isBest
                                      ? 'font-medium text-[#1A6FD4]'
                                      : 'text-[#0E0E0E]'
                                  }
                                >
                                  {avg !== null && avg !== undefined
                                    ? `${formatPrice(avg)} RWF/kg`
                                    : '—'}
                                </span>
                              </td>
                            )
                          })}
                        </tr>

                        {/* Row 4: 12-week highest */}
                        <tr className="border-b border-[#E5E7EB]">
                          <th
                            scope="row"
                            className="border-r border-[#E5E7EB] bg-[#FFFFFF] px-[16px] py-[14px] text-[15px] font-normal text-[#505050]"
                          >
                            12-week highest
                          </th>
                          {selectedMarkets.map((market) => {
                            const high =
                              statsByMarket[market.market_id]?.highest
                            const isBest = rowWinners.high.has(market.market_id)
                            return (
                              <td
                                key={market.market_id}
                                className={[
                                  'px-[16px] py-[14px] text-right tabular-nums whitespace-nowrap',
                                  cellHighlight(isBest),
                                ].join(' ')}
                              >
                                <span
                                  className={
                                    isBest
                                      ? 'font-medium text-[#1A6FD4]'
                                      : 'text-[#0E0E0E]'
                                  }
                                >
                                  {high !== null && high !== undefined
                                    ? `${formatPrice(high)} RWF/kg`
                                    : '—'}
                                </span>
                              </td>
                            )
                          })}
                        </tr>

                        {/* Row 5: 12-week lowest */}
                        <tr className="border-b border-[#E5E7EB]">
                          <th
                            scope="row"
                            className="border-r border-[#E5E7EB] bg-[#FFFFFF] px-[16px] py-[14px] text-[15px] font-normal text-[#505050]"
                          >
                            12-week lowest
                          </th>
                          {selectedMarkets.map((market) => {
                            const low = statsByMarket[market.market_id]?.lowest
                            const isBest = rowWinners.low.has(market.market_id)
                            return (
                              <td
                                key={market.market_id}
                                className={[
                                  'px-[16px] py-[14px] text-right tabular-nums whitespace-nowrap',
                                  cellHighlight(isBest),
                                ].join(' ')}
                              >
                                <span
                                  className={
                                    isBest
                                      ? 'font-medium text-[#1A6FD4]'
                                      : 'text-[#0E0E0E]'
                                  }
                                >
                                  {low !== null && low !== undefined
                                    ? `${formatPrice(low)} RWF/kg`
                                    : '—'}
                                </span>
                              </td>
                            )
                          })}
                        </tr>

                        {/* Row 6: Difference from best selected market */}
                        <tr>
                          <th
                            scope="row"
                            className="border-r border-[#E5E7EB] bg-[#FFFFFF] px-[16px] py-[14px] text-[15px] font-normal text-[#505050]"
                          >
                            Difference from best selected market
                          </th>
                          {selectedMarkets.map((market) => {
                            const diff =
                              bestSelectedPrice !== null
                                ? market.latest_price - bestSelectedPrice
                                : null
                            const diffPct =
                              bestSelectedPrice && bestSelectedPrice > 0
                                ? (diff / bestSelectedPrice) * 100
                                : null
                            const isBest = rowWinners.diff.has(market.market_id)

                            return (
                              <td
                                key={market.market_id}
                                className={[
                                  'px-[16px] py-[14px] text-right tabular-nums whitespace-nowrap',
                                  cellHighlight(isBest),
                                ].join(' ')}
                              >
                                {diff === null ? (
                                  '—'
                                ) : Math.abs(diff) < 1e-9 ? (
                                  <span className="font-medium text-[#1A6FD4]">
                                    Best (0 RWF / 0%)
                                  </span>
                                ) : (
                                  <span className="text-[#505050]">
                                    -{formatPrice(Math.abs(diff))} RWF (-
                                    {formatCompactPercent(Math.abs(diffPct))}%)
                                  </span>
                                )}
                              </td>
                            )
                          })}
                        </tr>
                      </tbody>
                    </table>
                  </Card>
                </>
              )}
            </>
          )}
        </div>
      )}
    </section>
  )
}
