import { formatDate, formatShortDate } from './format.js'
import { isSupabaseConfigured, supabase } from './supabase.js'

function requireSupabase() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase environment variables are not configured.')
  }
  return supabase
}

/**
 * Fetches all crops sorted alphabetically by name.
 */
export async function getCrops() {
  const client = requireSupabase()
  const { data, error } = await client
    .from('crops')
    .select('id, name, unit')
    .order('name', { ascending: true })

  if (error) throw error
  return data ?? []
}

/**
 * Fetches ranked markets from the market_ranking view for a specific crop (or all crops).
 * Defaults to highest latest_price first, breaking ties by market_name ascending.
 */
export async function getMarketRanking(cropId) {
  const client = requireSupabase()
  let query = client
    .from('market_ranking')
    .select(
      'crop_id, crop_name, market_id, market_name, district, province, latest_price, latest_date, source, price_4w_ago, change_pct',
    )
    .order('latest_price', { ascending: false })
    .order('market_name', { ascending: true })

  if (cropId !== undefined && cropId !== null) {
    query = query.eq('crop_id', cropId)
  }

  const { data, error } = await query
  if (error) throw error

  return (data ?? []).map((row) => ({
    ...row,
    latest_price: Number(row.latest_price),
    price_4w_ago: row.price_4w_ago === null ? null : Number(row.price_4w_ago),
    change_pct: row.change_pct === null ? null : Number(row.change_pct),
  }))
}

/**
 * Subtracts `days` from an ISO date ("YYYY-MM-DD") using UTC calendar arithmetic.
 */
function subtractDaysIso(isoDate, days) {
  const [y, m, d] = String(isoDate).split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  dt.setUTCDate(dt.getUTCDate() - days)
  return dt.toISOString().slice(0, 10)
}

/**
 * Fetches approved prices over the 12-week window for a crop and list of market IDs
 * in a single Supabase query.
 */
export async function getTwelveWeekPrices(cropId, marketIds, referenceDate) {
  const client = requireSupabase()
  if (!cropId || !Array.isArray(marketIds) || marketIds.length === 0) {
    return []
  }

  const endDate =
    referenceDate || new Date().toISOString().slice(0, 10)
  // 12 weekly points span 11*7 = 77 days; 83 days covers a full 12-week (84-day) window.
  const startDate = subtractDaysIso(endDate, 83)

  const { data, error } = await client
    .from('prices')
    .select('id, market_id, price_rwf, price_date')
    .eq('crop_id', cropId)
    .eq('status', 'approved')
    .in('market_id', marketIds)
    .gte('price_date', startDate)
    .lte('price_date', endDate)
    .order('price_date', { ascending: false })

  if (error) throw error

  return (data ?? []).map((row) => ({
    ...row,
    price_rwf: Number(row.price_rwf),
  }))
}

/**
 * Computes 12-week average, highest, and lowest prices per market from history rows.
 */
export function computeTwelveWeekStats(rows, marketIds) {
  const grouped = new Map()
  for (const marketId of marketIds) {
    grouped.set(marketId, [])
  }

  for (const row of rows) {
    const list = grouped.get(row.market_id)
    if (list && Number.isFinite(row.price_rwf)) {
      list.push(row.price_rwf)
    }
  }

  const statsByMarket = {}
  for (const [marketId, values] of grouped.entries()) {
    if (values.length === 0) {
      statsByMarket[marketId] = {
        average: null,
        highest: null,
        lowest: null,
        count: 0,
      }
      continue
    }

    let sum = 0
    let highest = -Infinity
    let lowest = Infinity
    for (const v of values) {
      sum += v
      if (v > highest) highest = v
      if (v < lowest) lowest = v
    }

    statsByMarket[marketId] = {
      average: sum / values.length,
      highest,
      lowest,
      count: values.length,
    }
  }

  return statsByMarket
}

