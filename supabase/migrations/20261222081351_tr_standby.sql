-- tr_standby: standby tickets for a full departure (ASTONISHING §2 Transport "Standby queue sell").
-- When every seat of a departure is sold, the office can still take money for a numbered standby
-- place (1, 2, 3 ... per departure). When a seat comes free (a voided ticket or a no-show seat the
-- dispatcher releases), `tr_seat_next_standby` puts the LOWEST waiting number in it: the standby
-- becomes a normal ticket on that seat, sold by the same seller, at the same time, same fare and
-- method, so the cash day and the seller do not change. Standby places still waiting when the bus
-- leaves are refunded with `tr_refund_standby` (the money goes back to the passenger).
--
-- Cash: a waiting standby is money the seller holds, so it counts in the seller's expected cash
-- (office + cash method, like an office ticket). A seated standby counts through its ticket (and
-- no longer as standby, so nothing is counted twice); a refunded one counts nowhere.
-- tr_expected_cash and tr_reconcile are replaced with that rule; everything else in them is unchanged.
--
-- No SMS is queued for a standby place (the seat ticket SMS is the one that matters, and it goes
-- through tr_sell_ticket's wording once the sender exists).

create table public.tr_standby (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  departure_id uuid not null,
  number integer not null check (number between 1 and 99),
  fare numeric(12,2) not null check (fare > 0),
  passenger_name text check (char_length(passenger_name) <= 120),
  passenger_phone text check (char_length(passenger_phone) <= 20),
  method public.pay_method not null default 'cash',
  sold_by uuid not null default auth.uid() references public.profiles(user_id),
  sold_at timestamptz not null default now(),
  sold_day date generated always as ((sold_at at time zone 'Africa/Addis_Ababa')::date) stored,
  client_ref uuid,
  status text not null default 'waiting' check (status in ('waiting', 'seated', 'refunded')),
  ticket_id uuid,
  seated_at timestamptz,
  seated_by uuid references public.profiles(user_id),
  refunded_at timestamptz,
  refunded_by uuid references public.profiles(user_id),
  refund_reason text check (char_length(refund_reason) <= 300),
  foreign key (tenant_id, departure_id) references public.tr_departures(tenant_id, id) on delete cascade,
  foreign key (tenant_id, ticket_id) references public.tr_tickets(tenant_id, id),
  unique (tenant_id, departure_id, number),
  unique (tenant_id, client_ref),
  check ((status = 'seated') = (ticket_id is not null)),
  check ((status = 'refunded') = (refunded_at is not null))
);
create index tr_standby_departure_idx on public.tr_standby (departure_id, status, number);
create index tr_standby_day_idx on public.tr_standby (tenant_id, sold_day, sold_by);
create index tr_standby_ticket_idx on public.tr_standby (ticket_id) where ticket_id is not null;
create index tr_standby_sold_by_idx on public.tr_standby (sold_by);
create index tr_standby_seated_by_idx on public.tr_standby (seated_by) where seated_by is not null;
create index tr_standby_refunded_by_idx on public.tr_standby (refunded_by) where refunded_by is not null;

alter table public.tr_standby enable row level security;
revoke all on public.tr_standby from anon;
revoke insert, update, delete, truncate on public.tr_standby from authenticated;
grant select on public.tr_standby to authenticated;
create policy tr_standby_sel on public.tr_standby for select to authenticated
  using (tenant_id = (select private.current_tenant()));

-- Sell a standby place. Only when the departure is still taking passengers and has no free seat
-- (a free seat is sold as a normal ticket instead). At most 30 waiting per departure.
-- Returns {id, number}. A repeat with the same client_ref returns the first answer.
create function private.tr_sell_standby(p_departure uuid, p_phone text, p_name text, p_method public.pay_method, p_client_ref uuid)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_dep tr_departures%rowtype;
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_row tr_standby%rowtype;
  v_sold int;
  v_no int;
begin
  if p_client_ref is not null then
    select * into v_row from tr_standby where tenant_id = v_tenant and client_ref = p_client_ref;
    if found then return jsonb_build_object('id', v_row.id, 'number', v_row.number); end if;
  end if;
  if v_phone is not null and not private.tr_phone_ok(v_phone) then raise exception 'bad_phone'; end if;
  select * into v_dep from tr_departures where id = p_departure and tenant_id = v_tenant for update;
  if not found then raise exception 'departure_not_found'; end if;
  if v_dep.status not in ('scheduled', 'boarding') then raise exception 'departure_closed'; end if;
  select count(*) into v_sold from tr_tickets where departure_id = p_departure and tenant_id = v_tenant and voided_at is null;
  if v_sold < v_dep.seats then raise exception 'seats_free'; end if;
  if (select count(*) from tr_standby where departure_id = p_departure and tenant_id = v_tenant and status = 'waiting') >= 30 then
    raise exception 'standby_full';
  end if;
  select coalesce(max(number), 0) + 1 into v_no from tr_standby where departure_id = p_departure and tenant_id = v_tenant;
  if v_no > 99 then raise exception 'standby_full'; end if;
  insert into tr_standby (tenant_id, departure_id, number, fare, passenger_name, passenger_phone, method, sold_by, client_ref)
  values (v_tenant, p_departure, v_no, v_dep.fare, nullif(btrim(coalesce(p_name, '')), ''), v_phone,
          coalesce(p_method, 'cash'), auth.uid(), p_client_ref)
  returning * into v_row;
  return jsonb_build_object('id', v_row.id, 'number', v_row.number);
end $$;

-- Put the lowest waiting standby of the departure in a free seat. Any member (the dispatcher at
-- the door). The ticket keeps the standby's seller, sale time, fare and method, so it lands on the
-- same seller and cash day. Returns {ticket, number, name}; 'no_standby' when nobody is waiting.
create function private.tr_seat_next_standby(p_departure uuid, p_seat int)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_dep tr_departures%rowtype;
  v_row tr_standby%rowtype;
  v_ticket uuid;
begin
  select * into v_dep from tr_departures where id = p_departure and tenant_id = v_tenant for update;
  if not found then raise exception 'departure_not_found'; end if;
  if v_dep.status not in ('scheduled', 'boarding') then raise exception 'departure_closed'; end if;
  if p_seat is null or p_seat < 1 or p_seat > v_dep.seats then raise exception 'bad_seat'; end if;
  select * into v_row from tr_standby
   where departure_id = p_departure and tenant_id = v_tenant and status = 'waiting'
   order by number limit 1 for update;
  if not found then raise exception 'no_standby'; end if;
  begin
    insert into tr_tickets (tenant_id, departure_id, seat, fare, passenger_name, passenger_phone, method, channel, sold_by, sold_at)
    values (v_tenant, p_departure, p_seat, v_row.fare, v_row.passenger_name, v_row.passenger_phone, v_row.method, 'office',
            v_row.sold_by, v_row.sold_at)
    returning id into v_ticket;
  exception when unique_violation then
    raise exception 'seat_taken';
  end;
  update tr_standby set status = 'seated', ticket_id = v_ticket, seated_at = now(), seated_by = auth.uid()
   where id = v_row.id;
  return jsonb_build_object('ticket', v_ticket, 'number', v_row.number, 'name', v_row.passenger_name);
end $$;

-- Give a waiting standby place's money back. Owner/manager at any time; the seller who sold it on
-- the same Addis day. A reason is required.
create function private.tr_refund_standby(p_standby uuid, p_reason text)
returns void language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_row tr_standby%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if v_reason is null or char_length(v_reason) > 300 then raise exception 'reason_required'; end if;
  select * into v_row from tr_standby where id = p_standby and tenant_id = v_tenant for update;
  if not found then raise exception 'standby_not_found'; end if;
  if v_row.status <> 'waiting' then raise exception 'standby_not_waiting'; end if;
  if private.current_app_role()::text not in ('owner', 'manager')
     and not (v_row.sold_by = auth.uid() and v_row.sold_day = (now() at time zone 'Africa/Addis_Ababa')::date) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update tr_standby set status = 'refunded', refunded_at = now(), refunded_by = auth.uid(), refund_reason = v_reason
   where id = p_standby;
end $$;

-- Expected cash: as before, plus the seller's waiting standby money (office, cash).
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
    else
      coalesce((select sum(t.fare) from tr_tickets t join tr_departures d on d.id = t.departure_id
                where t.tenant_id = p_tenant and t.sold_day = p_day and d.vehicle_id = p_vehicle
                and t.channel = 'onboard' and t.method = 'cash' and t.voided_at is null), 0)
  end
$$;
revoke all on function private.tr_expected_cash(uuid, date, text, uuid, uuid) from public, anon, authenticated;

-- Reconcile: a seller with only waiting standby money that day is listed too, and "sold" includes it.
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
  ), buses as (
    select d.vehicle_id as vid from tr_tickets t join tr_departures d on d.id = t.departure_id
      where t.tenant_id = v_tenant and t.sold_day = p_day and t.channel = 'onboard' and t.voided_at is null
    union select h.vehicle_id from tr_cash_handovers h where h.tenant_id = v_tenant and h.day = p_day and h.kind = 'vehicle' and h.reversed_at is null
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

revoke all on function private.tr_sell_standby(uuid, text, text, public.pay_method, uuid) from public, anon;
revoke all on function private.tr_seat_next_standby(uuid, int) from public, anon;
revoke all on function private.tr_refund_standby(uuid, text) from public, anon;
grant execute on function private.tr_sell_standby(uuid, text, text, public.pay_method, uuid) to authenticated;
grant execute on function private.tr_seat_next_standby(uuid, int) to authenticated;
grant execute on function private.tr_refund_standby(uuid, text) to authenticated;

create function public.tr_sell_standby(p_departure uuid, p_phone text default null, p_name text default null, p_method public.pay_method default 'cash', p_client_ref uuid default null)
returns jsonb language sql security invoker set search_path = public, private as $$ select private.tr_sell_standby(p_departure, p_phone, p_name, p_method, p_client_ref) $$;
create function public.tr_seat_next_standby(p_departure uuid, p_seat int)
returns jsonb language sql security invoker set search_path = public, private as $$ select private.tr_seat_next_standby(p_departure, p_seat) $$;
create function public.tr_refund_standby(p_standby uuid, p_reason text)
returns void language sql security invoker set search_path = public, private as $$ select private.tr_refund_standby(p_standby, p_reason) $$;
revoke all on function public.tr_sell_standby(uuid, text, text, public.pay_method, uuid) from public, anon;
revoke all on function public.tr_seat_next_standby(uuid, int) from public, anon;
revoke all on function public.tr_refund_standby(uuid, text) from public, anon;
grant execute on function public.tr_sell_standby(uuid, text, text, public.pay_method, uuid) to authenticated;
grant execute on function public.tr_seat_next_standby(uuid, int) to authenticated;
grant execute on function public.tr_refund_standby(uuid, text) to authenticated;
