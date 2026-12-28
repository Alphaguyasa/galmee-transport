-- Money given back on a later day than the sale (decided 2026-12-28): it counts on the day it is given back, out of the
-- drawer of the person who gives it back (who presses). The day of the sale stays as it was settled. Voided tickets (also
-- those sold on the bus), cancelled parcels, standby money. Given back on the day of the sale: everything as before.
-- Rows without a person (`voided_by`, `cancelled_by` empty: parcels cancelled before this) also stay as before.
-- Trip and route reports are about what a trip earned, not about a drawer: a voided ticket stays out of them.

alter table public.tr_parcels add column cancelled_by uuid references public.profiles(user_id);
create index tr_parcels_cancelled_by_idx on public.tr_parcels (cancelled_by) where cancelled_by is not null;
create index tr_parcels_cancelled_idx on public.tr_parcels (tenant_id, cancelled_at) where cancelled_at is not null;
create index tr_tickets_voided_idx on public.tr_tickets (tenant_id, voided_at) where voided_at is not null;
create index tr_standby_refunded_idx on public.tr_standby (tenant_id, refunded_at) where refunded_at is not null;

-- Was it given back on a later Addis day than it was sold?
create function private.tr_late_back(p_by uuid, p_at timestamptz, p_sold date) returns boolean
language sql immutable as $$
  select p_by is not null and p_at is not null and (p_at at time zone 'Africa/Addis_Ababa')::date > p_sold
$$;
revoke all on function private.tr_late_back(uuid, timestamptz, date) from public, anon, authenticated;

-- What was given back on a day for sales of earlier days.
create function private.tr_given_back_on(p_tenant uuid, p_day date)
returns table (kind text, id uuid, amount numeric, method public.pay_method, given_by uuid)
language sql stable set search_path = public, private as $$
  select 'ticket', t.id, t.fare, t.method, t.voided_by from tr_tickets t
   where t.tenant_id = p_tenant and t.voided_by is not null and t.sold_day < p_day
     and t.voided_at >= (p_day::timestamp at time zone 'Africa/Addis_Ababa') and t.voided_at < ((p_day + 1)::timestamp at time zone 'Africa/Addis_Ababa')
  union all
  select 'parcel', p.id, p.fee, p.method, p.cancelled_by from tr_parcels p
   where p.tenant_id = p_tenant and p.cancelled_by is not null and p.sold_day < p_day
     and p.cancelled_at >= (p_day::timestamp at time zone 'Africa/Addis_Ababa') and p.cancelled_at < ((p_day + 1)::timestamp at time zone 'Africa/Addis_Ababa')
  union all
  select 'standby', s.id, s.fare, s.method, s.refunded_by from tr_standby s
   where s.tenant_id = p_tenant and s.refunded_by is not null and s.sold_day < p_day
     and s.refunded_at >= (p_day::timestamp at time zone 'Africa/Addis_Ababa') and s.refunded_at < ((p_day + 1)::timestamp at time zone 'Africa/Addis_Ababa')
$$;
revoke all on function private.tr_given_back_on(uuid, date) from public, anon, authenticated;

-- For the screens: everything given back late that touches a day, as a sale of that day or as money given back on it.
-- Staff get only what they sold or gave back themselves.
create function private.tr_late_returns(p_day date)
returns table (kind text, id uuid, no int, who text, phone text, origin text, destination text, departure_id uuid, departs_at timestamptz,
  amount numeric, method public.pay_method, onboard boolean, sold_day date, sold_at timestamptz, sold_by uuid,
  given_day date, given_at timestamptz, given_by uuid, reason text)
