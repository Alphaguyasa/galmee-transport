-- tr_trip_costs: what is paid in cash for a trip out of the fares: the driver's allowance, tolls, loading, a repair on the road.
-- Until now the count at the end of the day asked for all the cash that was sold, so a crew that had paid a toll was "short" by it.
-- A cost is paid either from the money collected on the bus (paid_from = 'onboard': the bus hands over that much less) or from the
-- drawer of the person who writes it down (paid_from = 'office': that person hands over that much less).
-- Expected cash may now be below zero: a crew that spent more than it collected is owed the difference.
-- No row is ever changed or deleted; a mistake is struck out with a reason and stays readable.

create table public.tr_trip_costs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  vehicle_id uuid not null,
  departure_id uuid,
  day date not null,
  kind text not null check (kind in ('allowance', 'toll', 'loading', 'repair', 'fuel', 'other')),
  amount numeric(12,2) not null check (amount > 0 and amount <= 1000000),
  paid_from text not null check (paid_from in ('onboard', 'office')),
  note text check (note is null or char_length(note) between 1 and 200),
  client_ref uuid,
  created_by uuid not null default auth.uid() references public.profiles(user_id),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references public.profiles(user_id),
  void_reason text check (void_reason is null or char_length(void_reason) between 2 and 200),
  unique (tenant_id, client_ref),
  check ((voided_at is null) = (void_reason is null)),
  foreign key (tenant_id, vehicle_id) references public.tr_vehicles(tenant_id, id),
  foreign key (tenant_id, departure_id) references public.tr_departures(tenant_id, id)
);
create index tr_trip_costs_day_idx on public.tr_trip_costs (tenant_id, day);
create index tr_trip_costs_vehicle_idx on public.tr_trip_costs (tenant_id, vehicle_id, day);
create index tr_trip_costs_departure_idx on public.tr_trip_costs (tenant_id, departure_id);
create index tr_trip_costs_created_by_idx on public.tr_trip_costs (created_by);
create index tr_trip_costs_voided_by_idx on public.tr_trip_costs (voided_by);

alter table public.tr_trip_costs enable row level security;
revoke all on public.tr_trip_costs from anon;
revoke insert, update, delete, truncate on public.tr_trip_costs from authenticated;
create policy tr_trip_costs_sel on public.tr_trip_costs for select to authenticated
  using (tenant_id = (select private.current_tenant()));

-- Anyone who sells may write a cost down. Staff: today or yesterday; owner and manager: up to 60 days back.
create function private.tr_add_cost(p_vehicle uuid, p_departure uuid, p_day date, p_kind text, p_amount numeric, p_paid_from text, p_note text, p_client_ref uuid)
returns uuid language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_today date := (now() at time zone 'Africa/Addis_Ababa')::date;
  v_vehicle uuid := p_vehicle;
  v_id uuid;
begin
  if p_client_ref is not null then
    select id into v_id from tr_trip_costs where tenant_id = v_tenant and client_ref = p_client_ref;
    if found then return v_id; end if;
  end if;
  if p_kind is null or p_kind not in ('allowance', 'toll', 'loading', 'repair', 'fuel', 'other') or p_paid_from is null or p_paid_from not in ('onboard', 'office') then raise exception 'bad_kind'; end if;
  if p_amount is null or round(p_amount, 2) <= 0 or p_amount > 1000000 then raise exception 'bad_amount'; end if;
  if p_day is null or p_day > v_today or p_day < v_today - (case when private.current_app_role() in ('owner', 'manager') then 60 else 1 end) then raise exception 'bad_day'; end if;
  if p_kind = 'other' and coalesce(btrim(p_note), '') = '' then raise exception 'note_required'; end if;
  if char_length(btrim(coalesce(p_note, ''))) > 200 then raise exception 'bad_note'; end if;
  if p_departure is not null then
    -- The trip says which bus it was.
    select vehicle_id into v_vehicle from tr_departures where id = p_departure and tenant_id = v_tenant and status <> 'cancelled';
    if not found then raise exception 'departure_not_found'; end if;
  elsif not exists (select 1 from tr_vehicles where id = p_vehicle and tenant_id = v_tenant) then
    raise exception 'vehicle_not_found';
  end if;
  insert into tr_trip_costs (tenant_id, vehicle_id, departure_id, day, kind, amount, paid_from, note, client_ref, created_by)
  values (v_tenant, v_vehicle, p_departure, p_day, p_kind, round(p_amount, 2), p_paid_from, nullif(btrim(coalesce(p_note, '')), ''), p_client_ref, auth.uid())
  on conflict (tenant_id, client_ref) do nothing
  returning id into v_id;
  if v_id is null then select id into v_id from tr_trip_costs where tenant_id = v_tenant and client_ref = p_client_ref; end if;
  return v_id;