/**
 * Transforms approved price history rows into Recharts-ready objects:
 * one object per date (ascending), with a `m_<marketId>` numeric key per market.
 */
export function buildTrendChartData(rows, marketIds) {
  const allowed = new Set(marketIds)
  const byDate = new Map()

  // getTwelveWeekPrices returns rows ordered by price_date desc; keep first seen per (date, market).
  for (const row of rows) {
    if (!allowed.has(row.market_id) || !row.price_date) continue
    let entry = byDate.get(row.price_date)
    if (!entry) {
      entry = {
        date: row.price_date,
        label: formatShortDate(row.price_date),
        fullDate: formatDate(row.price_date),
      }
      byDate.set(row.price_date, entry)
    }
    const key = `m_${row.market_id}`
    if (entry[key] === undefined && Number.isFinite(row.price_rwf)) {
      entry[key] = row.price_rwf
    }
  }

  return Array.from(byDate.values()).sort((a, b) =>
    a.date.localeCompare(b.date),
  )
}

/**
 * Computes per-market 12-week trend summary metrics (first, latest, total change, high, low).
 */
export function computeTrendSummary(rows, marketIds) {
  const grouped = new Map()
  for (const id of marketIds) {
    grouped.set(id, [])
  }

  for (const row of rows) {
    const list = grouped.get(row.market_id)
    if (list && row.price_date && Number.isFinite(row.price_rwf)) {
      list.push(row)
    }
  }

  const summaryByMarket = {}
  for (const [marketId, list] of grouped.entries()) {
    if (list.length === 0) {
      summaryByMarket[marketId] = {
        firstPrice: null,
        firstDate: null,
        latestPrice: null,
        latestDate: null,
        changeRwf: null,
        changePct: null,
        highest: null,
        lowest: null,
      }
      continue
    }

    const asc = [...list].sort((a, b) =>
      a.price_date.localeCompare(b.price_date),
    )
    const first = asc[0]
    const latest = asc[asc.length - 1]

    let highest = -Infinity
    let lowest = Infinity
    for (const item of asc) {
      if (item.price_rwf > highest) highest = item.price_rwf
      if (item.price_rwf < lowest) lowest = item.price_rwf
    }

    const changeRwf = latest.price_rwf - first.price_rwf
    const changePct =
      first.price_rwf > 0 ? (changeRwf / first.price_rwf) * 100 : null

    summaryByMarket[marketId] = {
      firstPrice: first.price_rwf,
      firstDate: first.price_date,
      latestPrice: latest.price_rwf,
      latestDate: latest.price_date,
      changeRwf,
      changePct,
      highest,
      lowest,
    }
  }

  return summaryByMarket
}

/**
 * Fetches all markets sorted alphabetically by name.
 */
export async function getMarkets() {
  const client = requireSupabase()
  const { data, error } = await client
    .from('markets')
    .select('id, name, district, province')
    .order('name', { ascending: true })

  if (error) throw error
  return data ?? []
}

/**
 * Fetches the latest approved price for a specific crop and market from latest_prices.
 */
export async function getLatestApprovedPrice(cropId, marketId) {
  const client = requireSupabase()
  if (!cropId || !marketId) return null

  const { data, error } = await client
    .from('latest_prices')
    .select('id, crop_id, market_id, price_rwf, price_date, source')
    .eq('crop_id', Number(cropId))
    .eq('market_id', Number(marketId))
    .maybeSingle()

  if (error) throw error
  if (!data) return null

  return {
    ...data,
    price_rwf: Number(data.price_rwf),
  }
}

/**
 * Fetches all rows from latest_prices into a Map keyed by `${crop_id}_${market_id}`.
 */
export async function getAllLatestPricesMap() {
  const client = requireSupabase()
  const { data, error } = await client
    .from('latest_prices')
    .select('crop_id, market_id, price_rwf, price_date, source')

  if (error) throw error

  const map = new Map()
  for (const row of data ?? []) {
    map.set(`${row.crop_id}_${row.market_id}`, {
      ...row,
      price_rwf: Number(row.price_rwf),
    })
  }
  return map
}

