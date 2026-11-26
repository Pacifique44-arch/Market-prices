-- AgriPrice Rwanda - Stage 2 Market Ranking View
-- Run this migration in the Supabase SQL Editor after 001_schema.sql and 002_seed.sql.

create or replace view public.market_ranking
with (security_invoker = true)
as
select
  lp.crop_id,
  lp.crop_name,
  lp.market_id,
  lp.market_name,
  lp.district,
  lp.province,
  lp.price_rwf as latest_price,
  lp.price_date as latest_date,
  lp.source,
  p4w.price_rwf as price_4w_ago,
  case
    when p4w.price_rwf is not null and p4w.price_rwf > 0
      then round(((lp.price_rwf - p4w.price_rwf) / p4w.price_rwf * 100)::numeric, 1)
    else null
  end as change_pct
from public.latest_prices lp
left join lateral (
  select p.price_rwf
  from public.prices p
  where p.crop_id = lp.crop_id
    and p.market_id = lp.market_id
    and p.status = 'approved'
    and p.price_date = (lp.price_date - 28)
  order by p.created_at desc, p.id desc
  limit 1
) p4w on true;

grant select on public.market_ranking to anon, authenticated;