end $$;

-- Striking out changes what somebody must hand over, so it is for the owner and managers only.
create function private.tr_void_cost(p_cost uuid, p_reason text)
returns void language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.tr_require_tenant();
  v tr_trip_costs%rowtype;
begin
  perform private.tr_require_manager();
  if char_length(btrim(coalesce(p_reason, ''))) < 2 then raise exception 'reason_required'; end if;
  select * into v from tr_trip_costs where id = p_cost and tenant_id = v_tenant for update;
  if not found then raise exception 'cost_not_found'; end if;
  if v.voided_at is not null then raise exception 'already_reversed'; end if;
  update tr_trip_costs set voided_at = now(), voided_by = auth.uid(), void_reason = left(btrim(p_reason), 200) where id = p_cost;
end $$;

create function public.tr_add_cost(p_day date, p_kind text, p_amount numeric, p_paid_from text, p_vehicle uuid default null, p_departure uuid default null, p_note text default null, p_client_ref uuid default null)
returns uuid language sql security invoker set search_path = public, private as $$ select private.tr_add_cost(p_vehicle, p_departure, p_day, p_kind, p_amount, p_paid_from, p_note, p_client_ref) $$;
create function public.tr_void_cost(p_cost uuid, p_reason text)
returns void language sql security invoker set search_path = public, private as $$ select private.tr_void_cost(p_cost, p_reason) $$;
revoke all on function private.tr_add_cost(uuid,uuid,date,text,numeric,text,text,uuid), private.tr_void_cost(uuid,text) from public, anon;
revoke all on function public.tr_add_cost(date,text,numeric,text,uuid,uuid,text,uuid), public.tr_void_cost(uuid,text) from public, anon;
grant execute on function private.tr_add_cost(uuid,uuid,date,text,numeric,text,text,uuid), private.tr_void_cost(uuid,text) to authenticated;
grant execute on function public.tr_add_cost(date,text,numeric,text,uuid,uuid,text,uuid), public.tr_void_cost(uuid,text) to authenticated;

-- What a seller or a bus should hand over: the cash taken, less the costs paid out of it.
create or replace function private.tr_expected_cash(p_tenant uuid, p_day date, p_kind text, p_seller uuid, p_vehicle uuid)
returns numeric language sql stable set search_path = public, private as $$
  select case p_kind
    when 'seller' then
      coalesce((select sum(fare) from tr_tickets t where t.tenant_id = p_tenant and t.sold_day = p_day and t.sold_by = p_seller
                and t.channel = 'office' and t.method = 'cash' and t.voided_at is null), 0)
      + coalesce((select sum(fee) from tr_parcels p where p.tenant_id = p_tenant and p.sold_day = p_day and p.received_by = p_seller
                and p.method = 'cash' and p.status <> 'cancelled'), 0)
      + coalesce((select sum(fare) from tr_standby s where s.tenant_id = p_tenant and s.sold_day = p_day and s.sold_by = p_seller
                and s.method = 'cash' and s.status = 'waiting'), 0)
      - coalesce((select sum(amount) from tr_trip_costs c where c.tenant_id = p_tenant and c.day = p_day and c.created_by = p_seller
                and c.paid_from = 'office' and c.voided_at is null), 0)
    else
      coalesce((select sum(t.fare) from tr_tickets t join tr_departures d on d.id = t.departure_id
                where t.tenant_id = p_tenant and t.sold_day = p_day and d.vehicle_id = p_vehicle
                and t.channel = 'onboard' and t.method = 'cash' and t.voided_at is null), 0)
      - coalesce((select sum(amount) from tr_trip_costs c where c.tenant_id = p_tenant and c.day = p_day and c.vehicle_id = p_vehicle
                and c.paid_from = 'onboard' and c.voided_at is null), 0)
  end
$$;
do $c$ declare c text; begin
  select conname into c from pg_constraint where conrelid = 'public.tr_cash_handovers'::regclass and contype = 'c' and pg_get_constraintdef(oid) ~ '^CHECK \(\(expected >= ';
  if c is not null then execute format('alter table public.tr_cash_handovers drop constraint %I', c); end if;
end $c$;

