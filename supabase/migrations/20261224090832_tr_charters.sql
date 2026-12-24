-- tr_charters: a whole bus hired for a wedding, a funeral, a school trip or an NGO.
-- Quote, confirmed, done: who hired it, where and when, which bus, the price, deposit and balance.
--
-- * Owner and managers only, for everything: prices and deposits are the office's business. Staff see that a bus is
--   away (tr_charter_days: bus and times of confirmed hires, no names, no money), so nobody plans a trip with it.
-- * Confirming needs a bus, and one bus cannot have two confirmed hires that overlap (the bus row is locked while
--   checking). A trip on the board at the same time is not refused here: the office may move that trip.
-- * Payments are kept apart from the sellers' cash count, because only owner and managers take them. A payment is
--   never edited: one recorded by mistake is taken back by a second line below zero, with a reason.
-- * A hire with money on it cannot be cancelled until the money was given back (taken back in the book).

create table public.tr_charters (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  number int not null check (number > 0),
  customer_name text not null check (char_length(btrim(customer_name)) between 2 and 120),
  customer_phone text not null check (char_length(customer_phone) <= 20),
  pickup text not null check (char_length(btrim(pickup)) between 2 and 120),
  destination text not null check (char_length(btrim(destination)) between 2 and 120),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  vehicle_id uuid,
  driver_id uuid,
  price numeric(12,2) not null check (price > 0),
  paid_total numeric(12,2) not null default 0 check (paid_total >= 0),
  balance numeric(12,2) generated always as (price - paid_total) stored,
  note text check (char_length(note) <= 300),
  status text not null default 'quote' check (status in ('quote', 'confirmed', 'done', 'cancelled')),
  cancel_reason text check (char_length(cancel_reason) <= 200),
  client_ref uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  done_at timestamptz,
  cancelled_at timestamptz,
  check (ends_at > starts_at and ends_at <= starts_at + interval '31 days'),
  check (status not in ('confirmed', 'done') or vehicle_id is not null),
  unique (tenant_id, number),
  unique (tenant_id, client_ref),
  unique (tenant_id, id),
  foreign key (tenant_id, vehicle_id) references public.tr_vehicles(tenant_id, id),
  foreign key (tenant_id, driver_id) references public.tr_drivers(tenant_id, id)
);
create index tr_charters_start_idx on public.tr_charters (tenant_id, starts_at);
create index tr_charters_vehicle_idx on public.tr_charters (tenant_id, vehicle_id, starts_at);
create index tr_charters_driver_idx on public.tr_charters (tenant_id, driver_id);

create table public.tr_charter_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  charter_id uuid not null,
  amount numeric(12,2) not null,
  method public.pay_method not null default 'cash',
  reverses_id uuid unique references public.tr_charter_payments(id),
  reason text check (char_length(btrim(reason)) between 3 and 200),
  client_ref uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (case when reverses_id is null then amount > 0 and reason is null else amount < 0 and reason is not null end),
  unique (tenant_id, client_ref),
  foreign key (tenant_id, charter_id) references public.tr_charters(tenant_id, id) on delete cascade
);
create index tr_charter_payments_charter_idx on public.tr_charter_payments (tenant_id, charter_id, created_at);

alter table public.tr_charters enable row level security;
alter table public.tr_charter_payments enable row level security;
revoke all on public.tr_charters, public.tr_charter_payments from anon;
revoke insert, update, delete, truncate on public.tr_charters, public.tr_charter_payments from authenticated;
create policy tr_charters_sel on public.tr_charters for select to authenticated
  using (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) in ('owner', 'manager'));
create policy tr_charter_payments_sel on public.tr_charter_payments for select to authenticated
  using (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) in ('owner', 'manager'));

create function private.tr_charter_lock(p_charter uuid) returns public.tr_charters
language plpgsql set search_path = public, private as $f$
declare v tr_charters%rowtype;
begin
  perform private.tr_require_manager();
  select * into v from tr_charters where id = p_charter and tenant_id = private.tr_require_tenant() for update;
  if not found then raise exception 'charter_not_found'; end if;
  return v;
