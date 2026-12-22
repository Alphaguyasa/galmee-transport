-- tr_fuel: fuel log with outlier flags (TR2 steps 1-3). A fill = bus, litres, birr, odometer
-- (optional), day, station, note. Each fill's rate is taken against the bus's previous fill:
-- litres per 100 km when both have an odometer reading, else litres per day. A fill is flagged
-- when its rate is more than 25% above the median of the same bus's rates over the 30 days
-- before it, and only once the bus has at least 5 earlier fills (no alarms in week one).
-- Writes only through the RPCs. The last odometer is read from the log (no extra column).

create table public.tr_fuel_logs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  bus_id uuid not null,
  litres numeric(8,2) not null check (litres > 0 and litres <= 600),
  cost numeric(12,2) not null check (cost > 0 and cost <= 1000000),
  odo_km integer check (odo_km between 0 and 5000000),
  filled_on date not null default (now() at time zone 'Africa/Addis_Ababa')::date,
  station text check (station is null or char_length(station) <= 60),
  note text check (note is null or char_length(note) <= 120),
  client_ref uuid,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz,
  foreign key (tenant_id, bus_id) references public.tr_vehicles(tenant_id, id) on delete cascade,
  unique (tenant_id, client_ref)
);
create index tr_fuel_logs_bus_idx on public.tr_fuel_logs (tenant_id, bus_id, filled_on, created_at);

alter table public.tr_fuel_logs enable row level security;
revoke all on public.tr_fuel_logs from anon;
revoke insert, update, delete, truncate on public.tr_fuel_logs from authenticated;
create policy tr_fuel_logs_sel on public.tr_fuel_logs for select to authenticated
  using (tenant_id = (select private.current_tenant()));

-- Every fill with the gap to the bus's previous fill: km and litres per 100 km / birr per km when
-- both readings exist, otherwise days and litres per day. `rate` is the number the flag compares.
create view public.tr_fuel_intervals with (security_invoker = true) as
select f.id, f.tenant_id, f.bus_id, f.filled_on, f.created_at, f.litres, f.cost, f.odo_km, f.station,
       p.filled_on as prev_on, p.odo_km as prev_odo_km,
       case when f.odo_km is not null and p.odo_km is not null and f.odo_km > p.odo_km then f.odo_km - p.odo_km end as km,
       case when p.id is not null then greatest(f.filled_on - p.filled_on, 1) end as days,
       case when f.odo_km is not null and p.odo_km is not null and f.odo_km > p.odo_km
            then round(f.litres * 100 / (f.odo_km - p.odo_km), 2) end as litres_per_100km,
       case when f.odo_km is not null and p.odo_km is not null and f.odo_km > p.odo_km
            then round(f.cost / (f.odo_km - p.odo_km), 2) end as birr_per_km,
       case when p.id is not null then round(f.litres / greatest(f.filled_on - p.filled_on, 1), 2) end as litres_per_day,
       case when f.odo_km is not null and p.odo_km is not null and f.odo_km > p.odo_km then 'l100' when p.id is not null then 'lpd' end as rate_kind,
       case when f.odo_km is not null and p.odo_km is not null and f.odo_km > p.odo_km then round(f.litres * 100 / (f.odo_km - p.odo_km), 2)
            when p.id is not null then round(f.litres / greatest(f.filled_on - p.filled_on, 1), 2) end as rate
from public.tr_fuel_logs f
left join lateral (
  select q.id, q.filled_on, q.odo_km from public.tr_fuel_logs q
  where q.tenant_id = f.tenant_id and q.bus_id = f.bus_id and (q.filled_on, q.created_at) < (f.filled_on, f.created_at)
  order by q.filled_on desc, q.created_at desc limit 1
) p on true;
revoke all on public.tr_fuel_intervals from anon;
grant select on public.tr_fuel_intervals to authenticated;