language plpgsql stable security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_all boolean := private.current_app_role()::text in ('owner', 'manager');
begin
  return query
  with late as (
    select 'ticket'::text as kind, t.id, t.seat as no, t.passenger_name as who, t.passenger_phone as phone, null::uuid as route_id, t.departure_id,
      t.fare as amount, t.method, t.channel = 'onboard' as onboard, t.sold_day, t.sold_at, t.sold_by, t.voided_at as given_at, t.voided_by as given_by, t.void_reason as reason
    from tr_tickets t where t.tenant_id = v_tenant and private.tr_late_back(t.voided_by, t.voided_at, t.sold_day)
    union all
    select 'parcel', p.id, p.waybill_no, p.sender_name, p.sender_phone, p.route_id, null,
      p.fee, p.method, false, p.sold_day, p.sold_at, p.received_by, p.cancelled_at, p.cancelled_by, null
    from tr_parcels p where p.tenant_id = v_tenant and private.tr_late_back(p.cancelled_by, p.cancelled_at, p.sold_day)
    union all
    select 'standby', s.id, s.number, s.passenger_name, s.passenger_phone, null, s.departure_id,
      s.fare, s.method, false, s.sold_day, s.sold_at, s.sold_by, s.refunded_at, s.refunded_by, s.refund_reason
    from tr_standby s where s.tenant_id = v_tenant and private.tr_late_back(s.refunded_by, s.refunded_at, s.sold_day)
  )
  select l.kind, l.id, l.no, l.who, l.phone, r.origin, r.destination, l.departure_id, d.departs_at,
    l.amount, l.method, l.onboard, l.sold_day, l.sold_at, l.sold_by,
    (l.given_at at time zone 'Africa/Addis_Ababa')::date, l.given_at, l.given_by, l.reason
  from late l
  left join tr_departures d on d.id = l.departure_id and d.tenant_id = v_tenant
  left join tr_routes r on r.id = coalesce(l.route_id, d.route_id) and r.tenant_id = v_tenant
  where (l.sold_day = p_day or (l.given_at at time zone 'Africa/Addis_Ababa')::date = p_day)
    and (v_all or l.sold_by = auth.uid() or l.given_by = auth.uid())
  order by l.given_at, l.id;
end $$;
revoke all on function private.tr_late_returns(date) from public, anon;
grant execute on function private.tr_late_returns(date) to authenticated;
create function public.tr_late_returns(p_day date)
returns table (kind text, id uuid, no int, who text, phone text, origin text, destination text, departure_id uuid, departs_at timestamptz,
  amount numeric, method public.pay_method, onboard boolean, sold_day date, sold_at timestamptz, sold_by uuid,
  given_day date, given_at timestamptz, given_by uuid, reason text)
language sql stable security invoker set search_path = public, private as $$ select * from private.tr_late_returns(p_day) $$;
revoke all on function public.tr_late_returns(date) from public, anon;
grant execute on function public.tr_late_returns(date) to authenticated;