end $f$;

-- Raises when the bus has another confirmed hire in that time. Locks the bus, so two confirmations queue up.
create function private.tr_charter_bus_free(p_tenant uuid, p_vehicle uuid, p_from timestamptz, p_to timestamptz, p_except uuid) returns void
language plpgsql set search_path = public, private as $f$
begin
  perform 1 from tr_vehicles where id = p_vehicle and tenant_id = p_tenant for update;
  if not found then raise exception 'vehicle_not_found'; end if;
  if exists (select 1 from tr_charters where tenant_id = p_tenant and vehicle_id = p_vehicle and status = 'confirmed' and id is distinct from p_except
             and starts_at < p_to and ends_at > p_from) then
    raise exception 'bus_hired';
  end if;
end $f$;

-- Writes down a new hire (p_charter null) or changes one that is a quote or confirmed. Returns its id.
create function private.tr_save_charter(p_charter uuid, p_name text, p_phone text, p_pickup text, p_destination text, p_starts timestamptz, p_ends timestamptz,
  p_price numeric, p_vehicle uuid, p_driver uuid, p_note text, p_client_ref uuid)
returns uuid language plpgsql security definer set search_path = public, private as $f$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_old tr_charters%rowtype;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[\s-]', '', 'g');
  v_id uuid;
  v_no int;
begin
  perform private.tr_require_manager();
  if p_charter is null and p_client_ref is not null then
    select id into v_id from tr_charters where tenant_id = v_tenant and client_ref = p_client_ref;
    if found then return v_id; end if;
  end if;
  if coalesce(char_length(btrim(p_name)), 0) not between 2 and 120 then raise exception 'name_required'; end if;
  if not private.tr_phone_ok(v_phone) then raise exception 'bad_phone'; end if;
  if coalesce(char_length(btrim(p_pickup)), 0) not between 2 and 120 or coalesce(char_length(btrim(p_destination)), 0) not between 2 and 120 then raise exception 'place_required'; end if;
  if p_price is null or p_price <= 0 or p_price > 100000000 then raise exception 'bad_amount'; end if;
  if p_starts is null or p_ends is null or p_ends <= p_starts or p_ends > p_starts + interval '31 days' or p_starts > now() + interval '2 years' then raise exception 'bad_time'; end if;
  if char_length(p_note) > 300 then raise exception 'bad_note'; end if;
  if p_driver is not null and not exists (select 1 from tr_drivers where id = p_driver and tenant_id = v_tenant) then raise exception 'driver_not_found'; end if;
  if p_vehicle is not null and not exists (select 1 from tr_vehicles where id = p_vehicle and tenant_id = v_tenant) then raise exception 'vehicle_not_found'; end if;

  if p_charter is null then
    if p_starts < now() - interval '1 day' then raise exception 'bad_time'; end if;
    perform pg_advisory_xact_lock(hashtext('tr_charters:' || v_tenant::text));
    select coalesce(max(number), 0) + 1 into v_no from tr_charters where tenant_id = v_tenant;
    insert into tr_charters (tenant_id, number, customer_name, customer_phone, pickup, destination, starts_at, ends_at, vehicle_id, driver_id, price, note, client_ref)
    values (v_tenant, v_no, btrim(p_name), v_phone, btrim(p_pickup), btrim(p_destination), p_starts, p_ends, p_vehicle, p_driver, round(p_price, 2), nullif(btrim(p_note), ''), p_client_ref)
    returning id into v_id;
    return v_id;
  end if;

  v_old := private.tr_charter_lock(p_charter);
  if v_old.status not in ('quote', 'confirmed') then raise exception 'charter_closed'; end if;
  if round(p_price, 2) < v_old.paid_total then raise exception 'price_below_paid'; end if;
  if v_old.status = 'confirmed' then
    if p_vehicle is null then raise exception 'bus_required'; end if;
    perform private.tr_charter_bus_free(v_tenant, p_vehicle, p_starts, p_ends, p_charter);
  end if;
  update tr_charters set customer_name = btrim(p_name), customer_phone = v_phone, pickup = btrim(p_pickup), destination = btrim(p_destination),
    starts_at = p_starts, ends_at = p_ends, vehicle_id = p_vehicle, driver_id = p_driver, price = round(p_price, 2), note = nullif(btrim(p_note), '')
  where id = p_charter;
  return p_charter;
