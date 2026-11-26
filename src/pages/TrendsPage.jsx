import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import Alert from '../components/Alert.jsx'
import Card from '../components/Card.jsx'
import CropSelect from '../components/CropSelect.jsx'
import EnvErrorAlert from '../components/EnvErrorAlert.jsx'
import PageHeader from '../components/PageHeader.jsx'
import { formatCompactPercent, formatPrice } from '../lib/format.js'
import {
  buildTrendChartData,
  computeTrendSummary,
  getCrops,
  getMarketRanking,
  getTwelveWeekPrices,
} from '../lib/prices.js'
import { isSupabaseConfigured } from '../lib/supabase.js'

const MAX_MARKETS = 3

const LINE_STYLES = [
  { stroke: '#1A6FD4', dashArray: undefined, label: 'Solid' },
  { stroke: '#0E0E0E', dashArray: '6 4', label: 'Dashed' },
  { stroke: '#505050', dashArray: '2 3', label: 'Dotted' },
]

function LineSwatch({ stroke, dashArray }) {
  return (
    <svg
      width="24"
      height="10"
      viewBox="0 0 24 10"
      aria-hidden="true"
      className="shrink-0"
    >
      <line
        x1="1"
        y1="5"
        x2="23"
        y2="5"
        stroke={stroke}
        strokeWidth="2.2"
        strokeDasharray={dashArray}
      />
    </svg>
  )
}

