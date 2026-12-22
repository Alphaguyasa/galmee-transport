-- tr_ticket_check: ticket check codes at the door (TR1 steps 1-3). Every new ticket gets a
-- 6-character check code (alphabet without look-alikes), sent in the ticket SMS and printed on
-- the paper ticket; the conductor checks it against the departure. Checking never blocks
-- boarding, it records. Old tickets keep a null code (not checkable).

alter table public.tr_tickets
  add column check_code text check (check_code is null or check_code ~ '^[23456789ACDEFHJKMNPRTWXY]{6}$'),
  add column checked_in_at timestamptz,
  add column checked_by uuid,
  add column check_client_ref uuid;
create unique index tr_tickets_code_uq on public.tr_tickets (tenant_id, check_code) where check_code is not null;
create unique index tr_tickets_checkref_uq on public.tr_tickets (tenant_id, check_client_ref) where check_client_ref is not null;
create index tr_tickets_checked_by_idx on public.tr_tickets (checked_by, checked_in_at) where checked_by is not null;

-- A random code from 16 random bytes (gen_random_uuid), unique within the company.
create or replace function private.tr_new_check_code(p_tenant uuid)
returns text language plpgsql volatile set search_path = public, private as $f$
declare
  a constant text := '23456789ACDEFHJKMNPRTWXY';
  b bytea;
  c text;
begin
  loop
    b := uuid_send(gen_random_uuid());
    c := '';
    for i in 0..5 loop
      c := c || substr(a, (get_byte(b, i) % 24) + 1, 1);
    end loop;
    exit when not exists (select 1 from tr_tickets where tenant_id = p_tenant and check_code = c);
  end loop;
  return c;
end $f$;
revoke all on function private.tr_new_check_code(uuid) from public, anon, authenticated;

-- Same as before, plus the check code on the ticket and in the SMS.
create or replace function private.tr_sell_ticket(p_departure uuid, p_seat int, p_phone text, p_name text, p_method pay_method, p_channel text, p_client_ref uuid)
returns uuid language plpgsql security definer set search_path = public, private as $f$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_dep tr_departures%rowtype;
  v_id uuid;
  v_channel text := coalesce(p_channel, 'office');
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_tenant_name text;
  v_route text;
  v_code text;
begin
  if p_client_ref is not null then
    select id into v_id from tr_tickets where tenant_id = v_tenant and client_ref = p_client_ref;
    if found then return v_id; end if;
  end if;
  if v_channel not in ('office','onboard') then raise exception 'bad_channel'; end if;
  if v_phone is not null and not private.tr_phone_ok(v_phone) then raise exception 'bad_phone'; end if;

  select * into v_dep from tr_departures where id = p_departure and tenant_id = v_tenant for update;
  if not found then raise exception 'departure_not_found'; end if;
  if v_dep.status in ('arrived','cancelled') or (v_dep.status = 'departed' and v_channel = 'office') then
    raise exception 'departure_closed';
  end if;
  if p_seat is null or p_seat < 1 or p_seat > v_dep.seats then raise exception 'bad_seat'; end if;

  v_code := private.tr_new_check_code(v_tenant);
  begin
    insert into tr_tickets(tenant_id, departure_id, seat, fare, passenger_name, passenger_phone, method, channel, sold_by, client_ref, check_code)
    values (v_tenant, p_departure, p_seat, v_dep.fare, nullif(btrim(coalesce(p_name, '')), ''), v_phone, coalesce(p_method, 'cash'), v_channel, auth.uid(), p_client_ref, v_code)
    returning id into v_id;
  exception when unique_violation then
    if p_client_ref is not null then
      select id into v_id from tr_tickets where tenant_id = v_tenant and client_ref = p_client_ref;
      if found then return v_id; end if;
    end if;
    raise exception 'seat_taken';
  end;

  if v_phone is not null then
    select name into v_tenant_name from tenants where id = v_tenant;
    select origin || ' - ' || destination into v_route from tr_routes where id = v_dep.route_id;
    insert into notifications(tenant_id, channel, to_addr, body)
    values (v_tenant, 'sms', v_phone,
      format('%s: ትኬት %s፣ ቀን %s %s፣ ወንበር %s፣ ብር %s፣ ኮድ %s', v_tenant_name, v_route,
        private.tr_eth_date(v_dep.departs_day),
        to_char(v_dep.departs_at at time zone 'Africa/Addis_Ababa', 'HH24:MI'),
        p_seat, to_char(v_dep.fare, 'FM999,999,990.00'), v_code));
  end if;
  return v_id;
end $f$;

-- A departure the conductor may work with: this company's, leaving within a day either way.
create or replace function private.tr_check_departure(p_departure uuid)
returns tr_departures language plpgsql stable set search_path = public, private as $f$
declare
  v_dep tr_departures%rowtype;
begin
  select * into v_dep from tr_departures where id = p_departure and tenant_id = private.tr_require_tenant();
  if not found then raise exception 'departure_not_found'; end if;
  if v_dep.departs_at < now() - interval '24 hours' or v_dep.departs_at > now() + interval '24 hours' then
    raise exception 'out_of_window';
  end if;
  return v_dep;
end $f$;
revoke all on function private.tr_check_departure(uuid) from public, anon;
grant execute on function private.tr_check_departure(uuid) to authenticated;

