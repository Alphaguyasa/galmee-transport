-- tr_changes: a planned departure can be changed, and a passenger moved to another one.
-- Today a broken bus means voiding every ticket and selling them again on a new departure.
--
-- 1. tr_change_departure: another bus, driver or time while the departure is planned or boarding. Owner and managers,
--    with a reason. Sold tickets, seats, codes and parcels stay as they are; the number of seats becomes the new bus's.
--    Refused when a sold seat does not exist in the new bus (that passenger must be moved first), when that bus is
--    already planned at that minute, and when tickets were sold on the bus itself: that cash belongs to the old bus.
--    With p_tell, everyone on it who left a phone gets an SMS with the new time and bus.
-- 2. tr_move_ticket: the same ticket, code and money on another departure of the same route and fare, or another seat
--    of the same one. Anyone at the counter before the first bus has left; afterwards (a missed bus) owner and
--    managers only, and never once the ticket was used at the door.
-- 3. tr_changes_log keeps who, when, why and what was there before. Read by the company, written by nobody directly.

create table public.tr_changes_log (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  kind text not null check (kind in ('departure', 'ticket')),
  departure_id uuid not null,
  ticket_id uuid,
  reason text check (char_length(reason) <= 200),
  was jsonb not null,
  became jsonb not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((kind = 'ticket') = (ticket_id is not null)),
  foreign key (tenant_id, departure_id) references public.tr_departures(tenant_id, id) on delete cascade
);
create index tr_changes_log_departure_idx on public.tr_changes_log (tenant_id, departure_id, created_at);
create index tr_changes_log_ticket_idx on public.tr_changes_log (ticket_id) where ticket_id is not null;
alter table public.tr_changes_log enable row level security;
revoke all on public.tr_changes_log from anon;
revoke insert, update, delete, truncate on public.tr_changes_log from authenticated;
create policy tr_changes_log_sel on public.tr_changes_log for select to authenticated using (tenant_id = (select private.current_tenant()));

create function private.tr_change_departure(p_departure uuid, p_vehicle uuid, p_driver uuid, p_departs_at timestamptz, p_reason text, p_tell boolean)
returns int language plpgsql security definer set search_path = public, private as $f$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_dep tr_departures%rowtype;
  v_bus tr_vehicles%rowtype;
  v_seat int;
  v_told int := 0;
  v_body text;
begin
  perform private.tr_require_manager();
  if coalesce(char_length(btrim(p_reason)), 0) not between 2 and 200 then raise exception 'reason_required'; end if;
  select * into v_dep from tr_departures where id = p_departure and tenant_id = v_tenant for update;
  if not found then raise exception 'departure_not_found'; end if;
  if v_dep.status not in ('scheduled', 'boarding') then raise exception 'departure_closed'; end if;
  if p_departs_at is null or p_departs_at < now() - interval '1 day' or p_departs_at > now() + interval '1 year' then raise exception 'bad_time'; end if;
  -- A bus or driver switched off meanwhile may stay on a departure it is already on.
  select * into v_bus from tr_vehicles where id = p_vehicle and tenant_id = v_tenant and (active or id = v_dep.vehicle_id);
  if not found then raise exception 'vehicle_not_found'; end if;
  if p_driver is not null and not exists (select 1 from tr_drivers where id = p_driver and tenant_id = v_tenant and (active or id = v_dep.driver_id)) then
    raise exception 'driver_not_found';
  end if;
  if p_vehicle = v_dep.vehicle_id and p_driver is not distinct from v_dep.driver_id and p_departs_at = v_dep.departs_at then return 0; end if;
  if p_vehicle <> v_dep.vehicle_id then
    if exists (select 1 from tr_tickets where departure_id = p_departure and voided_at is null and channel = 'onboard') then raise exception 'onboard_sold'; end if;
    select max(seat) into v_seat from tr_tickets where departure_id = p_departure and voided_at is null;
    if v_seat > v_bus.seats then raise exception 'bus_too_small'; end if;
  end if;
  begin
    update tr_departures set vehicle_id = p_vehicle, driver_id = p_driver, departs_at = p_departs_at,
      seats = case when p_vehicle <> v_dep.vehicle_id then v_bus.seats else seats end
    where id = p_departure;
  exception when unique_violation then raise exception 'vehicle_busy';
  end;
  insert into tr_changes_log (tenant_id, kind, departure_id, reason, was, became) values (v_tenant, 'departure', p_departure, btrim(p_reason),
    jsonb_build_object('vehicle', v_dep.vehicle_id, 'driver', v_dep.driver_id, 'departs_at', v_dep.departs_at, 'seats', v_dep.seats),
    jsonb_build_object('vehicle', p_vehicle, 'driver', p_driver, 'departs_at', p_departs_at, 'seats', case when p_vehicle <> v_dep.vehicle_id then v_bus.seats else v_dep.seats end));
  if p_tell then
    select format('%s: የ%s ጉዞ ተቀይሯል። አዲስ ቀን %s %s፣ አውቶቡስ %s። ትኬትዎ ይሠራል።', t.name, r.origin || ' - ' || r.destination,
        private.tr_eth_date((p_departs_at at time zone 'Africa/Addis_Ababa')::date), to_char(p_departs_at at time zone 'Africa/Addis_Ababa', 'HH24:MI'), v_bus.plate)
      into v_body from tenants t, tr_routes r where t.id = v_tenant and r.id = v_dep.route_id;
    insert into notifications (tenant_id, channel, to_addr, body)
      select v_tenant, 'sms', x.phone, v_body from (
        select distinct passenger_phone as phone from tr_tickets where departure_id = p_departure and voided_at is null and passenger_phone is not null) x;
    get diagnostics v_told = row_count;
  end if;
  return v_told;
