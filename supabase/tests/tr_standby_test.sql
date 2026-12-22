-- Run after pending/20261220140000_tr_standby.sql (same rolled-back block). Uses tomorrow's first
-- 12-seat departure of the demo tenant. Expected:
-- RESULTS: free=seats_free n1=1 n2=2 replay=same exp_up=true seated=1 same_seller=true same_time=true
--   exp_seat=true taken=seat_taken no_reason=reason_required refund=ok exp_refund=true none=no_standby
--   not_waiting=standby_not_waiting recon=true closed=departure_closed other=departure_not_found other_sees=0
--   direct_insert=denied anon=denied
do $t$
declare ta uuid; uo uuid; ub uuid; dep uuid; v_fare numeric; v_seats int; r text := ''; j jsonb; j2 jsonb;
  ref uuid := gen_random_uuid(); s1 uuid; s2 uuid; tk uuid; e0 numeric; e1 numeric; e2 numeric; e3 numeric;
  d date := (now() at time zone 'Africa/Addis_Ababa')::date; i int; n int;
begin
  select id into ta from public.tenants where name = 'Galmee Transport Demo';
  select user_id into uo from public.profiles where tenant_id = ta and role = 'owner' limit 1;
  select p.user_id into ub from public.profiles p where p.tenant_id <> ta and p.role = 'owner' limit 1;
  select id, fare, seats into dep, v_fare, v_seats from public.tr_departures
   where tenant_id = ta and departs_day = d + 1 and seats = 12 and status = 'scheduled' order by departs_at limit 1;
  if dep is null then  -- the demo schedule ran out: copy its latest 12-seat bus to tomorrow 08:00 (rolled back with the rest)
    insert into public.tr_departures(tenant_id, route_id, vehicle_id, driver_id, departs_at, fare, seats)
      select tenant_id, route_id, vehicle_id, driver_id, ((d + 1) + time '08:00') at time zone 'Africa/Addis_Ababa', fare, seats
        from public.tr_departures where tenant_id = ta and seats = 12 order by departs_at desc limit 1
      returning id, fare, seats into dep, v_fare, v_seats;
  end if;

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
  begin perform public.tr_sell_standby(dep); r := r || 'free=FAIL '; exception when others then r := r || 'free=' || sqlerrm || ' '; end;
  for i in 1..v_seats loop
    if not exists (select 1 from public.tr_tickets where departure_id = dep and seat = i and voided_at is null) then
      perform public.tr_sell_ticket(dep, i);
    end if;
  end loop;
  e0 := coalesce((select x.expected from public.tr_reconcile(d) x where x.kind = 'seller' and x.seller_id = uo), 0);
  j := public.tr_sell_standby(dep, '0911000001', 'Standby One', 'cash', ref);
  j2 := public.tr_sell_standby(dep, null, 'Standby Two');
  s1 := (j->>'id')::uuid; s2 := (j2->>'id')::uuid;
  r := r || 'n1=' || (j->>'number') || ' n2=' || (j2->>'number') || ' ';
  r := r || 'replay=' || case when (public.tr_sell_standby(dep, null, null, 'cash', ref)->>'id')::uuid = s1 then 'same' else 'FAIL' end || ' ';
  e1 := coalesce((select x.expected from public.tr_reconcile(d) x where x.kind = 'seller' and x.seller_id = uo), 0);
  r := r || 'exp_up=' || (e1 = e0 + 2 * v_fare) || ' ';

  select id into tk from public.tr_tickets where departure_id = dep and seat = 5 and voided_at is null;
  perform public.tr_void_ticket(tk, 'Passenger did not come');
  j := public.tr_seat_next_standby(dep, 5);
  r := r || 'seated=' || (j->>'number') || ' ';
  r := r || 'same_seller=' || (select t.sold_by = s.sold_by from public.tr_tickets t join public.tr_standby s on s.ticket_id = t.id where s.id = s1)
         || ' same_time=' || (select t.sold_at = s.sold_at from public.tr_tickets t join public.tr_standby s on s.ticket_id = t.id where s.id = s1) || ' ';
  e2 := coalesce((select x.expected from public.tr_reconcile(d) x where x.kind = 'seller' and x.seller_id = uo), 0);
  -- the voided ticket was sold today in cash only if it was one of ours; compare against the voided fare's effect
  r := r || 'exp_seat=' || (e2 = e1 - (select case when sold_day = d and method = 'cash' and channel = 'office' then fare else 0 end from public.tr_tickets where id = tk)) || ' ';
  begin perform public.tr_seat_next_standby(dep, 6); r := r || 'taken=FAIL '; exception when others then r := r || 'taken=' || sqlerrm || ' '; end;
  begin perform public.tr_refund_standby(s2, '  '); r := r || 'no_reason=FAIL '; exception when others then r := r || 'no_reason=' || sqlerrm || ' '; end;
  perform public.tr_refund_standby(s2, 'Bus full, passenger went home');
  r := r || 'refund=' || (select case when status = 'refunded' then 'ok' else status end from public.tr_standby where id = s2) || ' ';
  e3 := coalesce((select x.expected from public.tr_reconcile(d) x where x.kind = 'seller' and x.seller_id = uo), 0);
  r := r || 'exp_refund=' || (e3 = e2 - v_fare) || ' ';
  begin perform public.tr_seat_next_standby(dep, 5); r := r || 'none=FAIL '; exception when others then r := r || 'none=' || sqlerrm || ' '; end;
  begin perform public.tr_refund_standby(s1, 'x'); r := r || 'not_waiting=FAIL '; exception when others then r := r || 'not_waiting=' || sqlerrm || ' '; end;
  r := r || 'recon=' || exists (select 1 from public.tr_reconcile(d) x where x.kind = 'seller' and x.seller_id = uo and x.sold >= x.expected) || ' ';
  perform public.tr_set_departure_status(dep, 'boarding');
  perform public.tr_set_departure_status(dep, 'departed');
  begin perform public.tr_sell_standby(dep); r := r || 'closed=FAIL '; exception when others then r := r || 'closed=' || sqlerrm || ' '; end;

  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  begin perform public.tr_sell_standby(dep); r := r || 'other=FAIL '; exception when others then r := r || 'other=' || sqlerrm || ' '; end;
  select count(*) into n from public.tr_standby;
  r := r || 'other_sees=' || n || ' ';
  perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
  begin
    insert into public.tr_standby (departure_id, number, fare) values (dep, 50, 10);
    r := r || 'direct_insert=FAIL ';
  exception when insufficient_privilege then r := r || 'direct_insert=denied ';
  end;
  reset role;
  set local role anon;
  begin perform count(*) from public.tr_standby; r := r || 'anon=FAIL '; exception when insufficient_privilege then r := r || 'anon=denied '; end;
  raise exception 'RESULTS: %', r;
end
$t$;