end $f$;

create function private.tr_set_charter_status(p_charter uuid, p_status text, p_reason text)
returns void language plpgsql security definer set search_path = public, private as $f$
declare v tr_charters%rowtype := private.tr_charter_lock(p_charter);
begin
  if v.status = p_status then return; end if;
  if not ((v.status = 'quote' and p_status in ('confirmed', 'cancelled')) or (v.status = 'confirmed' and p_status in ('done', 'cancelled'))) then raise exception 'bad_status'; end if;
  if p_status = 'confirmed' then
    if v.vehicle_id is null then raise exception 'bus_required'; end if;
    perform private.tr_charter_bus_free(v.tenant_id, v.vehicle_id, v.starts_at, v.ends_at, v.id);
  elsif p_status = 'cancelled' then
    if v.paid_total > 0 then raise exception 'charter_has_money'; end if;
    if coalesce(char_length(btrim(p_reason)), 0) not between 2 and 200 then raise exception 'reason_required'; end if;
  end if;
  update tr_charters set status = p_status,
    confirmed_at = case when p_status = 'confirmed' then now() else confirmed_at end,
    done_at = case when p_status = 'done' then now() else done_at end,
    cancelled_at = case when p_status = 'cancelled' then now() else cancelled_at end,
    cancel_reason = case when p_status = 'cancelled' then btrim(p_reason) else cancel_reason end
  where id = p_charter;
end $f$;

-- Money for a hire: a deposit on a quote, the rest before or after the trip.
create function private.tr_pay_charter(p_charter uuid, p_amount numeric, p_method public.pay_method, p_client_ref uuid)
returns uuid language plpgsql security definer set search_path = public, private as $f$
declare
  v tr_charters%rowtype := private.tr_charter_lock(p_charter);
  v_id uuid;
begin
  if p_client_ref is not null then
    select id into v_id from tr_charter_payments where tenant_id = v.tenant_id and client_ref = p_client_ref;
    if found then return v_id; end if;
  end if;
  if v.status = 'cancelled' then raise exception 'charter_closed'; end if;
  if p_amount is null or round(p_amount, 2) <= 0 then raise exception 'bad_amount'; end if;
  if round(p_amount, 2) > v.balance then raise exception 'overpayment'; end if;
  insert into tr_charter_payments (tenant_id, charter_id, amount, method, client_ref)
  values (v.tenant_id, v.id, round(p_amount, 2), coalesce(p_method, 'cash'), p_client_ref) returning id into v_id;
  update tr_charters set paid_total = paid_total + round(p_amount, 2) where id = v.id;
  return v_id;
end $f$;

