import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Alert from '../components/Alert.jsx'
import Card from '../components/Card.jsx'
import ChangeBadge from '../components/ChangeBadge.jsx'
import CropSelect from '../components/CropSelect.jsx'
import EnvErrorAlert from '../components/EnvErrorAlert.jsx'
import PageHeader from '../components/PageHeader.jsx'
import SourceChip from '../components/SourceChip.jsx'
import { useAuth } from '../lib/auth.jsx'
import { formatCompactPercent, formatDate, formatPrice } from '../lib/format.js'
import { getCrops, getMarketRanking } from '../lib/prices.js'
import { isSupabaseConfigured } from '../lib/supabase.js'

export default function HomePage() {
  const { user } = useAuth()

  const [crops, setCrops] = useState([])
  const [selectedCropId, setSelectedCropId] = useState('')
  const [rankings, setRankings] = useState([])
  const [sortBy, setSortBy] = useState('highest')
  const [loadingCrops, setLoadingCrops] = useState(isSupabaseConfigured)
  const [loadingRankings, setLoadingRankings] = useState(false)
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

  const loadRankings = useCallback(async (cropId) => {
    if (!isSupabaseConfigured || !cropId) return

    setLoadingRankings(true)
    setError(null)
    try {
      const data = await getMarketRanking(Number(cropId))
      setRankings(data)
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
      loadRankings(selectedCropId)
    }
  }, [selectedCropId, loadRankings])

  const selectedCrop = useMemo(
    () => crops.find((c) => String(c.id) === String(selectedCropId)) || null,
    [crops, selectedCropId],
  )

  const { bestMarket, lowestMarket, spreadPct, topThreeMarketIds } =
    useMemo(() => {
      if (rankings.length === 0) {
        return {
          bestMarket: null,
          lowestMarket: null,
          spreadPct: null,
          topThreeMarketIds: [],
        }
      }
      const byPrice = [...rankings].sort(
        (a, b) =>
          b.latest_price - a.latest_price ||
          a.market_name.localeCompare(b.market_name),
      )
      const best = byPrice[0]
      const lowest = byPrice[byPrice.length - 1]
      const pct =
        lowest && lowest.latest_price > 0
          ? ((best.latest_price - lowest.latest_price) / lowest.latest_price) *
            100
          : null

      return {
        bestMarket: best,
        lowestMarket: lowest,
        spreadPct: pct,
        topThreeMarketIds: byPrice.slice(0, 3).map((m) => m.market_id),
      }
    }, [rankings])

  const sortedRankings = useMemo(() => {
    const list = [...rankings]
    if (sortBy === 'rise') {
      return list.sort((a, b) => {
        const aNull = a.change_pct === null
        const bNull = b.change_pct === null
        if (aNull && bNull) {
          return (
            b.latest_price - a.latest_price ||
            a.market_name.localeCompare(b.market_name)
          )
        }
        if (aNull) return 1
        if (bNull) return -1
        return (
          b.change_pct - a.change_pct ||
          b.latest_price - a.latest_price ||
          a.market_name.localeCompare(b.market_name)
        )
      })
    }

    return list.sort(
      (a, b) =>
        b.latest_price - a.latest_price ||
        a.market_name.localeCompare(b.market_name),
    )
  }, [rankings, sortBy])

  const handleRetry = () => {
    if (crops.length === 0) {
      loadCrops()
    } else if (selectedCropId) {
      loadRankings(selectedCropId)
    }
  }

  return (
    <section className="space-y-[36px]">
      <PageHeader
        title="Where should I sell?"
        description="Pick a crop to see which markets pay the most right now and how prices moved over the last 4 weeks."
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
        <Alert variant="error" title="Could not load market prices">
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
          {/* Controls card */}
          <Card>
            <div className="flex flex-col gap-[24px] sm:flex-row sm:items-end sm:justify-between">
              <CropSelect
                id="crop-select"
                crops={crops}
                value={selectedCropId}
                onChange={setSelectedCropId}
              />

              <div className="w-full sm:w-auto">
                <span className="mb-[6px] block text-[14px] font-normal text-[#505050]">
                  Sort by
                </span>
                <div
                  role="group"
                  aria-label="Sort markets"
                  className="grid grid-cols-2 gap-[6px] sm:inline-flex"
                >
                  <button
                    type="button"
                    onClick={() => setSortBy('highest')}
                    aria-pressed={sortBy === 'highest'}
                    className={[
                      'min-h-[48px] cursor-pointer rounded-[4px] border px-[14px] py-[10px] text-[15px] font-normal transition-colors sm:text-[16px]',
                      sortBy === 'highest'
                        ? 'border-[#0E0E0E] bg-[#0E0E0E] text-[#FFFFFF]'
                        : 'border-[#0E0E0E33] bg-transparent text-[#0E0E0E] hover:border-[#0E0E0E]',
                    ].join(' ')}
                  >
                    Highest price
                  </button>
                  <button
                    type="button"
                    onClick={() => setSortBy('rise')}
                    aria-pressed={sortBy === 'rise'}
                    className={[
                      'min-h-[48px] cursor-pointer rounded-[4px] border px-[14px] py-[10px] text-[15px] font-normal transition-colors sm:text-[16px]',
                      sortBy === 'rise'
                        ? 'border-[#0E0E0E] bg-[#0E0E0E] text-[#FFFFFF]'
                        : 'border-[#0E0E0E33] bg-transparent text-[#0E0E0E] hover:border-[#0E0E0E]',
                    ].join(' ')}
                  >
                    Biggest 4-week rise
                  </button>
                </div>
              </div>
            </div>
          </Card>

          {loadingRankings ? (
            <Card>
              <p className="text-[16px] font-normal text-[#505050]">
                Loading market prices...
              </p>
            </Card>
          ) : sortedRankings.length === 0 ? (
            <Card>
              <p className="text-[16px] font-normal text-[#505050]">
                No approved prices found for{' '}
                {selectedCrop?.name || 'this crop'}.
              </p>
            </Card>
          ) : (
            <>
              {/* Best market highlight card */}
              {bestMarket && (
                <Card className="border-l-[3px] border-l-[#1A6FD4]">
                  <div className="flex flex-col gap-[14px] sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-[6px]">
                      <p className="text-[16px] font-normal text-[#0E0E0E] sm:text-[18px]">
                        Best price for {bestMarket.crop_name}:{' '}
                        <span className="font-medium text-[#0E0E0E]">
                          {bestMarket.market_name}
                        </span>{' '}
                        at{' '}
                        <span className="font-medium text-[#1A6FD4] tabular-nums">
                          {formatPrice(bestMarket.latest_price)} RWF/kg
                        </span>
                      </p>
                      {lowestMarket &&
                        lowestMarket.market_id !== bestMarket.market_id &&
                        spreadPct !== null && (
                          <p className="text-[16px] font-normal text-[#505050] tabular-nums">
                            {formatCompactPercent(spreadPct)}% above the lowest
                            market ({lowestMarket.market_name} at{' '}
                            {formatPrice(lowestMarket.latest_price)} RWF/kg)
                          </p>
                        )}
                    </div>

                    <Link
                      to={`/trends?crop=${selectedCropId}&markets=${topThreeMarketIds.join(',')}`}
                      className="text-[16px] font-normal text-[#1A6FD4] underline underline-offset-4 hover:text-[#0E0E0E] whitespace-nowrap"
                    >
                      See the price history for {bestMarket.crop_name}
                    </Link>
                  </div>
                </Card>
              )}

              {/* Stacked cards under 768px */}
              <div className="space-y-[14px] md:hidden">
                {sortedRankings.map((row, index) => {
                  const isBest =
                    bestMarket && row.market_id === bestMarket.market_id
                  return (
                    <Card
                      key={row.market_id}
                      as="article"
                      className={
                        isBest ? 'border-l-[3px] border-l-[#1A6FD4]' : ''
                      }
                    >
                      <div className="flex items-start justify-between gap-[14px]">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-[6px]">
                            <span className="text-[14px] font-normal text-[#505050] tabular-nums">
                              #{index + 1}
                            </span>
                            <h2 className="text-[18px] font-normal leading-[1.3] text-[#0E0E0E]">
                              {row.market_name}
                            </h2>
                            {isBest && (
                              <span className="text-[13px] font-normal text-[#1A6FD4]">
                                Best price
                              </span>
                            )}
                          </div>
                          <p className="mt-[6px] text-[14px] font-normal text-[#505050]">
                            {[row.district, row.province]
                              .filter(Boolean)
                              .join(', ')}
                          </p>
                        </div>
                      </div>

                      <div className="mt-[14px] flex items-baseline justify-between gap-[14px] border-t border-[#E5E7EB] pt-[14px]">
                        <p className="text-[22px] font-normal leading-[1.2] text-[#0E0E0E] tabular-nums">
                          {formatPrice(row.latest_price)}{' '}
                          <span className="text-[15px] text-[#505050]">
                            RWF/kg
                          </span>
                        </p>
                        <div className="text-[16px]">
                          <ChangeBadge changePct={row.change_pct} />
                        </div>
                      </div>

                      <div className="mt-[14px] flex items-center justify-between gap-[14px] text-[14px] text-[#505050]">
                        <span className="tabular-nums">
                          {formatDate(row.latest_date)}
                        </span>
                        <SourceChip source={row.source} />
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
                      <th className="w-16 px-[16px] py-[14px] font-medium">
                        Rank
                      </th>
                      <th className="px-[16px] py-[14px] font-medium">
                        Market
                      </th>
                      <th className="px-[16px] py-[14px] text-right font-medium">
                        Latest price
                      </th>
                      <th className="px-[16px] py-[14px] text-right font-medium">
                        4-week change
                      </th>
                      <th className="px-[16px] py-[14px] font-medium">Date</th>
                      <th className="px-[16px] py-[14px] font-medium">
                        Source
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedRankings.map((row, index) => {
                      const isBest =
                        bestMarket && row.market_id === bestMarket.market_id
                      return (
                        <tr
                          key={row.market_id}
                          className={[
                            'border-b border-[#E5E7EB] last:border-b-0',
                            isBest ? 'bg-[#F5F5F5]/45' : '',
                          ].join(' ')}
                        >
                          <td
                            className={[
                              'px-[16px] py-[14px] text-[#505050] tabular-nums',
                              isBest
                                ? 'text-[#0E0E0E] shadow-[inset_3px_0_0_#1A6FD4]'
                                : '',
                            ].join(' ')}
                          >
                            {index + 1}
                          </td>
                          <td className="px-[16px] py-[14px]">
                            <div className="flex items-center gap-[10px]">
                              <span className="text-[16px] font-normal text-[#0E0E0E]">
                                {row.market_name}
                              </span>
                              {isBest && (
                                <span className="text-[13px] font-normal text-[#1A6FD4]">
                                  Best price
                                </span>
                              )}
                            </div>
                            <div className="text-[14px] font-normal text-[#505050]">
                              {[row.district, row.province]
                                .filter(Boolean)
                                .join(', ')}
                            </div>
                          </td>
                          <td className="px-[16px] py-[14px] text-right whitespace-nowrap">
                            <span className="text-[20px] font-normal text-[#0E0E0E] tabular-nums">
                              {formatPrice(row.latest_price)}
                            </span>{' '}
                            <span className="text-[14px] text-[#505050]">
                              RWF/kg
                            </span>
                          </td>
                          <td className="px-[16px] py-[14px] text-right">
                            <ChangeBadge changePct={row.change_pct} />
                          </td>
                          <td className="px-[16px] py-[14px] text-[#505050] tabular-nums whitespace-nowrap">
                            {formatDate(row.latest_date)}
                          </td>
                          <td className="px-[16px] py-[14px]">
                            <SourceChip source={row.source} />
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
      )}

      {/* Two side-by-side prompt cards after the ranking */}
      <div className="grid grid-cols-1 gap-[24px] md:grid-cols-2">
        <Card className="flex flex-col justify-between gap-[14px]">
          <div className="space-y-[6px]">
            <h2 className="text-[21px] font-light leading-[1.3] text-[#0E0E0E]">
              Not sure what to do? Ask the assistant
            </h2>
            <p className="text-[16px] font-normal leading-[1.6] text-[#505050]">
              Ask a question in plain English and get a short answer grounded in
              the market prices above.
            </p>
          </div>
          <div>
            <Link to="/assistant" className="btn-secondary">
              Ask the assistant
            </Link>
          </div>
        </Card>

        <Card className="flex flex-col justify-between gap-[14px]">
          <div className="space-y-[6px]">
            <h2 className="text-[21px] font-light leading-[1.3] text-[#0E0E0E]">
              Know a market price? Share it
            </h2>
            <p className="text-[16px] font-normal leading-[1.6] text-[#505050]">
              Help other farmers by submitting today&apos;s crop price from your
              local market.
            </p>
          </div>
          <div>
            <Link to={user ? '/submit' : '/login'} className="btn-secondary">
              {user ? 'Submit a price' : 'Sign in to share'}
            </Link>
          </div>
        </Card>
      </div>
    </section>
  )
}