-- The flag for one fill: its rate against the median of the same bus's same-kind rates in the 30
-- days before it; null median (and no flag) until the bus has 5 earlier fills.
create or replace function private.tr_fuel_judge(p_fill uuid)
returns table (flagged boolean, median numeric, this_rate numeric, rate_kind text)
language sql stable security invoker set search_path = public, private as $f$
  with me as (select * from tr_fuel_intervals where id = p_fill),
  prior as (
    select i.rate from tr_fuel_intervals i, me
    where i.tenant_id = me.tenant_id and i.bus_id = me.bus_id and i.rate_kind = me.rate_kind
      and (i.filled_on, i.created_at) < (me.filled_on, me.created_at) and i.filled_on >= me.filled_on - 30
  ),
  enough as (
    select count(*) >= 5 as ok from tr_fuel_logs q, me
    where q.tenant_id = me.tenant_id and q.bus_id = me.bus_id and (q.filled_on, q.created_at) < (me.filled_on, me.created_at)
  ),
  med as (select percentile_cont(0.5) within group (order by rate) as m from prior)
  select coalesce(enough.ok and med.m is not null and me.rate > med.m * 1.25, false),
         case when enough.ok then round(med.m::numeric, 2) end, me.rate, me.rate_kind
  from me, enough, med
$f$;
revoke all on function private.tr_fuel_judge(uuid) from public, anon;
grant execute on function private.tr_fuel_judge(uuid) to authenticated;

-- Per bus: last fill and whether it was flagged, with the 30-day medians, for the fuel board.
create view public.tr_fuel_stats with (security_invoker = true) as
select v.tenant_id, v.id as bus_id, v.plate, v.name,
       l.id as last_fill_id, l.filled_on as last_filled_on, l.litres as last_litres, l.cost as last_cost, l.odo_km as last_odo_km,
       (select count(*) from public.tr_fuel_logs c where c.tenant_id = v.tenant_id and c.bus_id = v.id
          and c.filled_on >= (now() at time zone 'Africa/Addis_Ababa')::date - 30) as fills_30d,
       (select percentile_cont(0.5) within group (order by i.litres_per_100km) from public.tr_fuel_intervals i
          where i.tenant_id = v.tenant_id and i.bus_id = v.id and i.litres_per_100km is not null
            and i.filled_on >= (now() at time zone 'Africa/Addis_Ababa')::date - 30) as median_l100_30d,
       (select percentile_cont(0.5) within group (order by i.litres_per_day) from public.tr_fuel_intervals i
          where i.tenant_id = v.tenant_id and i.bus_id = v.id and i.rate_kind = 'lpd'
            and i.filled_on >= (now() at time zone 'Africa/Addis_Ababa')::date - 30) as median_lpd_30d,
       j.flagged as last_flagged, j.median as last_median, j.this_rate as last_rate, j.rate_kind as last_rate_kind
from public.tr_vehicles v
left join lateral (
  select f.* from public.tr_fuel_logs f where f.tenant_id = v.tenant_id and f.bus_id = v.id
  order by f.filled_on desc, f.created_at desc limit 1
) l on true
left join lateral private.tr_fuel_judge(l.id) j on l.id is not null;
revoke all on public.tr_fuel_stats from anon;
grant select on public.tr_fuel_stats to authenticated;

-- Log a fill (any member of the company). The odometer may not go back from the bus's highest
-- reading (odo_backwards: a typo or the wrong bus). Safe to retry with the same client_ref.
-- Returns the fill id and its flag, so the entry screen can show it at once.
create or replace function private.tr_log_fuel(p_bus uuid, p_litres numeric, p_cost numeric, p_odo integer, p_filled_on date,
  p_station text, p_note text, p_client_ref uuid)
returns jsonb language plpgsql security definer set search_path = public, private as $f$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_id uuid;
  v_max integer;
  v_today date := (now() at time zone 'Africa/Addis_Ababa')::date;
  v_day date := coalesce(p_filled_on, (now() at time zone 'Africa/Addis_Ababa')::date);
  j record;