/**
 * Inserts a single price submission. The database trigger sets source and status by role.
 */
export async function submitPrice({
  cropId,
  marketId,
  priceRwf,
  priceDate,
  userId,
}) {
  const client = requireSupabase()
  const { error } = await client.from('prices').insert({
    crop_id: Number(cropId),
    market_id: Number(marketId),
    price_rwf: Number(priceRwf),
    price_date: priceDate,
    submitted_by: userId,
  })

  if (error) throw error
}

/**
 * Fetches all price rows submitted by a specific user, newest first.
 */
export async function getUserSubmissions(userId) {
  const client = requireSupabase()
  if (!userId) return []

  const { data, error } = await client
    .from('prices')
    .select(
      'id, crop_id, market_id, price_rwf, price_date, source, status, created_at, crops(name, unit), markets(name)',
    )
    .eq('submitted_by', userId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })

  if (error) throw error

  return (data ?? []).map((row) => ({
    id: row.id,
    crop_id: row.crop_id,
    crop_name: row.crops?.name || 'Crop',
    unit: row.crops?.unit || 'kg',
    market_id: row.market_id,
    market_name: row.markets?.name || 'Market',
    price_rwf: Number(row.price_rwf),
    price_date: row.price_date,
    source: row.source,
    status: row.status,
    created_at: row.created_at,
  }))
}

/**
 * Fetches all pending price rows along with submitter profile info (full_name, role).
 */
export async function getPendingPrices() {
  const client = requireSupabase()
  const { data, error } = await client
    .from('prices')
    .select(
      'id, crop_id, market_id, price_rwf, price_date, source, status, submitted_by, created_at, crops(name, unit), markets(name)',
    )
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })

  if (error) throw error

  const rows = data ?? []
  const submitterIds = [
    ...new Set(rows.map((r) => r.submitted_by).filter(Boolean)),
  ]

  const profileMap = new Map()
  if (submitterIds.length > 0) {
    const { data: profiles } = await client
      .from('profiles')
      .select('id, full_name, role')
      .in('id', submitterIds)

    for (const p of profiles ?? []) {
      profileMap.set(p.id, p)
    }
  }

  return rows.map((row) => {
    const submitter = row.submitted_by
      ? profileMap.get(row.submitted_by) || null
      : null
    return {
      id: row.id,
      crop_id: row.crop_id,
      crop_name: row.crops?.name || 'Crop',
      unit: row.crops?.unit || 'kg',
      market_id: row.market_id,
      market_name: row.markets?.name || 'Market',
      price_rwf: Number(row.price_rwf),
      price_date: row.price_date,
      source: row.source,
      status: row.status,
      submitted_by: row.submitted_by,
      submitter_name: submitter?.full_name || 'Farmer',
      submitter_role: submitter?.role || 'farmer',
      created_at: row.created_at,
    }
  })
}

/**
 * Updates status ('approved' or 'rejected') for one or more price IDs (admin only).
 */
export async function updatePriceStatuses(ids, status) {
  const client = requireSupabase()
  if (!Array.isArray(ids) || ids.length === 0) return

  const { error } = await client
    .from('prices')
    .update({ status })
    .in('id', ids)

  if (error) throw error
}

/**
 * Inserts a batch of CSV-imported price rows with source 'imported' (admin only).
 */
export async function importPricesBatch(rows, userId) {
  const client = requireSupabase()
  const payload = rows.map((r) => ({
    crop_id: Number(r.crop_id),
    market_id: Number(r.market_id),
    price_rwf: Number(r.price_rwf),
    price_date: r.price_date,
    source: 'imported',
    status: 'approved',
    submitted_by: userId,
  }))

  const { error } = await client.from('prices').insert(payload)
  if (error) throw error
}