-- Who cancelled a parcel is kept from now on. Live text plus one line.
CREATE OR REPLACE FUNCTION private.tr_set_parcel_status(p_parcel uuid, p_status text, p_departure uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_parcel tr_parcels%rowtype;
  v_dep tr_departures%rowtype;
  v_tenant_name text;
begin
  select * into v_parcel from tr_parcels where id = p_parcel and tenant_id = v_tenant for update;
  if not found then raise exception 'parcel_not_found'; end if;
  if not (
    (v_parcel.status = 'received' and p_status in ('loaded','cancelled'))
    or (v_parcel.status = 'loaded' and p_status in ('arrived','cancelled'))
    or (v_parcel.status = 'arrived' and p_status = 'collected')
  ) then raise exception 'bad_status'; end if;
  if p_status = 'cancelled' then perform private.tr_require_manager(); end if;

  if p_status = 'loaded' then
    select * into v_dep from tr_departures where id = p_departure and tenant_id = v_tenant;
    if not found then raise exception 'departure_not_found'; end if;
    if v_dep.route_id <> v_parcel.route_id then raise exception 'wrong_route'; end if;
    if v_dep.status not in ('scheduled','boarding') then raise exception 'departure_closed'; end if;
  end if;

  update tr_parcels set status = p_status,
    departure_id = case when p_status = 'loaded' then p_departure else departure_id end,
    loaded_at = case when p_status = 'loaded' then now() else loaded_at end,
    arrived_at = case when p_status = 'arrived' then now() else arrived_at end,
    collected_at = case when p_status = 'collected' then now() else collected_at end,
    cancelled_at = case when p_status = 'cancelled' then now() else cancelled_at end,
    cancelled_by = case when p_status = 'cancelled' then auth.uid() else cancelled_by end
  where id = p_parcel;

  if p_status = 'arrived' then
    select name into v_tenant_name from tenants where id = v_tenant;
    insert into notifications(tenant_id, channel, to_addr, body)
    values (v_tenant, 'sms', v_parcel.receiver_phone,
      format('%s: ጭነት ቁጥር %s ደርሷል። እባክዎ ይውሰዱ።', v_tenant_name, v_parcel.waybill_no));
  end if;
end $function$;

-- What a seller or bus must hand in: a sale given back late still counts on its day, and is taken off on the day it was
-- given back, from the person who gave it. Live text with these two changes.
CREATE OR REPLACE FUNCTION private.tr_expected_cash(p_tenant uuid, p_day date, p_kind text, p_seller uuid, p_vehicle uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'private'
AS $function$
  select case p_kind
    when 'seller' then
      coalesce((select sum(fare) from tr_tickets t where t.tenant_id = p_tenant and t.sold_day = p_day and t.sold_by = p_seller
                and t.channel = 'office' and t.method = 'cash' and (t.voided_at is null or private.tr_late_back(t.voided_by, t.voided_at, t.sold_day))), 0)
      + coalesce((select sum(fee) from tr_parcels p where p.tenant_id = p_tenant and p.sold_day = p_day and p.received_by = p_seller
                and p.method = 'cash' and (p.status <> 'cancelled' or private.tr_late_back(p.cancelled_by, p.cancelled_at, p.sold_day))), 0)
      + coalesce((select sum(fare) from tr_standby s where s.tenant_id = p_tenant and s.sold_day = p_day and s.sold_by = p_seller
                and s.method = 'cash' and (s.status = 'waiting' or private.tr_late_back(s.refunded_by, s.refunded_at, s.sold_day))), 0)
      - coalesce((select sum(amount) from tr_trip_costs c where c.tenant_id = p_tenant and c.day = p_day and c.created_by = p_seller
                and c.paid_from = 'office' and c.voided_at is null), 0)
      - coalesce((select sum(g.amount) from private.tr_given_back_on(p_tenant, p_day) g where g.given_by = p_seller and g.method = 'cash'), 0)
    else
      coalesce((select sum(t.fare) from tr_tickets t join tr_departures d on d.id = t.departure_id
                where t.tenant_id = p_tenant and t.sold_day = p_day and d.vehicle_id = p_vehicle
                and t.channel = 'onboard' and t.method = 'cash' and (t.voided_at is null or private.tr_late_back(t.voided_by, t.voided_at, t.sold_day))), 0)
      - coalesce((select sum(amount) from tr_trip_costs c where c.tenant_id = p_tenant and c.day = p_day and c.vehicle_id = p_vehicle
                and c.paid_from = 'onboard' and c.voided_at is null), 0)
  end
$function$;

CREATE OR REPLACE FUNCTION private.tr_reconcile(p_day date)
 RETURNS TABLE(kind text, seller_id uuid, vehicle_id uuid, label text, tickets bigint, parcels bigint, sold numeric, expected numeric, handed numeric, short numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare v_tenant uuid := private.tr_require_tenant();
begin
  perform private.tr_require_manager();
  return query
  with sellers as (
    select t.sold_by as uid from tr_tickets t where t.tenant_id = v_tenant and t.sold_day = p_day and t.channel = 'office' and (t.voided_at is null or private.tr_late_back(t.voided_by, t.voided_at, t.sold_day))
    union select p.received_by from tr_parcels p where p.tenant_id = v_tenant and p.sold_day = p_day and (p.status <> 'cancelled' or private.tr_late_back(p.cancelled_by, p.cancelled_at, p.sold_day))
    union select s.sold_by from tr_standby s where s.tenant_id = v_tenant and s.sold_day = p_day and (s.status = 'waiting' or private.tr_late_back(s.refunded_by, s.refunded_at, s.sold_day))
    union select h.seller_id from tr_cash_handovers h where h.tenant_id = v_tenant and h.day = p_day and h.kind = 'seller' and h.reversed_at is null
    union select c.created_by from tr_trip_costs c where c.tenant_id = v_tenant and c.day = p_day and c.paid_from = 'office' and c.voided_at is null
    union select g.given_by from private.tr_given_back_on(v_tenant, p_day) g where g.method = 'cash'
  ), buses as (
    select d.vehicle_id as vid from tr_tickets t join tr_departures d on d.id = t.departure_id
      where t.tenant_id = v_tenant and t.sold_day = p_day and t.channel = 'onboard' and (t.voided_at is null or private.tr_late_back(t.voided_by, t.voided_at, t.sold_day))
    union select h.vehicle_id from tr_cash_handovers h where h.tenant_id = v_tenant and h.day = p_day and h.kind = 'vehicle' and h.reversed_at is null
    union select c.vehicle_id from tr_trip_costs c where c.tenant_id = v_tenant and c.day = p_day and c.paid_from = 'onboard' and c.voided_at is null
  ), res as (
    select 'seller'::text as kind, s.uid as seller_id, null::uuid as vehicle_id, pr.full_name as label,
      (select count(*) from tr_tickets t where t.tenant_id = v_tenant and t.sold_day = p_day and t.sold_by = s.uid and t.channel = 'office' and (t.voided_at is null or private.tr_late_back(t.voided_by, t.voided_at, t.sold_day))) as tickets,
      (select count(*) from tr_parcels p where p.tenant_id = v_tenant and p.sold_day = p_day and p.received_by = s.uid and (p.status <> 'cancelled' or private.tr_late_back(p.cancelled_by, p.cancelled_at, p.sold_day))) as parcels,
      coalesce((select sum(t.fare) from tr_tickets t where t.tenant_id = v_tenant and t.sold_day = p_day and t.sold_by = s.uid and t.channel = 'office' and (t.voided_at is null or private.tr_late_back(t.voided_by, t.voided_at, t.sold_day))), 0)
        + coalesce((select sum(p.fee) from tr_parcels p where p.tenant_id = v_tenant and p.sold_day = p_day and p.received_by = s.uid and (p.status <> 'cancelled' or private.tr_late_back(p.cancelled_by, p.cancelled_at, p.sold_day))), 0)
        + coalesce((select sum(sb.fare) from tr_standby sb where sb.tenant_id = v_tenant and sb.sold_day = p_day and sb.sold_by = s.uid and (sb.status = 'waiting' or private.tr_late_back(sb.refunded_by, sb.refunded_at, sb.sold_day))), 0) as sold,
      private.tr_expected_cash(v_tenant, p_day, 'seller', s.uid, null) as expected,
      coalesce((select sum(h.amount) from tr_cash_handovers h where h.tenant_id = v_tenant and h.day = p_day and h.kind = 'seller' and h.seller_id = s.uid and h.reversed_at is null), 0) as handed
    from sellers s join profiles pr on pr.user_id = s.uid and pr.tenant_id = v_tenant
    union all
    select 'vehicle', null, b.vid, coalesce(v.name, v.plate),
      (select count(*) from tr_tickets t join tr_departures d on d.id = t.departure_id where t.tenant_id = v_tenant and t.sold_day = p_day and d.vehicle_id = b.vid and t.channel = 'onboard' and (t.voided_at is null or private.tr_late_back(t.voided_by, t.voided_at, t.sold_day))),
      0::bigint,
      coalesce((select sum(t.fare) from tr_tickets t join tr_departures d on d.id = t.departure_id where t.tenant_id = v_tenant and t.sold_day = p_day and d.vehicle_id = b.vid and t.channel = 'onboard' and (t.voided_at is null or private.tr_late_back(t.voided_by, t.voided_at, t.sold_day))), 0),
      private.tr_expected_cash(v_tenant, p_day, 'vehicle', null, b.vid),
      coalesce((select sum(h.amount) from tr_cash_handovers h where h.tenant_id = v_tenant and h.day = p_day and h.kind = 'vehicle' and h.vehicle_id = b.vid and h.reversed_at is null), 0)
    from buses b join tr_vehicles v on v.id = b.vid and v.tenant_id = v_tenant
  )
  select r.kind, r.seller_id, r.vehicle_id, r.label, r.tickets, r.parcels, r.sold, r.expected, r.handed, r.expected - r.handed
  from res r order by r.kind, r.label;
end $function$;

-- The owner's figures of today (/today, evening message): money given back today for earlier days leaves "not handed in",
-- and stands on its own line, like the trip costs. Live text plus `gb`.
create or replace view public.tr_owner_summary with (security_invoker = true) as
WITH bounds AS (
         SELECT ((now() AT TIME ZONE 'Africa/Addis_Ababa'::text))::date AS day
        )
 SELECT t.id AS tenant_id,
    b.day,
    (((COALESCE(tk.n, (0)::bigint) + COALESCE(pc.n, (0)::bigint)) + COALESCE(sb.n, (0)::bigint)))::integer AS tx_count,
    (((COALESCE(tk.total, (0)::numeric) + COALESCE(pc.total, (0)::numeric)) + COALESCE(sb.total, (0)::numeric)))::numeric(14,2) AS sales_total,
    (((COALESCE(tk.cash, (0)::numeric) + COALESCE(pc.cash, (0)::numeric)) + COALESCE(sb.cash, (0)::numeric)))::numeric(14,2) AS cash_total,
    (0)::numeric(14,2) AS credit_total,
    (GREATEST((((((COALESCE(tk.cash, (0)::numeric) + COALESCE(pc.cash, (0)::numeric)) + COALESCE(sb.cash, (0)::numeric)) - COALESCE(h.handed, (0)::numeric)) - COALESCE(co.total, (0)::numeric)) - COALESCE(gb.cash, (0)::numeric)), (0)::numeric))::numeric(14,2) AS owed_total,
    (COALESCE(wt.n, (0)::bigint))::integer AS attention_count,
    jsonb_build_object('telebirr_total', (((COALESCE(tk.telebirr, (0)::numeric) + COALESCE(pc.telebirr, (0)::numeric)) + COALESCE(sb.telebirr, (0)::numeric)))::numeric(14,2), 'other_total', (((COALESCE(tk.other, (0)::numeric) + COALESCE(pc.other, (0)::numeric)) + COALESCE(sb.other, (0)::numeric)))::numeric(14,2), 'ticket_total', (COALESCE(tk.total, (0)::numeric))::numeric(14,2), 'parcel_total', (COALESCE(pc.total, (0)::numeric))::numeric(14,2), 'tickets', COALESCE(tk.n, (0)::bigint), 'parcels', COALESCE(pc.n, (0)::bigint), 'handed_in', (COALESCE(h.handed, (0)::numeric))::numeric(14,2), 'departures_today', COALESCE(dp.n, (0)::bigint), 'standby_waiting', COALESCE(sb.n, (0)::bigint), 'trip_costs', (COALESCE(co.total, (0)::numeric))::numeric(14,2), 'given_back', (COALESCE(gb.total, (0)::numeric))::numeric(14,2), 'fuel_fills', COALESCE(fu.n, (0)::bigint), 'fuel_litres', (COALESCE(fu.litres, (0)::numeric))::numeric(12,2), 'fuel_total', (COALESCE(fu.cost, (0)::numeric))::numeric(14,2), 'fuel_flagged', COALESCE(fl.n, (0)::bigint), 'fuel_flagged_buses', COALESCE(fl.plates, '[]'::jsonb), 'buses', COALESCE(bu.list, '[]'::jsonb)) AS extra
   FROM ((((((((((((tenants t
     CROSS JOIN bounds b)
     LEFT JOIN LATERAL ( SELECT count(*) AS n,
            sum(tt.fare) AS total,
            sum(tt.fare) FILTER (WHERE (tt.method = 'cash'::pay_method)) AS cash,
            sum(tt.fare) FILTER (WHERE (tt.method = 'telebirr'::pay_method)) AS telebirr,
            sum(tt.fare) FILTER (WHERE (tt.method <> ALL (ARRAY['cash'::pay_method, 'telebirr'::pay_method]))) AS other
           FROM tr_tickets tt
          WHERE ((tt.tenant_id = t.id) AND (tt.sold_day = b.day) AND (tt.voided_at IS NULL))) tk ON (true))
     LEFT JOIN LATERAL ( SELECT count(*) AS n,
            sum(p.fee) AS total,
            sum(p.fee) FILTER (WHERE (p.method = 'cash'::pay_method)) AS cash,
            sum(p.fee) FILTER (WHERE (p.method = 'telebirr'::pay_method)) AS telebirr,
            sum(p.fee) FILTER (WHERE (p.method <> ALL (ARRAY['cash'::pay_method, 'telebirr'::pay_method]))) AS other
           FROM tr_parcels p
          WHERE ((p.tenant_id = t.id) AND (p.sold_day = b.day) AND (p.status <> 'cancelled'::text))) pc ON (true))
     LEFT JOIN LATERAL ( SELECT sum(ch.amount) AS handed
           FROM tr_cash_handovers ch
          WHERE ((ch.tenant_id = t.id) AND (ch.day = b.day) AND (ch.reversed_at IS NULL))) h ON (true))
     LEFT JOIN LATERAL ( SELECT sum(c.amount) AS total
           FROM tr_trip_costs c
          WHERE ((c.tenant_id = t.id) AND (c.day = b.day) AND (c.voided_at IS NULL))) co ON (true))
     LEFT JOIN LATERAL ( SELECT count(*) AS n
           FROM tr_parcels p
          WHERE ((p.tenant_id = t.id) AND (p.status = 'arrived'::text))) wt ON (true))
     LEFT JOIN LATERAL ( SELECT count(*) AS n
           FROM tr_departures d
          WHERE ((d.tenant_id = t.id) AND (d.departs_day = b.day) AND (d.status <> 'cancelled'::text))) dp ON (true))
     LEFT JOIN LATERAL ( SELECT count(*) AS n,
            sum(s.fare) AS total,
            sum(s.fare) FILTER (WHERE (s.method = 'cash'::pay_method)) AS cash,
            sum(s.fare) FILTER (WHERE (s.method = 'telebirr'::pay_method)) AS telebirr,
            sum(s.fare) FILTER (WHERE (s.method <> ALL (ARRAY['cash'::pay_method, 'telebirr'::pay_method]))) AS other
           FROM tr_standby s
          WHERE ((s.tenant_id = t.id) AND (s.sold_day = b.day) AND (s.status = 'waiting'::text))) sb ON (true))
     LEFT JOIN LATERAL ( SELECT count(*) AS n,
            sum(f.litres) AS litres,
            sum(f.cost) AS cost
           FROM tr_fuel_logs f
          WHERE ((f.tenant_id = t.id) AND (f.filled_on = b.day))) fu ON (true))
     LEFT JOIN LATERAL ( SELECT count(*) AS n,
            jsonb_agg(q.plate ORDER BY q.plate) FILTER (WHERE (q.rn <= 5)) AS plates
           FROM ( SELECT v.plate,
                    row_number() OVER (ORDER BY v.plate) AS rn
                   FROM tr_vehicles v
                  WHERE ((v.tenant_id = t.id) AND (EXISTS ( SELECT 1
                           FROM (tr_fuel_logs f
                             CROSS JOIN LATERAL private.tr_fuel_judge(f.id) j(flagged, median, this_rate, rate_kind))
                          WHERE ((f.tenant_id = t.id) AND (f.bus_id = v.id) AND (f.filled_on = b.day) AND j.flagged))))) q) fl ON (true))
     LEFT JOIN LATERAL ( SELECT jsonb_agg(jsonb_build_object('plate', z.plate, 'taken', z.taken, 'short', z.short) ORDER BY z.short DESC, z.taken DESC, z.plate) AS list
           FROM ( SELECT y.plate,
                    y.taken,
                    y.short
                   FROM ( SELECT v.plate,
                            s.taken,
                            (GREATEST(((s.onboard - k.paid) - g.handed), (0)::numeric))::numeric(14,2) AS short
                           FROM (((tr_vehicles v
                             CROSS JOIN LATERAL ( SELECT (COALESCE(sum(tt.fare), (0)::numeric))::numeric(14,2) AS taken,
                                    COALESCE(sum(tt.fare) FILTER (WHERE ((tt.channel = 'onboard'::text) AND (tt.method = 'cash'::pay_method))), (0)::numeric) AS onboard
                                   FROM (tr_tickets tt
                                     JOIN tr_departures d ON ((d.id = tt.departure_id)))
                                  WHERE ((tt.tenant_id = t.id) AND (tt.sold_day = b.day) AND (tt.voided_at IS NULL) AND (d.vehicle_id = v.id))) s)
                             CROSS JOIN LATERAL ( SELECT COALESCE(sum(c.amount), (0)::numeric) AS paid
                                   FROM tr_trip_costs c
                                  WHERE ((c.tenant_id = t.id) AND (c.day = b.day) AND (c.vehicle_id = v.id) AND (c.paid_from = 'onboard'::text) AND (c.voided_at IS NULL))) k)
                             CROSS JOIN LATERAL ( SELECT COALESCE(sum(ch.amount), (0)::numeric) AS handed
                                   FROM tr_cash_handovers ch
                                  WHERE ((ch.tenant_id = t.id) AND (ch.day = b.day) AND (ch.kind = 'vehicle'::text) AND (ch.vehicle_id = v.id) AND (ch.reversed_at IS NULL))) g)
                          WHERE (v.tenant_id = t.id)) y
                  WHERE ((y.taken > (0)::numeric) OR (y.short > (0)::numeric))
                  ORDER BY y.short DESC, y.taken DESC, y.plate
                 LIMIT 8) z) bu ON (true)))
     LEFT JOIN LATERAL ( SELECT sum(x.amount) AS total,
            sum(x.amount) FILTER (WHERE (x.method = 'cash'::pay_method)) AS cash
           FROM ( SELECT tt.fare AS amount, tt.method
                   FROM tr_tickets tt
                  WHERE tt.tenant_id = t.id AND tt.voided_by IS NOT NULL AND tt.sold_day < b.day
                    AND tt.voided_at >= (b.day::timestamp AT TIME ZONE 'Africa/Addis_Ababa') AND tt.voided_at < ((b.day + 1)::timestamp AT TIME ZONE 'Africa/Addis_Ababa')
                UNION ALL
                 SELECT p.fee, p.method
                   FROM tr_parcels p
                  WHERE p.tenant_id = t.id AND p.cancelled_by IS NOT NULL AND p.sold_day < b.day
                    AND p.cancelled_at >= (b.day::timestamp AT TIME ZONE 'Africa/Addis_Ababa') AND p.cancelled_at < ((b.day + 1)::timestamp AT TIME ZONE 'Africa/Addis_Ababa')
                UNION ALL
                 SELECT s.fare, s.method
                   FROM tr_standby s
                  WHERE s.tenant_id = t.id AND s.refunded_by IS NOT NULL AND s.sold_day < b.day
                    AND s.refunded_at >= (b.day::timestamp AT TIME ZONE 'Africa/Addis_Ababa') AND s.refunded_at < ((b.day + 1)::timestamp AT TIME ZONE 'Africa/Addis_Ababa')) x) gb ON (true)
  WHERE (t.vertical = 'transport'::vertical);

CREATE OR REPLACE FUNCTION private.bot_label_more(p_key text, p_lang text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case p_key
    when 'extra_standby_waiting' then case p_lang when 'om' then 'Eegaltoota teessoo eegan' when 'en' then 'Standby passengers waiting' else 'ወንበር የሚጠብቁ ተጠባባቂዎች' end
    when 'extra_trip_costs' then case p_lang when 'om' then 'Baasii imalaa' when 'en' then 'Trip costs' else 'የጉዞ ወጪዎች' end
    when 'extra_given_back' then case p_lang when 'om' then 'Maallaqa gurgurtaa guyyoota darbanii deebi''e' when 'en' then 'Given back for sales of earlier days' else 'ከቀደሙ ቀናት ሽያጭ የተመለሰ ገንዘብ' end
    when 'extra_fuel_flagged' then case p_lang when 'om' then 'Awtobisoota boba''aa baramaa ol guutan' when 'en' then 'Buses with an unusually high fill' else 'ከወትሮው በላይ ነዳጅ የሞሉ አውቶቡሶች' end
    when 'extra_done_unpaid' then case p_lang when 'om' then 'Barnoota xumuranii kan hin kaffalle' when 'en' then 'All lessons given, not paid' else 'ትምህርት ጨርሰው ያልከፈሉ' end
    when 'bus_short' then case p_lang when 'om' then 'hin galle' when 'en' then 'not handed in' else 'ያልገባ' end
  end
$function$;

CREATE OR REPLACE FUNCTION private.bot_format_summary(p_name text, p_vertical text, p_lang text, p_day date, p_tx integer, p_sales numeric, p_cash numeric, p_credit numeric, p_owed numeric, p_attention integer, p_extra jsonb)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
  l text := case when p_lang in ('am','om','en') then p_lang else 'am' end;
  cur text := case when l = 'am' then ' ብር' else ' ETB' end;
  parts text[];
  k text;
  n numeric;
begin
  parts := array[
    private.bot_label('sales', p_vertical, l) || ': ' || coalesce(p_tx, 0) || ' (' || private.bot_num(p_sales) || cur || ')',
    private.bot_label('cash', p_vertical, l) || ': ' || private.bot_num(p_cash)];
  if p_vertical is null or p_vertical not in ('school','transport','coffee','driving','rentals') then
    parts := parts || (private.bot_label('credit', p_vertical, l) || ': ' || private.bot_num(p_credit));
  end if;
  if coalesce(p_attention, 0) > 0 then
    parts := parts || (private.bot_label('attention', p_vertical, l) || ': ' || p_attention
      || case when p_vertical = 'pharmacy' then case l when 'om' then ' meeshaa' when 'en' then ' items' else ' ዕቃ' end else '' end);
  end if;
  parts := parts || (private.bot_label('owedTotal', p_vertical, l) || ': ' || private.bot_num(p_owed) || cur);
  -- the vertical's own counts, same keys and order as galmee-bot commands.ts EXTRA_COUNTS
  foreach k in array case p_vertical
      when 'school' then array['absent_today'] when 'garage' then array['open_jobs','service_due_7d']
      when 'hotel' then array['in_house','arrivals_today','departures_today'] when 'transport' then array['departures_today','standby_waiting','trip_costs','given_back','fuel_flagged']
      when 'coffee' then array['kg_today'] when 'driving' then array['lessons_today','overdue_installments','done_unpaid']
      when 'rentals' then array['vacant_units','leases_ending_30d'] when 'clinic' then array['waiting_now']
      else array[]::text[] end
  loop
    n := case when jsonb_typeof(p_extra -> k) = 'number' then (p_extra ->> k)::numeric end;
    if n > 0 then
      parts := parts || (coalesce(private.bot_label_more('extra_' || k, l), private.bot_label('extra_' || k, p_vertical, l)) || ': ' || case when k in ('trip_costs','given_back') then private.bot_num(n) || cur else trunc(n)::text end
        || case when k = 'fuel_flagged' then private.bot_plates(p_extra -> 'fuel_flagged_buses') else '' end
        || case when k = 'done_unpaid' then ' (' || private.bot_num(coalesce((p_extra ->> 'done_unpaid_total')::numeric, 0)) || cur || ')' else '' end);
    end if;
  end loop;
  return '<b>' || replace(replace(replace(coalesce(p_name, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</b> — '
    || private.bot_eth_day(p_day, l) || chr(10) || array_to_string(parts, ' | ') || chr(10)
    || case when p_vertical = 'transport' then private.bot_bus_lines(p_extra -> 'buses', l) else '' end
    || coalesce(private.bot_footer_line(p_vertical, l, p_extra -> 'footer') || chr(10), '')
    || case when l = 'am' then '— ገልሜ' else '— Galmee' end;
end $function$;