end $f$;

create function private.tr_move_ticket(p_ticket uuid, p_departure uuid, p_seat int)
returns void language plpgsql security definer set search_path = public, private as $f$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_ticket tr_tickets%rowtype;
  v_from tr_departures%rowtype;
  v_to tr_departures%rowtype;
begin
  select * into v_ticket from tr_tickets where id = p_ticket and tenant_id = v_tenant;
  if not found then raise exception 'ticket_not_found'; end if;
  -- Both departures are locked in one order, so two moves the other way round cannot wait for each other.
  perform 1 from tr_departures where tenant_id = v_tenant and id in (v_ticket.departure_id, p_departure) order by id for update;
  if (select departure_id from tr_tickets where id = p_ticket for update) <> v_ticket.departure_id then raise exception 'ticket_moved'; end if;
  select * into v_ticket from tr_tickets where id = p_ticket;
  select * into v_from from tr_departures where id = v_ticket.departure_id;
  select * into v_to from tr_departures where id = p_departure and tenant_id = v_tenant;
  if not found then raise exception 'departure_not_found'; end if;
  if v_ticket.voided_at is not null then raise exception 'already_voided'; end if;
  if v_ticket.checked_in_at is not null then raise exception 'ticket_used'; end if;
  if v_ticket.departure_id = p_departure and v_ticket.seat = p_seat then return; end if;
  if v_ticket.channel = 'onboard' then raise exception 'onboard_sold'; end if;
  if v_to.route_id <> v_from.route_id then raise exception 'wrong_route'; end if;
  if v_to.id <> v_from.id and v_to.fare <> v_ticket.fare then raise exception 'fare_differs'; end if;
  if v_to.status not in ('scheduled', 'boarding') then raise exception 'departure_closed'; end if;
  if v_from.status not in ('scheduled', 'boarding') then perform private.tr_require_manager(); end if;
  if p_seat is null or p_seat < 1 or p_seat > v_to.seats then raise exception 'bad_seat'; end if;
  begin
    update tr_tickets set departure_id = p_departure, seat = p_seat where id = p_ticket;
  exception when unique_violation then raise exception 'seat_taken';
  end;
  insert into tr_changes_log (tenant_id, kind, departure_id, ticket_id, was, became) values (v_tenant, 'ticket', p_departure, p_ticket,
    jsonb_build_object('departure', v_from.id, 'departs_at', v_from.departs_at, 'seat', v_ticket.seat),
    jsonb_build_object('departure', v_to.id, 'departs_at', v_to.departs_at, 'seat', p_seat));
end $f$;

create function public.tr_change_departure(p_departure uuid, p_vehicle uuid, p_departs_at timestamptz, p_reason text, p_driver uuid default null, p_tell boolean default false)
returns int language sql security invoker set search_path = public, private as $f$ select private.tr_change_departure(p_departure, p_vehicle, p_driver, p_departs_at, p_reason, p_tell) $f$;
create function public.tr_move_ticket(p_ticket uuid, p_departure uuid, p_seat int)
returns void language sql security invoker set search_path = public, private as $f$ select private.tr_move_ticket(p_ticket, p_departure, p_seat) $f$;
revoke all on function private.tr_change_departure(uuid, uuid, uuid, timestamptz, text, boolean) from public, anon;
revoke all on function private.tr_move_ticket(uuid, uuid, int) from public, anon;
revoke all on function public.tr_change_departure(uuid, uuid, timestamptz, text, uuid, boolean) from public, anon;
revoke all on function public.tr_move_ticket(uuid, uuid, int) from public, anon;
grant execute on function private.tr_change_departure(uuid, uuid, uuid, timestamptz, text, boolean) to authenticated;
grant execute on function private.tr_move_ticket(uuid, uuid, int) to authenticated;
grant execute on function public.tr_change_departure(uuid, uuid, timestamptz, text, uuid, boolean) to authenticated;
grant execute on function public.tr_move_ticket(uuid, uuid, int) to authenticated;

-- A company that is unpaid or on hold cannot write here either (core_bill_03), nor write around it (hold policies).
do $g$ begin
  if to_regprocedure('private.apply_write_locks()') is not null then perform private.apply_write_locks(); end if;
  if to_regprocedure('private.apply_hold_policies()') is not null then perform private.apply_hold_policies(); end if;
end $g$;
