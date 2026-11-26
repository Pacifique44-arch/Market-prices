-- NOTE: These are made-up sample values for demonstration, not real market prices.
-- Run this seed script in the Supabase SQL Editor after 001_schema.sql.

-- 1. Seed crops (10 crops, all measured in kg)
insert into public.crops (name, unit)
values
  ('Maize', 'kg'),
  ('Dry beans', 'kg'),
  ('Irish potatoes', 'kg'),
  ('Sweet potatoes', 'kg'),
  ('Cassava', 'kg'),
  ('Rice', 'kg'),
  ('Tomatoes', 'kg'),
  ('Onions', 'kg'),
  ('Cabbage', 'kg'),
  ('Cooking bananas', 'kg')
on conflict (name) do nothing;

-- 2. Seed markets (6 Rwandan markets across all provinces)
insert into public.markets (name, district, province)
values
  ('Kimironko', 'Gasabo', 'Kigali City'),
  ('Nyabugogo', 'Nyarugenge', 'Kigali City'),
  ('Musanze', 'Musanze', 'Northern'),
  ('Huye', 'Huye', 'Southern'),
  ('Rubavu', 'Rubavu', 'Western'),
  ('Rwamagana', 'Rwamagana', 'Eastern')
on conflict (name) do nothing;

-- 3. Seed 12 weeks of deterministic sample prices (10 crops x 6 markets x 12 weeks = 720 rows)
-- Remove previous sample rows so re-running this script produces the exact same dataset without duplicates.
delete from public.prices
where source = 'sample';

with
  crop_params (name, base_price, weekly_trend) as (
    values
      ('Maize', 450.0, 0.007),
      ('Dry beans', 800.0, 0.009),
      ('Irish potatoes', 350.0, -0.007),
      ('Sweet potatoes', 300.0, 0.000),
      ('Cassava', 250.0, 0.000),
      ('Rice', 1100.0, 0.005),
      ('Tomatoes', 600.0, -0.010),
      ('Onions', 700.0, 0.008),
      ('Cabbage', 250.0, -0.006),
      ('Cooking bananas', 300.0, 0.002)
  ),
  market_params (name, multiplier) as (
    values
      ('Kimironko', 1.05),
      ('Nyabugogo', 1.00),
      ('Musanze', 0.88),
      ('Huye', 0.97),
      ('Rubavu', 0.95),
      ('Rwamagana', 0.99)
  ),
  weeks as (
    -- date_trunc('week', current_date) returns the most recent Monday on or before today (ISO week).
    select
      gs as week_idx,
      (date_trunc('week', current_date)::date - ((11 - gs) * 7)) as price_date
    from generate_series(0, 11) as gs
  )
insert into public.prices (crop_id, market_id, price_rwf, price_date, source, status, submitted_by)
select
  c.id as crop_id,
  m.id as market_id,
  round(
    (
      cp.base_price
      * mp.multiplier
      * (1.0 + cp.weekly_trend * (w.week_idx - 5.5))
      * (1.0 + 0.05 * sin((w.week_idx + 1) * 1.15 + c.id * 0.73 + m.id * 1.37))
    )::numeric / 5.0
  ) * 5 as price_rwf,
  w.price_date,
  'sample' as source,
  'approved' as status,
  null as submitted_by
from public.crops c
join crop_params cp on cp.name = c.name
cross join public.markets m
join market_params mp on mp.name = m.name
cross join weeks w
order by w.price_date asc, c.id asc, m.id asc;