-- Check one code at the door (any member). Returns {result: ok | already | wrong_departure | not_found, ...}.
-- Safe to retry with the same client_ref: a replay answers ok again without a second check.
-- More than 60 checks by one person in a minute -> rate_limited.
create or replace function private.tr_check_ticket(p_code text, p_departure uuid, p_client_ref uuid)
returns jsonb language plpgsql security definer set search_path = public, private as $f$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_dep tr_departures%rowtype := private.tr_check_departure(p_departure);
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  t tr_tickets%rowtype;
  v_label text;
  v_who text;
begin
  if p_client_ref is not null then
    select * into t from tr_tickets where tenant_id = v_tenant and check_client_ref = p_client_ref;
    if found then
      return jsonb_build_object('result', 'ok', 'seat', t.seat, 'name', split_part(coalesce(t.passenger_name, ''), ' ', 1),
        'phone_tail', right(coalesce(t.passenger_phone, ''), 3), 'fare', t.fare);
    end if;
  end if;
  if (select count(*) from tr_tickets where checked_by = auth.uid() and checked_in_at > now() - interval '1 minute') >= 60 then
    raise exception 'rate_limited';
  end if;
  select * into t from tr_tickets where tenant_id = v_tenant and check_code = v_code and voided_at is null;
  if not found then return jsonb_build_object('result', 'not_found'); end if;
  if t.departure_id <> v_dep.id then
    select r.origin || ' - ' || r.destination || ' ' || private.tr_eth_date(d.departs_day) || ' '
           || to_char(d.departs_at at time zone 'Africa/Addis_Ababa', 'HH24:MI')
      into v_label from tr_departures d join tr_routes r on r.id = d.route_id where d.id = t.departure_id;
    return jsonb_build_object('result', 'wrong_departure', 'departure', v_label, 'seat', t.seat);
  end if;
  if t.checked_in_at is not null then
    select full_name into v_who from profiles where user_id = t.checked_by;
    return jsonb_build_object('result', 'already', 'at', t.checked_in_at, 'by', v_who, 'seat', t.seat);
  end if;
  update tr_tickets set checked_in_at = now(), checked_by = auth.uid(), check_client_ref = p_client_ref where id = t.id;
  return jsonb_build_object('result', 'ok', 'seat', t.seat, 'name', split_part(coalesce(t.passenger_name, ''), ' ', 1),
    'phone_tail', right(coalesce(t.passenger_phone, ''), 3), 'fare', t.fare);
end $f$;
revoke all on function private.tr_check_ticket(text, uuid, uuid) from public, anon;
grant execute on function private.tr_check_ticket(text, uuid, uuid) to authenticated;

create or replace function public.tr_check_ticket(p_code text, p_departure uuid, p_client_ref uuid default null)
returns jsonb language sql security invoker set search_path = public, private as $f$
  select private.tr_check_ticket(p_code, p_departure, p_client_ref) $f$;
revoke all on function public.tr_check_ticket(text, uuid, uuid) from public, anon;
grant execute on function public.tr_check_ticket(text, uuid, uuid) to authenticated;

-- The conductor's offline set for one departure within 24 hours: codes, seats, name and phone tails.
create or replace function private.tr_departure_manifest(p_departure uuid)
returns table (ticket_id uuid, seat int, check_code text, name text, phone_tail text, fare numeric, checked_in_at timestamptz)
language plpgsql security definer set search_path = public, private as $f$
declare
  v_dep tr_departures%rowtype := private.tr_check_departure(p_departure);
begin
  return query
    select t.id, t.seat, t.check_code, split_part(coalesce(t.passenger_name, ''), ' ', 1), right(coalesce(t.passenger_phone, ''), 3), t.fare, t.checked_in_at
    from tr_tickets t where t.departure_id = v_dep.id and t.tenant_id = v_dep.tenant_id and t.voided_at is null
    order by t.seat;
end $f$;
revoke all on function private.tr_departure_manifest(uuid) from public, anon;
grant execute on function private.tr_departure_manifest(uuid) to authenticated;

create or replace function public.tr_departure_manifest(p_departure uuid)
returns table (ticket_id uuid, seat int, check_code text, name text, phone_tail text, fare numeric, checked_in_at timestamptz)
language sql security invoker set search_path = public, private as $f$
  select * from private.tr_departure_manifest(p_departure) $f$;
revoke all on function public.tr_departure_manifest(uuid) from public, anon;
grant execute on function public.tr_departure_manifest(uuid) to authenticated;

-- Sold, checked and the seats sold but not checked yet (the moment before the bus leaves).
create or replace function private.tr_check_summary(p_departure uuid)
returns jsonb language plpgsql security definer set search_path = public, private as $f$
declare
  v_dep tr_departures%rowtype := private.tr_check_departure(p_departure);
begin
  return (
    select jsonb_build_object('sold', count(*), 'checked', count(*) filter (where checked_in_at is not null),
      'unchecked_seats', coalesce(jsonb_agg(seat order by seat) filter (where checked_in_at is null), '[]'::jsonb))
    from tr_tickets where departure_id = v_dep.id and tenant_id = v_dep.tenant_id and voided_at is null
  );
end $f$;
revoke all on function private.tr_check_summary(uuid) from public, anon;
grant execute on function private.tr_check_summary(uuid) to authenticated;

create or replace function public.tr_check_summary(p_departure uuid)
returns jsonb language sql security invoker set search_path = public, private as $f$
  select private.tr_check_summary(p_departure) $f$;
revoke all on function public.tr_check_summary(uuid) from public, anon;
grant execute on function public.tr_check_summary(uuid) to authenticated;
