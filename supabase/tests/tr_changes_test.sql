-- Run after ../20261223083000_tr_changes.sql in the same rolled-back block. Every check must say ok (35 checks).
do $t$
declare ta uuid; tb uuid; ua uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ub uuid := gen_random_uuid();
  ro uuid; r2 uuid; b1 uuid; b2 uuid; b3 uuid; dr uuid; d uuid; d2 uuid; d3 uuid; d4 uuid; t1 uuid; t2 uuid; t3 uuid; c text; n int; r text := ''; v public.tr_departures%rowtype;
  h timestamptz := date_trunc('hour', now()) + interval '5 hours';
begin
  insert into auth.users(id, aud, role, email) values (ua,'authenticated','authenticated',ua||'@example.invalid'),(us,'authenticated','authenticated',us||'@example.invalid'),(ub,'authenticated','authenticated',ub||'@example.invalid');
  insert into public.tenants(name, vertical) values ('Test buses A','transport') returning id into ta;
  insert into public.tenants(name, vertical) values ('Test buses B','transport') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (ua, ta, 'Test Owner','owner'),(us, ta, 'Test Staff','staff'),(ub, tb, 'Other Owner','owner');
  insert into public.tr_routes(tenant_id, origin, destination, fare) values (ta,'A town','B town',80) returning id into ro;
  insert into public.tr_routes(tenant_id, origin, destination, fare) values (ta,'A town','C town',80) returning id into r2;
  insert into public.tr_vehicles(tenant_id, plate, seats) values (ta,'TEST 1',45) returning id into b1;
  insert into public.tr_vehicles(tenant_id, plate, seats) values (ta,'TEST 2',24) returning id into b2;
  insert into public.tr_vehicles(tenant_id, plate, seats) values (tb,'OTHER 1',45) returning id into b3;
  insert into public.tr_drivers(tenant_id, name) values (ta,'Test Driver') returning id into dr;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  d := public.tr_schedule_departure(p_route => ro, p_vehicle => b1, p_departs_at => h);
  d2 := public.tr_schedule_departure(p_route => ro, p_vehicle => b1, p_departs_at => h + interval '3 hours');
  d3 := public.tr_schedule_departure(p_route => r2, p_vehicle => b1, p_departs_at => h + interval '6 hours');
  d4 := public.tr_schedule_departure(p_route => ro, p_vehicle => b1, p_departs_at => h + interval '9 hours', p_fare => 100);
  t1 := public.tr_sell_ticket(d, 1, '0911000001'); t2 := public.tr_sell_ticket(d, 2, '0911000001'); t3 := public.tr_sell_ticket(d, 30, '0911000003');
  select check_code into c from public.tr_tickets where id = t1;
  reset role; delete from public.notifications where tenant_id = ta; set local role authenticated;

  -- ---- change the departure
  begin perform public.tr_change_departure(d, b1, h, ' '); r := r || 'reason=FAIL '; exception when others then r := r || 'reason=' || case sqlerrm when 'reason_required' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_change_departure(d, b2, h, 'Broke down'); r := r || 'small=FAIL '; exception when others then r := r || 'small=' || case sqlerrm when 'bus_too_small' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_change_departure(d, b3, h, 'Broke down'); r := r || 'foreign_bus=FAIL '; exception when others then r := r || 'foreign_bus=' || case sqlerrm when 'vehicle_not_found' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_change_departure(d, b1, h + interval '3 hours', 'Later'); r := r || 'busy=FAIL '; exception when others then r := r || 'busy=' || case sqlerrm when 'vehicle_busy' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_change_departure(d, b1, h - interval '3 days', 'Earlier'); r := r || 'past=FAIL '; exception when others then r := r || 'past=' || case sqlerrm when 'bad_time' then 'ok' else sqlerrm end || ' '; end;
  n := public.tr_change_departure(d, b1, h, 'Nothing new', p_tell => true); r := r || 'same=' || case when n = 0 and not exists (select 1 from public.tr_changes_log) then 'ok' else 'FAIL' end || ' ';
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role','authenticated')::text, true);
  begin perform public.tr_change_departure(d, b1, h + interval '1 hour', 'Staff'); r := r || 'staff=FAIL '; exception when others then r := r || 'staff=' || case sqlerrm when 'not_allowed' then 'ok' else sqlerrm end || ' '; end;
  -- ---- move the passenger from seat 30, by staff
  begin perform public.tr_move_ticket(t3, d, 2); r := r || 'taken=FAIL '; exception when others then r := r || 'taken=' || case sqlerrm when 'seat_taken' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_move_ticket(t3, d, 46); r := r || 'no_seat=FAIL '; exception when others then r := r || 'no_seat=' || case sqlerrm when 'bad_seat' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_move_ticket(t3, d3, 5); r := r || 'route=FAIL '; exception when others then r := r || 'route=' || case sqlerrm when 'wrong_route' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_move_ticket(t3, d4, 5); r := r || 'fare=FAIL '; exception when others then r := r || 'fare=' || case sqlerrm when 'fare_differs' then 'ok' else sqlerrm end || ' '; end;
  perform public.tr_move_ticket(t3, d, 3);
  r := r || 'seat=' || case when exists (select 1 from public.tr_tickets where id = t3 and seat = 3 and departure_id = d) then 'ok' else 'FAIL' end || ' ';
  perform public.tr_move_ticket(t2, d2, 7);
  r := r || 'moved=' || case when exists (select 1 from public.tr_tickets where id = t2 and seat = 7 and departure_id = d2 and fare = 80 and sold_by = ua) then 'ok' else 'FAIL' end || ' ';
  r := r || 'move_log=' || case when (select count(*) from public.tr_changes_log where kind = 'ticket' and created_by = us) = 2 and exists (select 1 from public.tr_changes_log where ticket_id = t2 and was ->> 'seat' = '2' and became ->> 'seat' = '7') then 'ok' else 'FAIL' end || ' ';
  perform public.tr_move_ticket(t2, d2, 7); r := r || 'repeat=' || case when (select count(*) from public.tr_changes_log) = 2 then 'ok' else 'FAIL' end || ' ';
  -- ---- now the small bus fits
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  n := public.tr_change_departure(d, b2, h + interval '30 minutes', 'Broke down', p_driver => dr, p_tell => true);
  select * into v from public.tr_departures where id = d;
  r := r || 'changed=' || case when v.vehicle_id = b2 and v.seats = 24 and v.driver_id = dr and v.departs_at = h + interval '30 minutes' and v.fare = 80 then 'ok' else 'FAIL' end || ' ';
  r := r || 'told=' || case when n = 2 then 'ok' else 'FAIL '||n end || ' ';
  reset role;
  r := r || 'sms=' || case when (select count(*) from public.notifications where tenant_id = ta and body like '%TEST 2%') = 2 then 'ok' else 'FAIL' end || ' ';
  set local role authenticated;
  r := r || 'log=' || case when exists (select 1 from public.tr_changes_log where kind = 'departure' and departure_id = d and reason = 'Broke down' and (was ->> 'vehicle')::uuid = b1 and became ->> 'seats' = '24') then 'ok' else 'FAIL' end || ' ';
  begin perform public.tr_sell_ticket(d, 30); r := r || 'old_seat=FAIL '; exception when others then r := r || 'old_seat=' || case sqlerrm when 'bad_seat' then 'ok' else sqlerrm end || ' '; end;
  r := r || 'code_works=' || case when public.tr_check_ticket(c, d) ->> 'result' = 'ok' then 'ok' else 'FAIL' end || ' ';
  begin perform public.tr_move_ticket(t1, d2, 9); r := r || 'used=FAIL '; exception when others then r := r || 'used=' || case sqlerrm when 'ticket_used' then 'ok' else sqlerrm end || ' '; end;
  -- ---- the bus leaves without the passenger in seat 3
  perform public.tr_set_departure_status(d, 'departed');
  begin perform public.tr_change_departure(d, b1, h, 'Too late'); r := r || 'left=FAIL '; exception when others then r := r || 'left=' || case sqlerrm when 'departure_closed' then 'ok' else sqlerrm end || ' '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role','authenticated')::text, true);
  begin perform public.tr_move_ticket(t3, d2, 3); r := r || 'missed_staff=FAIL '; exception when others then r := r || 'missed_staff=' || case sqlerrm when 'not_allowed' then 'ok' else sqlerrm end || ' '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  perform public.tr_move_ticket(t3, d2, 3); r := r || 'missed=' || case when exists (select 1 from public.tr_tickets where id = t3 and departure_id = d2) then 'ok' else 'FAIL' end || ' ';
  begin perform public.tr_move_ticket(t3, d, 3); r := r || 'back=FAIL '; exception when others then r := r || 'back=' || case sqlerrm when 'departure_closed' then 'ok' else sqlerrm end || ' '; end;
  -- ---- cash taken on the bus belongs to that bus
  t1 := public.tr_sell_ticket(d2, 20, p_channel => 'onboard');
  begin perform public.tr_change_departure(d2, b2, h + interval '3 hours', 'Broke down'); r := r || 'onboard=FAIL '; exception when others then r := r || 'onboard=' || case sqlerrm when 'onboard_sold' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_move_ticket(t1, d2, 21); r := r || 'onboard_move=FAIL '; exception when others then r := r || 'onboard_move=' || case sqlerrm when 'onboard_sold' then 'ok' else sqlerrm end || ' '; end;
  perform public.tr_void_ticket(t2, 'gave up');
  begin perform public.tr_move_ticket(t2, d2, 8); r := r || 'voided=FAIL '; exception when others then r := r || 'voided=' || case sqlerrm when 'already_voided' then 'ok' else sqlerrm end || ' '; end;
  -- ---- other company, direct writes, anon
  begin update public.tr_changes_log set reason = 'x'; get diagnostics n = row_count; r := r || 'direct=' || case when n = 0 then 'ok' else 'FAIL' end || ' '; exception when others then r := r || 'direct=ok '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  begin perform public.tr_change_departure(d2, b3, h, 'Other'); r := r || 'other=FAIL '; exception when others then r := r || 'other=' || case sqlerrm when 'departure_not_found' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_move_ticket(t3, d2, 10); r := r || 'other_ticket=FAIL '; exception when others then r := r || 'other_ticket=' || case sqlerrm when 'ticket_not_found' then 'ok' else sqlerrm end || ' '; end;
  select count(*) into n from public.tr_changes_log; r := r || 'other_log=' || case when n = 0 then 'ok' else 'FAIL' end || ' ';
  reset role; set local role anon;
  begin perform public.tr_move_ticket(t3, d2, 10); r := r || 'anon=FAIL '; exception when others then r := r || 'anon=ok '; end;
  begin perform 1 from public.tr_changes_log; r := r || 'anon_log=FAIL '; exception when others then r := r || 'anon_log=ok '; end;
  reset role;
  raise exception 'RESULTS: %', r;
end $t$;