-- As before, and a person or a bus with nothing but costs has a line as well.
create or replace function private.tr_reconcile(p_day date)
returns table (kind text, seller_id uuid, vehicle_id uuid, label text, tickets bigint, parcels bigint, sold numeric, expected numeric, handed numeric, short numeric)
language plpgsql stable security definer set search_path = public, private as $$
declare v_tenant uuid := private.tr_require_tenant();
begin
  perform private.tr_require_manager();
  return query
  with sellers as (
    select t.sold_by as uid from tr_tickets t where t.tenant_id = v_tenant and t.sold_day = p_day and t.channel = 'office' and t.voided_at is null
    union select p.received_by from tr_parcels p where p.tenant_id = v_tenant and p.sold_day = p_day and p.status <> 'cancelled'
    union select s.sold_by from tr_standby s where s.tenant_id = v_tenant and s.sold_day = p_day and s.status = 'waiting'
    union select h.seller_id from tr_cash_handovers h where h.tenant_id = v_tenant and h.day = p_day and h.kind = 'seller' and h.reversed_at is null
    union select c.created_by from tr_trip_costs c where c.tenant_id = v_tenant and c.day = p_day and c.paid_from = 'office' and c.voided_at is null
  ), buses as (
    select d.vehicle_id as vid from tr_tickets t join tr_departures d on d.id = t.departure_id
      where t.tenant_id = v_tenant and t.sold_day = p_day and t.channel = 'onboard' and t.voided_at is null
    union select h.vehicle_id from tr_cash_handovers h where h.tenant_id = v_tenant and h.day = p_day and h.kind = 'vehicle' and h.reversed_at is null
    union select c.vehicle_id from tr_trip_costs c where c.tenant_id = v_tenant and c.day = p_day and c.paid_from = 'onboard' and c.voided_at is null
  ), res as (
    select 'seller'::text as kind, s.uid as seller_id, null::uuid as vehicle_id, pr.full_name as label,
      (select count(*) from tr_tickets t where t.tenant_id = v_tenant and t.sold_day = p_day and t.sold_by = s.uid and t.channel = 'office' and t.voided_at is null) as tickets,
      (select count(*) from tr_parcels p where p.tenant_id = v_tenant and p.sold_day = p_day and p.received_by = s.uid and p.status <> 'cancelled') as parcels,
      coalesce((select sum(t.fare) from tr_tickets t where t.tenant_id = v_tenant and t.sold_day = p_day and t.sold_by = s.uid and t.channel = 'office' and t.voided_at is null), 0)
        + coalesce((select sum(p.fee) from tr_parcels p where p.tenant_id = v_tenant and p.sold_day = p_day and p.received_by = s.uid and p.status <> 'cancelled'), 0)
        + coalesce((select sum(sb.fare) from tr_standby sb where sb.tenant_id = v_tenant and sb.sold_day = p_day and sb.sold_by = s.uid and sb.status = 'waiting'), 0) as sold,
      private.tr_expected_cash(v_tenant, p_day, 'seller', s.uid, null) as expected,
      coalesce((select sum(h.amount) from tr_cash_handovers h where h.tenant_id = v_tenant and h.day = p_day and h.kind = 'seller' and h.seller_id = s.uid and h.reversed_at is null), 0) as handed
    from sellers s join profiles pr on pr.user_id = s.uid and pr.tenant_id = v_tenant
    union all
    select 'vehicle', null, b.vid, coalesce(v.name, v.plate),
      (select count(*) from tr_tickets t join tr_departures d on d.id = t.departure_id where t.tenant_id = v_tenant and t.sold_day = p_day and d.vehicle_id = b.vid and t.channel = 'onboard' and t.voided_at is null),
      0::bigint,
      coalesce((select sum(t.fare) from tr_tickets t join tr_departures d on d.id = t.departure_id where t.tenant_id = v_tenant and t.sold_day = p_day and d.vehicle_id = b.vid and t.channel = 'onboard' and t.voided_at is null), 0),
      private.tr_expected_cash(v_tenant, p_day, 'vehicle', null, b.vid),
      coalesce((select sum(h.amount) from tr_cash_handovers h where h.tenant_id = v_tenant and h.day = p_day and h.kind = 'vehicle' and h.vehicle_id = b.vid and h.reversed_at is null), 0)
    from buses b join tr_vehicles v on v.id = b.vid and v.tenant_id = v_tenant
  )
  select r.kind, r.seller_id, r.vehicle_id, r.label, r.tickets, r.parcels, r.sold, r.expected, r.handed, r.expected - r.handed
  from res r order by r.kind, r.label;
end $$;

