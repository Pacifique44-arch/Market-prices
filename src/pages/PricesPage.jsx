import { useCallback, useEffect, useState } from 'react'
import Alert from '../components/Alert.jsx'
import Card from '../components/Card.jsx'
import EnvErrorAlert from '../components/EnvErrorAlert.jsx'
import PageHeader from '../components/PageHeader.jsx'
import SourceChip from '../components/SourceChip.jsx'
import { formatDate, formatPrice } from '../lib/format.js'
import { isSupabaseConfigured, supabase } from '../lib/supabase.js'

export default function PricesPage() {
  const [rows, setRows] = useState([])
  const [counts, setCounts] = useState({
    crops: 0,
    markets: 0,
    prices: 0,
  })
  const [loading, setLoading] = useState(isSupabaseConfigured)
  const [error, setError] = useState(null)

  const loadData = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    try {
      const [latestRes, cropsRes, marketsRes, pricesRes] = await Promise.all([
        supabase
          .from('latest_prices')
          .select(
            'id, crop_name, unit, market_name, price_rwf, price_date, source',
          )
          .order('crop_name', { ascending: true })
          .order('market_name', { ascending: true }),
        supabase.from('crops').select('*', { count: 'exact', head: true }),
        supabase.from('markets').select('*', { count: 'exact', head: true }),
        supabase.from('prices').select('*', { count: 'exact', head: true }),
      ])

      const firstError =
        latestRes.error || cropsRes.error || marketsRes.error || pricesRes.error

      if (firstError) {
        throw firstError
      }

      setRows(latestRes.data ?? [])
      setCounts({
        crops: cropsRes.count ?? 0,
        markets: marketsRes.count ?? 0,
        prices: pricesRes.count ?? 0,
      })
    } catch (err) {
      setError(err?.message || 'Failed to load price data from Supabase.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  return (
    <section className="space-y-[36px]">
      <PageHeader
        title="All prices"
        description="Latest approved price for every crop and market in the system."
      />

      {!isSupabaseConfigured ? (
        <EnvErrorAlert />
      ) : loading ? (
        <Card>
          <p className="text-[16px] font-normal text-[#505050]">
            Loading latest prices...
          </p>
        </Card>
      ) : error ? (
        <Alert variant="error" title="Could not load prices from Supabase">
          <p className="text-[#505050]">{error}</p>
          <div className="mt-[14px]">
            <button type="button" onClick={loadData} className="btn-secondary">
              Retry
            </button>
          </div>
        </Alert>
      ) : (
        <div className="space-y-[24px]">
          <Card>
            <p className="text-[16px] font-normal text-[#505050] tabular-nums">
              <span className="text-[#0E0E0E]">{counts.crops}</span> crops
              <span className="mx-[14px] text-[#E5E7EB]">|</span>
              <span className="text-[#0E0E0E]">{counts.markets}</span> markets
              <span className="mx-[14px] text-[#E5E7EB]">|</span>
              <span className="text-[#0E0E0E]">{counts.prices}</span> total
              price rows
            </p>
          </Card>

          {rows.length === 0 ? (
            <Card>
              <p className="text-[16px] font-normal text-[#505050]">
                No approved prices found yet.
              </p>
            </Card>
          ) : (
            <>
              {/* Stacked cards under 768px */}
              <div className="space-y-[14px] md:hidden">
                {rows.map((row) => (
                  <Card key={row.id} as="article" className="space-y-[14px]">
                    <div className="flex items-start justify-between gap-[14px]">
                      <div>
                        <h2 className="text-[16px] font-medium text-[#0E0E0E]">
                          {row.crop_name}
                        </h2>
                        <p className="text-[14px] text-[#505050]">
                          {row.market_name}
                        </p>
                      </div>
                      <SourceChip source={row.source} />
                    </div>
                    <div className="flex items-baseline justify-between gap-[14px] border-t border-[#E5E7EB] pt-[14px]">
                      <span className="text-[18px] text-[#0E0E0E] tabular-nums">
                        {formatPrice(row.price_rwf)} RWF/{row.unit || 'kg'}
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
                      <th className="px-[16px] py-[14px] font-medium">Crop</th>
                      <th className="px-[16px] py-[14px] font-medium">
                        Market
                      </th>
                      <th className="px-[16px] py-[14px] text-right font-medium">
                        Price (RWF/kg)
                      </th>
                      <th className="px-[16px] py-[14px] font-medium">Date</th>
                      <th className="px-[16px] py-[14px] font-medium">
                        Source
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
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
                          {formatPrice(row.price_rwf)} RWF/{row.unit || 'kg'}
                        </td>
                        <td className="px-[16px] py-[14px] text-[#505050] tabular-nums whitespace-nowrap">
                          {formatDate(row.price_date)}
                        </td>
                        <td className="px-[16px] py-[14px]">
                          <SourceChip source={row.source} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            </>
          )}
        </div>
      )}
    </section>
  )
}