function TrendTooltip({ active, payload, marketsByKey }) {
  if (!active || !payload || payload.length === 0) return null
  const point = payload[0]?.payload

  return (
    <div className="rounded-[4px] border border-[#E5E7EB] bg-[#FFFFFF] px-[14px] py-[10px] text-[14px] font-normal text-[#0E0E0E]">
      <p className="mb-[6px] font-medium text-[#0E0E0E]">
        {point?.fullDate || point?.label}
      </p>
      <ul className="space-y-[6px]">
        {payload.map((entry) => {
          const meta = marketsByKey[entry.dataKey]
          if (!meta) return null
          return (
            <li
              key={entry.dataKey}
              className="flex items-center justify-between gap-[14px]"
            >
              <span className="flex items-center gap-[6px] text-[#505050]">
                <LineSwatch
                  stroke={meta.style.stroke}
                  dashArray={meta.style.dashArray}
                />
                <span>{meta.market_name}</span>
              </span>
              <span className="text-[#0E0E0E] tabular-nums whitespace-nowrap">
                {formatPrice(entry.value)} RWF/kg
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function TotalChangeCell({ changeRwf, changePct }) {
  if (
    changeRwf === null ||
    changeRwf === undefined ||
    changePct === null ||
    changePct === undefined
  ) {
    return <span className="text-[#505050] tabular-nums">—</span>
  }

  if (changeRwf > 0) {
    return (
      <span className="text-[#1E6B45] tabular-nums whitespace-nowrap">
        +{formatPrice(changeRwf)} RWF (+{formatCompactPercent(changePct)}%)
      </span>
    )
  }

  if (changeRwf < 0) {
    return (
      <span className="text-[#B42318] tabular-nums whitespace-nowrap">
        -{formatPrice(Math.abs(changeRwf))} RWF (-
        {formatCompactPercent(Math.abs(changePct))}%)
      </span>
    )
  }

  return (
    <span className="text-[#505050] tabular-nums whitespace-nowrap">
      0 RWF (0%)
    </span>
  )
}

export default function TrendsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialQueryRef = useRef({
    crop: searchParams.get('crop'),
    markets: searchParams.get('markets'),
    appliedMarkets: false,
  })

  const [crops, setCrops] = useState([])
  const [selectedCropId, setSelectedCropId] = useState('')
  const [rankings, setRankings] = useState([])
  const [selectedMarketIds, setSelectedMarketIds] = useState([])
  const [historyRows, setHistoryRows] = useState([])

  const [loadingCrops, setLoadingCrops] = useState(isSupabaseConfigured)
  const [loadingRankings, setLoadingRankings] = useState(false)
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [error, setError] = useState(null)

  const [isNarrow, setIsNarrow] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(max-width: 639px)').matches
      : false,
  )

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const mq = window.matchMedia('(max-width: 639px)')
    const onChange = (e) => setIsNarrow(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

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
        const requestedCrop = initialQueryRef.current.crop
        const match = requestedCrop
          ? list.find((c) => String(c.id) === String(requestedCrop))
          : null
        setSelectedCropId((prev) => prev || String((match || list[0]).id))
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

      let nextMarketIds = null
      const init = initialQueryRef.current
      if (!init.appliedMarkets && init.markets) {
        init.appliedMarkets = true
        const availableIds = new Set(sorted.map((m) => m.market_id))
        const parsed = init.markets
          .split(',')
          .map((s) => Number(s.trim()))
          .filter(
            (id, idx, arr) => availableIds.has(id) && arr.indexOf(id) === idx,
          )
          .slice(0, MAX_MARKETS)

        if (parsed.length > 0) {
          nextMarketIds = parsed
        }
      } else {
        init.appliedMarkets = true
      }

      setSelectedMarketIds(
        nextMarketIds ?? sorted.slice(0, MAX_MARKETS).map((m) => m.market_id),
      )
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

  useEffect(() => {
    if (!selectedCropId || loadingRankings) return
    const params = { crop: String(selectedCropId) }
    if (selectedMarketIds.length > 0) {
      params.markets = selectedMarketIds.join(',')
    }
    setSearchParams(params, { replace: true })
  }, [selectedCropId, selectedMarketIds, loadingRankings, setSearchParams])

  const selectedMarkets = useMemo(() => {
    const idSet = new Set(selectedMarketIds)
    return rankings
      .filter((r) => idSet.has(r.market_id))
      .map((market, index) => ({
        ...market,
        dataKey: `m_${market.market_id}`,
        style: LINE_STYLES[index % LINE_STYLES.length],
      }))
  }, [rankings, selectedMarketIds])

  const marketsByKey = useMemo(() => {
    const map = {}
    for (const m of selectedMarkets) {
      map[m.dataKey] = m
    }
    return map
  }, [selectedMarkets])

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
      selectedMarketIds.length === 0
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

  const chartData = useMemo(
    () => buildTrendChartData(historyRows, selectedMarketIds),
    [historyRows, selectedMarketIds],
  )

  const summaryByMarket = useMemo(
    () => computeTrendSummary(historyRows, selectedMarketIds),
    [historyRows, selectedMarketIds],
  )

  const xTicks = useMemo(() => {
    const n = chartData.length
    if (n === 0) return []
    if (isNarrow) {
      if (n <= 4) return chartData.map((d) => d.label)
      const indices = [
        0,
        Math.round((n - 1) / 3),
        Math.round((2 * (n - 1)) / 3),
        n - 1,
      ]
      return [...new Set(indices)].map((i) => chartData[i].label)
    }
    if (n <= 6) return chartData.map((d) => d.label)
    const indices = []
    for (let i = 0; i < n; i += 2) indices.push(i)
    if (indices[indices.length - 1] !== n - 1) indices.push(n - 1)
    return indices.map((i) => chartData[i].label)
  }, [chartData, isNarrow])

  const yDomain = useMemo(() => {
    let minVal = Infinity
    let maxVal = -Infinity
    for (const row of historyRows) {
      if (Number.isFinite(row.price_rwf)) {
        if (row.price_rwf < minVal) minVal = row.price_rwf
        if (row.price_rwf > maxVal) maxVal = row.price_rwf
      }
    }
    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
      return ['auto', 'auto']
    }
    const low = Math.max(0, Math.floor((minVal - 25) / 50) * 50)
    const high = Math.ceil((maxVal + 25) / 50) * 50
    return [low, high === low ? low + 50 : high]
  }, [historyRows])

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

  const handleCropChange = (nextCropId) => {
    initialQueryRef.current.appliedMarkets = true
    setSelectedCropId(nextCropId)
  }

  const handleRetry = () => {
    if (crops.length === 0) {
      loadCrops()
    } else if (rankings.length === 0 && selectedCropId) {
      loadRankingsForCrop(selectedCropId)
    } else {
      loadHistory()
    }
  }

  return (
    <section className="space-y-[36px]">
      <PageHeader
        title="Price history"
        description="Track 12-week price trends across 1 to 3 markets for any crop."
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
        <Alert variant="error" title="Could not load price history">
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
              id="trends-crop-select"
              crops={crops}
              value={selectedCropId}
              onChange={handleCropChange}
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
                  Markets to plot ({selectedMarketIds.length}/{MAX_MARKETS}{' '}
                  selected, pick 1 to 3)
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
              {selectedMarkets.length === 0 ? (
                <Alert variant="info">
                  Select at least 1 market above to view its 12-week price
                  history.
                </Alert>
              ) : loadingHistory ? (
                <Card>
                  <p className="text-[16px] font-normal text-[#505050]">
                    Loading 12-week price history...
                  </p>
                </Card>
              ) : chartData.length === 0 ? (
                <Card>
                  <p className="text-[16px] font-normal text-[#505050]">
                    No approved price history found for the selected markets in
                    the last 12 weeks.
                  </p>
                </Card>
              ) : (
                <>
                  {/* Chart card */}
                  <Card className="space-y-[14px]">
                    <div className="flex flex-wrap items-center justify-between gap-[14px]">
                      <span className="text-[14px] font-normal text-[#505050]">
                        RWF/kg (last 12 weeks)
                      </span>
                      <div
                        aria-label="Chart legend"
                        className="flex flex-wrap items-center gap-[10px]"
                      >
                        {selectedMarkets.map((market) => (
                          <span
                            key={market.market_id}
                            className="chip-neutral gap-[6px] border border-[#E5E7EB]"
                          >
                            <LineSwatch
                              stroke={market.style.stroke}
                              dashArray={market.style.dashArray}
                            />
                            <span>{market.market_name}</span>
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="h-[280px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart
                          data={chartData}
                          margin={{
                            top: 8,
                            right: isNarrow ? 10 : 16,
                            left: isNarrow ? 0 : 4,
                            bottom: 4,
                          }}
                        >
                          <CartesianGrid
                            stroke="#E5E7EB"
                            strokeWidth={1}
                            vertical={false}
                          />
                          <XAxis
                            dataKey="label"
                            ticks={xTicks}
                            tick={{ fill: '#505050', fontSize: 12 }}
                            axisLine={{ stroke: '#E5E7EB' }}
                            tickLine={false}
                            tickMargin={8}
                            padding={{ left: 6, right: 6 }}
                          />
                          <YAxis
                            domain={yDomain}
                            tickFormatter={formatPrice}
                            tick={{ fill: '#505050', fontSize: 12 }}
                            axisLine={false}
                            tickLine={false}
                            width={isNarrow ? 48 : 56}
                          />
                          <Tooltip
                            content={
                              <TrendTooltip marketsByKey={marketsByKey} />
                            }
                            cursor={{ stroke: '#E5E7EB', strokeWidth: 1 }}
                          />
                          {selectedMarkets.map((market) => (
                            <Line
                              key={market.market_id}
                              type="monotone"
                              dataKey={market.dataKey}
                              name={market.market_name}
                              stroke={market.style.stroke}
                              strokeWidth={2}
                              strokeDasharray={market.style.dashArray}
                              dot={{
                                r: 2.5,
                                fill: market.style.stroke,
                                strokeWidth: 0,
                              }}
                              activeDot={{
                                r: 4,
                                fill: market.style.stroke,
                                strokeWidth: 0,
                              }}
                              isAnimationActive={false}
                              connectNulls
                            />
                          ))}
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </Card>

                  {/* Stacked summary cards under 768px */}
                  <div className="space-y-[14px] md:hidden">
                    {selectedMarkets.map((market) => {
                      const s = summaryByMarket[market.market_id] || {}
                      return (
                        <Card
                          key={market.market_id}
                          as="article"
                          className="space-y-[14px]"
                        >
                          <div className="flex items-center gap-[10px] text-[16px] font-medium text-[#0E0E0E]">
                            <LineSwatch
                              stroke={market.style.stroke}
                              dashArray={market.style.dashArray}
                            />
                            <span>{market.market_name}</span>
                          </div>
                          <dl className="grid grid-cols-2 gap-[14px] border-t border-[#E5E7EB] pt-[14px] text-[15px]">
                            <div>
                              <dt className="text-[13px] text-[#505050]">
                                First price (12w ago)
                              </dt>
                              <dd className="text-[#0E0E0E] tabular-nums">
                                {s.firstPrice !== null
                                  ? `${formatPrice(s.firstPrice)} RWF/kg`
                                  : '—'}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-[13px] text-[#505050]">
                                Latest price
                              </dt>
                              <dd className="text-[#0E0E0E] tabular-nums">
                                {s.latestPrice !== null
                                  ? `${formatPrice(s.latestPrice)} RWF/kg`
                                  : '—'}
                              </dd>
                            </div>
                            <div className="col-span-2">
                              <dt className="text-[13px] text-[#505050]">
                                Total change
                              </dt>
                              <dd>
                                <TotalChangeCell
                                  changeRwf={s.changeRwf}
                                  changePct={s.changePct}
                                />
                              </dd>
                            </div>
                            <div>
                              <dt className="text-[13px] text-[#505050]">
                                Highest
                              </dt>
                              <dd className="text-[#0E0E0E] tabular-nums">
                                {s.highest !== null
                                  ? `${formatPrice(s.highest)} RWF/kg`
                                  : '—'}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-[13px] text-[#505050]">
                                Lowest
                              </dt>
                              <dd className="text-[#0E0E0E] tabular-nums">
                                {s.lowest !== null
                                  ? `${formatPrice(s.lowest)} RWF/kg`
                                  : '—'}
                              </dd>
                            </div>
                          </dl>
                        </Card>
                      )
                    })}
                  </div>

                  {/* Shared summary table on >= 768px */}
                  <Card noPadding className="hidden overflow-x-auto md:block">
                    <table className="w-full border-collapse text-left text-[16px] font-normal">
                      <thead>
                        <tr className="border-b border-[#E5E7EB] bg-[#F5F5F5] text-[14px] text-[#0E0E0E]">
                          <th className="px-[16px] py-[14px] font-medium">
                            Market
                          </th>
                          <th className="px-[16px] py-[14px] text-right font-medium">
                            First price (12w ago)
                          </th>
                          <th className="px-[16px] py-[14px] text-right font-medium">
                            Latest price
                          </th>
                          <th className="px-[16px] py-[14px] text-right font-medium">
                            Total change
                          </th>
                          <th className="px-[16px] py-[14px] text-right font-medium">
                            Highest
                          </th>
                          <th className="px-[16px] py-[14px] text-right font-medium">
                            Lowest
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedMarkets.map((market) => {
                          const s = summaryByMarket[market.market_id] || {}
                          return (
                            <tr
                              key={market.market_id}
                              className="border-b border-[#E5E7EB] last:border-b-0"
                            >
                              <td className="px-[16px] py-[14px] text-[#0E0E0E]">
                                <span className="inline-flex items-center gap-[10px]">
                                  <LineSwatch
                                    stroke={market.style.stroke}
                                    dashArray={market.style.dashArray}
                                  />
                                  <span>{market.market_name}</span>
                                </span>
                              </td>
                              <td className="px-[16px] py-[14px] text-right text-[#505050] tabular-nums whitespace-nowrap">
                                {s.firstPrice !== null
                                  ? `${formatPrice(s.firstPrice)} RWF/kg`
                                  : '—'}
                              </td>
                              <td className="px-[16px] py-[14px] text-right text-[#0E0E0E] tabular-nums whitespace-nowrap">
                                {s.latestPrice !== null
                                  ? `${formatPrice(s.latestPrice)} RWF/kg`
                                  : '—'}
                              </td>
                              <td className="px-[16px] py-[14px] text-right">
                                <TotalChangeCell
                                  changeRwf={s.changeRwf}
                                  changePct={s.changePct}
                                />
                              </td>
                              <td className="px-[16px] py-[14px] text-right text-[#0E0E0E] tabular-nums whitespace-nowrap">
                                {s.highest !== null
                                  ? `${formatPrice(s.highest)} RWF/kg`
                                  : '—'}
                              </td>
                              <td className="px-[16px] py-[14px] text-right text-[#505050] tabular-nums whitespace-nowrap">
                                {s.lowest !== null
                                  ? `${formatPrice(s.lowest)} RWF/kg`
                                  : '—'}
                              </td>
                            </tr>
                          )
                        })}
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