-- As before; what is still owed takes the costs into account, and extra has trip_costs.
create or replace view public.tr_owner_summary with (security_invoker = true) as
with bounds as (
  select (now() at time zone 'Africa/Addis_Ababa')::date as day
)
select t.id as tenant_id,
       b.day,
       (coalesce(tk.n, 0) + coalesce(pc.n, 0) + coalesce(sb.n, 0))::integer as tx_count,
       (coalesce(tk.total, 0) + coalesce(pc.total, 0) + coalesce(sb.total, 0))::numeric(14,2) as sales_total,
       (coalesce(tk.cash, 0) + coalesce(pc.cash, 0) + coalesce(sb.cash, 0))::numeric(14,2) as cash_total,
       0::numeric(14,2) as credit_total,
       greatest(coalesce(tk.cash, 0) + coalesce(pc.cash, 0) + coalesce(sb.cash, 0) - coalesce(h.handed, 0) - coalesce(co.total, 0), 0)::numeric(14,2) as owed_total,
       coalesce(wt.n, 0)::integer as attention_count,
       jsonb_build_object(
         'telebirr_total', (coalesce(tk.telebirr, 0) + coalesce(pc.telebirr, 0) + coalesce(sb.telebirr, 0))::numeric(14,2),
         'other_total', (coalesce(tk.other, 0) + coalesce(pc.other, 0) + coalesce(sb.other, 0))::numeric(14,2),
         'ticket_total', coalesce(tk.total, 0)::numeric(14,2),
         'parcel_total', coalesce(pc.total, 0)::numeric(14,2),
         'tickets', coalesce(tk.n, 0),
         'parcels', coalesce(pc.n, 0),
         'handed_in', coalesce(h.handed, 0)::numeric(14,2),
         'departures_today', coalesce(dp.n, 0),
         'standby_waiting', coalesce(sb.n, 0),
         'trip_costs', coalesce(co.total, 0)::numeric(14,2),
         'fuel_fills', coalesce(fu.n, 0),
         'fuel_litres', coalesce(fu.litres, 0)::numeric(12,2),
         'fuel_total', coalesce(fu.cost, 0)::numeric(14,2),
         'fuel_flagged', coalesce(fl.n, 0),
         'fuel_flagged_buses', coalesce(fl.plates, '[]'::jsonb)
       ) as extra
  from public.tenants t
 cross join bounds b
  left join lateral (
    select count(*) as n, sum(tt.fare) as total,
           sum(tt.fare) filter (where tt.method = 'cash') as cash,
           sum(tt.fare) filter (where tt.method = 'telebirr') as telebirr,
           sum(tt.fare) filter (where tt.method not in ('cash', 'telebirr')) as other
      from public.tr_tickets tt
     where tt.tenant_id = t.id and tt.sold_day = b.day and tt.voided_at is null
  ) tk on true
  left join lateral (
    select count(*) as n, sum(p.fee) as total,
           sum(p.fee) filter (where p.method = 'cash') as cash,
           sum(p.fee) filter (where p.method = 'telebirr') as telebirr,
           sum(p.fee) filter (where p.method not in ('cash', 'telebirr')) as other
      from public.tr_parcels p
     where p.tenant_id = t.id and p.sold_day = b.day and p.status <> 'cancelled'
  ) pc on true
  left join lateral (
    select sum(ch.amount) as handed
      from public.tr_cash_handovers ch
     where ch.tenant_id = t.id and ch.day = b.day and ch.reversed_at is null
  ) h on true
  left join lateral (
    select sum(c.amount) as total from public.tr_trip_costs c where c.tenant_id = t.id and c.day = b.day and c.voided_at is null
  ) co on true
  left join lateral (
    select count(*) as n from public.tr_parcels p where p.tenant_id = t.id and p.status = 'arrived'
  ) wt on true
  left join lateral (
    select count(*) as n from public.tr_departures d where d.tenant_id = t.id and d.departs_day = b.day and d.status <> 'cancelled'
  ) dp on true
  left join lateral (
    select count(*) as n, sum(s.fare) as total,
           sum(s.fare) filter (where s.method = 'cash') as cash,
           sum(s.fare) filter (where s.method = 'telebirr') as telebirr,
           sum(s.fare) filter (where s.method not in ('cash', 'telebirr')) as other
      from public.tr_standby s
     where s.tenant_id = t.id and s.sold_day = b.day and s.status = 'waiting'
  ) sb on true
  left join lateral (
    select count(*) as n, sum(f.litres) as litres, sum(f.cost) as cost
      from public.tr_fuel_logs f where f.tenant_id = t.id and f.filled_on = b.day
  ) fu on true
  left join lateral (
    select count(*) as n, jsonb_agg(q.plate order by q.plate) filter (where q.rn <= 5) as plates
      from (
        select v.plate, row_number() over (order by v.plate) as rn
          from public.tr_vehicles v
         where v.tenant_id = t.id
           and exists (
             select 1 from public.tr_fuel_logs f
              cross join lateral private.tr_fuel_judge(f.id) j
              where f.tenant_id = t.id and f.bus_id = v.id and f.filled_on = b.day and j.flagged
           )
      ) q
  ) fl on true
 where t.vertical = 'transport';
revoke all on public.tr_owner_summary from public, anon, authenticated;
grant select on public.tr_owner_summary to authenticated, service_role;

do $g$ begin
  if to_regprocedure('private.apply_write_locks()') is not null then perform private.apply_write_locks(); end if;
  if to_regprocedure('private.apply_hold_policies()') is not null then perform private.apply_hold_policies(); end if;
end $g$;
