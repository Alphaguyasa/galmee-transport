-- tr_ticket_bot: a passenger scans the second code on his ticket, and the ticket is on his Telegram: route, day, bus, seat and the
-- code for the bus door. He connects nothing and is asked nothing. Needs tr_ticket_check (live).
--
-- * The link carries the ticket's own id (random, not a number one could guess); whoever holds the paper may read what is on it.
-- * tr_bot_ticket is for the bot only (service role) and never gives out the phone number or the name of the passenger.
-- * Opened again it shows what holds now: another time or bus, a cancelled bus, a ticket taken back.
-- * tr_bot_name tells the app the name of the bot for the link; nothing existing is changed.

create function public.tr_bot_ticket(p_ticket uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('business', t.name, 'lang', t.default_lang, 'phone', t.phone, 'origin', r.origin, 'destination', r.destination,
      'day', d.departs_day, 'time', to_char(d.departs_at at time zone 'Africa/Addis_Ababa', 'HH24:MI'), 'bus', coalesce(v.name || ' (' || v.plate || ')', v.plate),
      'seat', k.seat, 'fare', k.fare, 'code', k.check_code,
      'status', case when k.voided_at is not null then 'void' when d.status = 'cancelled' then 'cancelled' when d.status = 'arrived' or d.departs_day < (now() at time zone 'Africa/Addis_Ababa')::date - 1 then 'over' else 'ok' end)
    from public.tr_tickets k
    join public.tr_departures d on d.tenant_id = k.tenant_id and d.id = k.departure_id
    join public.tr_routes r on r.tenant_id = d.tenant_id and r.id = d.route_id
    join public.tr_vehicles v on v.tenant_id = d.tenant_id and v.id = d.vehicle_id
    join public.tenants t on t.id = k.tenant_id
   where k.id = p_ticket
$$;
create function private.tr_bot_name() returns text language sql stable security definer set search_path = '' as $$
  select s.bot_username from public.bot_settings s where s.id and private.current_tenant() is not null
$$;
create function public.tr_bot_name() returns text language sql stable security invoker set search_path = '' as $$ select private.tr_bot_name() $$;

revoke all on function public.tr_bot_ticket(uuid) from public, anon, authenticated;
grant execute on function public.tr_bot_ticket(uuid) to service_role;
revoke all on function private.tr_bot_name() from public, anon, authenticated;
revoke all on function public.tr_bot_name() from public, anon, authenticated;
grant execute on function private.tr_bot_name() to authenticated;
grant execute on function public.tr_bot_name() to authenticated;