create function private.tr_reverse_charter_payment(p_payment uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = public, private as $f$
declare
  p tr_charter_payments%rowtype;
  v tr_charters%rowtype;
  v_id uuid;
begin
  perform private.tr_require_manager();
  if coalesce(char_length(btrim(p_reason)), 0) not between 3 and 200 then raise exception 'reason_required'; end if;
  select * into p from tr_charter_payments where id = p_payment and tenant_id = private.tr_require_tenant();
  if not found or p.reverses_id is not null then raise exception 'payment_not_found'; end if;
  v := private.tr_charter_lock(p.charter_id);
  if exists (select 1 from tr_charter_payments where reverses_id = p.id) then raise exception 'already_reversed'; end if;
  insert into tr_charter_payments (tenant_id, charter_id, amount, method, reverses_id, reason)
  values (p.tenant_id, p.charter_id, -p.amount, p.method, p.id, btrim(p_reason)) returning id into v_id;
  update tr_charters set paid_total = paid_total - p.amount where id = v.id;
  return v_id;
end $f$;

-- Buses away on a confirmed hire between two moments, for everyone who plans or looks at the board.
create function private.tr_charter_days(p_from timestamptz, p_to timestamptz)
returns table (vehicle_id uuid, driver_id uuid, starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = public, private as $f$
  select c.vehicle_id, c.driver_id, c.starts_at, c.ends_at from tr_charters c
   where c.tenant_id = private.current_tenant() and c.status = 'confirmed' and c.starts_at < p_to and c.ends_at > p_from and p_to <= p_from + interval '62 days'
   order by c.starts_at
$f$;

create function public.tr_save_charter(p_name text, p_phone text, p_pickup text, p_destination text, p_starts timestamptz, p_ends timestamptz, p_price numeric,
  p_charter uuid default null, p_vehicle uuid default null, p_driver uuid default null, p_note text default null, p_client_ref uuid default null)
returns uuid language sql security invoker set search_path = public, private as
$f$ select private.tr_save_charter(p_charter, p_name, p_phone, p_pickup, p_destination, p_starts, p_ends, p_price, p_vehicle, p_driver, p_note, p_client_ref) $f$;
create function public.tr_set_charter_status(p_charter uuid, p_status text, p_reason text default null)
returns void language sql security invoker set search_path = public, private as $f$ select private.tr_set_charter_status(p_charter, p_status, p_reason) $f$;
create function public.tr_pay_charter(p_charter uuid, p_amount numeric, p_method public.pay_method default 'cash', p_client_ref uuid default null)
returns uuid language sql security invoker set search_path = public, private as $f$ select private.tr_pay_charter(p_charter, p_amount, p_method, p_client_ref) $f$;
create function public.tr_reverse_charter_payment(p_payment uuid, p_reason text)
returns uuid language sql security invoker set search_path = public, private as $f$ select private.tr_reverse_charter_payment(p_payment, p_reason) $f$;
create function public.tr_charter_days(p_from timestamptz, p_to timestamptz)
returns table (vehicle_id uuid, driver_id uuid, starts_at timestamptz, ends_at timestamptz)
language sql stable security invoker set search_path = public, private as $f$ select * from private.tr_charter_days(p_from, p_to) $f$;

revoke all on function private.tr_charter_lock(uuid) from public, anon, authenticated;
revoke all on function private.tr_charter_bus_free(uuid, uuid, timestamptz, timestamptz, uuid) from public, anon, authenticated;
do $g$
declare f text;
begin
  foreach f in array array[
    'tr_set_charter_status(uuid,text,text)', 'tr_pay_charter(uuid,numeric,public.pay_method,uuid)', 'tr_reverse_charter_payment(uuid,text)', 'tr_charter_days(timestamptz,timestamptz)'
  ] loop
    execute format('revoke all on function private.%s from public, anon', f);
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function private.%s to authenticated', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $g$;
revoke all on function private.tr_save_charter(uuid,text,text,text,text,timestamptz,timestamptz,numeric,uuid,uuid,text,uuid) from public, anon;
revoke all on function public.tr_save_charter(text,text,text,text,timestamptz,timestamptz,numeric,uuid,uuid,uuid,text,uuid) from public, anon;
grant execute on function private.tr_save_charter(uuid,text,text,text,text,timestamptz,timestamptz,numeric,uuid,uuid,text,uuid) to authenticated;
grant execute on function public.tr_save_charter(text,text,text,text,timestamptz,timestamptz,numeric,uuid,uuid,uuid,text,uuid) to authenticated;

-- A company that is unpaid or on hold cannot write here either (core_bill_03), nor write around it (hold policies).
do $g$ begin
  if to_regprocedure('private.apply_write_locks()') is not null then perform private.apply_write_locks(); end if;
  if to_regprocedure('private.apply_hold_policies()') is not null then perform private.apply_hold_policies(); end if;
end $g$;
