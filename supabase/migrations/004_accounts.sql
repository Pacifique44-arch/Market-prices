-- AgriPrice Rwanda - Stage 5 Accounts, Price Submission Rules, and Admin Review
-- Run this migration in the Supabase SQL Editor after 001_schema.sql, 002_seed.sql, and 003_ranking.sql.

-- 1. Helper function: return the caller's role from public.profiles (or null)

create or replace function public.current_role_name()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role
  from public.profiles
  where id = auth.uid();
$$;

grant execute on function public.current_role_name() to anon, authenticated;

-- 2. BEFORE INSERT trigger on public.prices to enforce role-based source, status, and validation

create or replace function public.enforce_price_insert_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_role text;
  v_recent_count integer;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'You must be signed in to submit a price.';
  end if;

  v_role := public.current_role_name();
  if v_role is null then
    raise exception 'User profile not found. Please sign out and sign in again.';
  end if;

  -- Enforce role-specific source, status, and rate limits
  if v_role = 'farmer' then
    select count(*)
      into v_recent_count
      from public.prices
     where submitted_by = v_uid
       and created_at >= (now() - interval '24 hours');

    if v_recent_count >= 20 then
      raise exception 'You have already submitted 20 prices in the last 24 hours. Please try again later.';
    end if;

    new.source := 'farmer';
    new.status := 'pending';
    new.submitted_by := v_uid;

  elsif v_role = 'agent' then
    new.source := 'agent';
    new.status := 'approved';
    new.submitted_by := v_uid;

  elsif v_role = 'admin' then
    if new.source = 'imported' then
      new.source := 'imported';
      new.status := 'approved';
    else
      new.source := 'agent';
      new.status := 'approved';
    end if;
    new.submitted_by := v_uid;

  else
    raise exception 'Your account role (%) cannot submit prices.', v_role;
  end if;

  -- Validate price range (10 to 100,000 RWF/kg for all submissions and imports)
  if new.price_rwf is null or new.price_rwf < 10 or new.price_rwf > 100000 then
    raise exception 'Price must be between 10 and 100,000 RWF per kg.';
  end if;

  -- Validate price date (no future dates for anyone; max 31 days old except admin CSV imports)
  if new.price_date is null then
    raise exception 'Please provide a valid price date.';
  end if;

  if new.price_date > current_date then
    raise exception 'Price date cannot be in the future.';
  end if;

  if not (v_role = 'admin' and new.source = 'imported') then
    if new.price_date < (current_date - 31) then
      raise exception 'Price date cannot be older than 31 days.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_price_insert_rules on public.prices;

create trigger trg_enforce_price_insert_rules
  before insert on public.prices
  for each row
  execute function public.enforce_price_insert_rules();

-- 3. Protect profiles.role from self-escalation while allowing users to update full_name

create or replace function public.prevent_profile_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role then
    -- Allow role changes from the SQL Editor (auth.uid() is null) or by an admin
    if auth.uid() is not null and not public.is_admin() then
      raise exception 'You are not allowed to change your account role.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_profile_role_change on public.profiles;

create trigger trg_prevent_profile_role_change
  before update on public.profiles
  for each row
  execute function public.prevent_profile_role_change();

-- Profiles RLS policies
drop policy if exists "Admins can read all profiles" on public.profiles;
create policy "Admins can read all profiles"
  on public.profiles
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Users can update their own full_name" on public.profiles;
create policy "Users can update their own full_name"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = public.current_role_name()
  );

-- 4. Update prices RLS policies

-- Replace Stage 1 insert policy: trigger enforces source and status, policy checks submitted_by
drop policy if exists "Authenticated users can submit pending prices" on public.prices;
drop policy if exists "Authenticated users can insert prices" on public.prices;

create policy "Authenticated users can insert prices"
  on public.prices
  for insert
  to authenticated
  with check (submitted_by = auth.uid());

-- Users can read their own submitted rows regardless of status (pending, approved, rejected)
drop policy if exists "Users can read their own prices" on public.prices;
create policy "Users can read their own prices"
  on public.prices
  for select
  to authenticated
  using (submitted_by = auth.uid());

-- Ensure admin select, update, and delete policies remain active
drop policy if exists "Admins can read all prices" on public.prices;
create policy "Admins can read all prices"
  on public.prices
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Admins can update prices" on public.prices;
create policy "Admins can update prices"
  on public.prices
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete prices" on public.prices;
create policy "Admins can delete prices"
  on public.prices
  for delete
  to authenticated
  using (public.is_admin());