begin
  if p_client_ref is not null then
    select id into v_id from tr_fuel_logs where tenant_id = v_tenant and client_ref = p_client_ref;
  end if;
  if v_id is null then
    perform 1 from tr_vehicles where id = p_bus and tenant_id = v_tenant for update;
    if not found then raise exception 'bus_not_found'; end if;
    if v_day > v_today or v_day < v_today - 7 then raise exception 'bad_day'; end if;
    if p_odo is not null then
      select max(odo_km) into v_max from tr_fuel_logs where tenant_id = v_tenant and bus_id = p_bus;
      if v_max is not null and p_odo < v_max then raise exception 'odo_backwards'; end if;
    end if;
    insert into tr_fuel_logs(tenant_id, bus_id, litres, cost, odo_km, filled_on, station, note, client_ref, created_by)
    values (v_tenant, p_bus, p_litres, p_cost, p_odo, v_day, nullif(btrim(p_station), ''), nullif(btrim(p_note), ''), p_client_ref, auth.uid())
    returning id into v_id;
  end if;
  select * into j from private.tr_fuel_judge(v_id);
  return jsonb_build_object('id', v_id, 'flagged', coalesce(j.flagged, false), 'median', j.median, 'this_rate', j.this_rate, 'rate_kind', j.rate_kind);
end $f$;
revoke all on function private.tr_log_fuel(uuid, numeric, numeric, integer, date, text, text, uuid) from public, anon;
grant execute on function private.tr_log_fuel(uuid, numeric, numeric, integer, date, text, text, uuid) to authenticated;

create or replace function public.tr_log_fuel(p_bus uuid, p_litres numeric, p_cost numeric, p_odo integer default null, p_filled_on date default null,
  p_station text default null, p_note text default null, p_client_ref uuid default null)
returns jsonb language sql security invoker set search_path = public, private as $f$
  select private.tr_log_fuel(p_bus, p_litres, p_cost, p_odo, p_filled_on, p_station, p_note, p_client_ref) $f$;
revoke all on function public.tr_log_fuel(uuid, numeric, numeric, integer, date, text, text, uuid) from public, anon;
grant execute on function public.tr_log_fuel(uuid, numeric, numeric, integer, date, text, text, uuid) to authenticated;

-- Correct a fill's litres, birr, odometer, station or note: owner or manager, on the day it was
-- logged (Addis time) only; stamps who and when.
create or replace function private.tr_fix_fuel(p_id uuid, p_litres numeric, p_cost numeric, p_odo integer, p_station text, p_note text)
returns void language plpgsql security definer set search_path = public, private as $f$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_row tr_fuel_logs%rowtype;
begin
  perform private.tr_require_manager();
  select * into v_row from tr_fuel_logs where id = p_id and tenant_id = v_tenant for update;
  if not found then raise exception 'fuel_not_found'; end if;
  if (v_row.created_at at time zone 'Africa/Addis_Ababa')::date <> (now() at time zone 'Africa/Addis_Ababa')::date then
    raise exception 'too_late';
  end if;
  update tr_fuel_logs set litres = p_litres, cost = p_cost, odo_km = p_odo,
    station = nullif(btrim(p_station), ''), note = nullif(btrim(p_note), ''), updated_by = auth.uid(), updated_at = now()
  where id = p_id;
end $f$;
revoke all on function private.tr_fix_fuel(uuid, numeric, numeric, integer, text, text) from public, anon;
grant execute on function private.tr_fix_fuel(uuid, numeric, numeric, integer, text, text) to authenticated;

create or replace function public.tr_fix_fuel(p_id uuid, p_litres numeric, p_cost numeric, p_odo integer default null, p_station text default null, p_note text default null)
returns void language sql security invoker set search_path = public, private as $f$
  select private.tr_fix_fuel(p_id, p_litres, p_cost, p_odo, p_station, p_note) $f$;
revoke all on function public.tr_fix_fuel(uuid, numeric, numeric, integer, text, text) from public, anon;
grant execute on function public.tr_fix_fuel(uuid, numeric, numeric, integer, text, text) to authenticated;
