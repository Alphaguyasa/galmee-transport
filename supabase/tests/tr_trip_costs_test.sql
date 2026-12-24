-- Run after ../20261223150000_tr_trip_costs.sql in the same rolled-back block. Every check must say ok (28 checks).
do $t$
declare ta uuid; tb uuid; ua uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); b1 uuid; b2 uuid; bx uuid; rt uuid; rx uuid; dep uuid; depx uuid;
  c1 uuid; c2 uuid; x uuid; ref uuid := gen_random_uuid(); n int; m numeric; r text := ''; v public.tr_trip_costs%rowtype; o jsonb; ow numeric;
  d date := (now() at time zone 'Africa/Addis_Ababa')::date;
begin
  insert into auth.users(id, aud, role, email) values (ua,'authenticated','authenticated',ua||'@example.invalid'),(us,'authenticated','authenticated',us||'@example.invalid'),(ub,'authenticated','authenticated',ub||'@example.invalid');
  insert into public.tenants(name, vertical) values ('Test buses A','transport') returning id into ta;
  insert into public.tenants(name, vertical) values ('Test buses B','transport') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (ua, ta, 'Test Owner','owner'),(us, ta, 'Test Staff','staff'),(ub, tb, 'Other Owner','owner');
  insert into public.tr_vehicles(tenant_id, plate, seats) values (ta,'TEST 1',45) returning id into b1;
  insert into public.tr_vehicles(tenant_id, plate, seats) values (ta,'TEST 2',24) returning id into b2;
  insert into public.tr_vehicles(tenant_id, plate, seats) values (tb,'OTHER 1',45) returning id into bx;
  insert into public.tr_routes(tenant_id, origin, destination, fare) values (ta,'A town','B town',300) returning id into rt;
  insert into public.tr_routes(tenant_id, origin, destination, fare) values (tb,'A town','B town',300) returning id into rx;
  insert into public.tr_departures(tenant_id, route_id, vehicle_id, departs_at, fare, seats) values (ta, rt, b1, now(), 300, 45) returning id into dep;
  insert into public.tr_departures(tenant_id, route_id, vehicle_id, departs_at, fare, seats) values (tb, rx, bx, now(), 300, 45) returning id into depx;

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role','authenticated')::text, true);
  perform public.tr_sell_ticket(dep, 3, null, null, 'cash', 'office', gen_random_uuid());
  perform public.tr_set_departure_status(dep, 'departed');
  perform public.tr_sell_ticket(dep, 1, null, null, 'cash', 'onboard', gen_random_uuid());
  perform public.tr_sell_ticket(dep, 2, null, null, 'cash', 'onboard', gen_random_uuid());

  c1 := public.tr_add_cost(d, 'toll', 150, 'onboard', p_departure => dep, p_vehicle => b2, p_client_ref => ref);
  select * into v from public.tr_trip_costs where id = c1;
  r := r || 'trip_bus=' || case when v.vehicle_id = b1 and v.created_by = us and v.tenant_id = ta then 'ok' else 'FAIL' end || ' ';
  x := public.tr_add_cost(d, 'toll', 150, 'onboard', p_departure => dep, p_client_ref => ref);
  select count(*) into n from public.tr_trip_costs; r := r || 'retry=' || case when x = c1 and n = 1 then 'ok' else 'FAIL' end || ' ';
  c2 := public.tr_add_cost(d, 'allowance', 100, 'office', p_vehicle => b1, p_note => '  Driver  ');
  select * into v from public.tr_trip_costs where id = c2; r := r || 'note=' || case when v.note = 'Driver' then 'ok' else 'FAIL' end || ' ';
  begin perform public.tr_add_cost(d, 'bribe', 5, 'office', p_vehicle => b1); r := r || 'kind=FAIL '; exception when others then r := r || 'kind=' || case sqlerrm when 'bad_kind' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_add_cost(d, 'toll', 0.001, 'office', p_vehicle => b1); r := r || 'amount=FAIL '; exception when others then r := r || 'amount=' || case sqlerrm when 'bad_amount' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_add_cost(d, 'other', 5, 'office', p_vehicle => b1, p_note => ' '); r := r || 'other_note=FAIL '; exception when others then r := r || 'other_note=' || case sqlerrm when 'note_required' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_add_cost(d + 1, 'toll', 5, 'office', p_vehicle => b1); r := r || 'tomorrow=FAIL '; exception when others then r := r || 'tomorrow=' || case sqlerrm when 'bad_day' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_add_cost(d - 2, 'toll', 5, 'office', p_vehicle => b1); r := r || 'staff_old=FAIL '; exception when others then r := r || 'staff_old=' || case sqlerrm when 'bad_day' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_add_cost(d, 'toll', 5, 'office', p_vehicle => bx); r := r || 'foreign_bus=FAIL '; exception when others then r := r || 'foreign_bus=' || case sqlerrm when 'vehicle_not_found' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_add_cost(d, 'toll', 5, 'office', p_departure => depx); r := r || 'foreign_trip=FAIL '; exception when others then r := r || 'foreign_trip=' || case sqlerrm when 'departure_not_found' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_void_cost(c1, 'Wrong'); r := r || 'staff_void=FAIL '; exception when others then r := r || 'staff_void=' || case sqlerrm when 'not_allowed' then 'ok' else sqlerrm end || ' '; end;
  begin insert into public.tr_trip_costs(tenant_id, vehicle_id, day, kind, amount, paid_from) values (ta, b1, d, 'toll', 1, 'office'); r := r || 'direct=FAIL '; exception when insufficient_privilege then r := r || 'direct=ok '; end;

  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  select expected into m from public.tr_reconcile(d) where vehicle_id = b1; r := r || 'bus_expected=' || case when m = 450 then 'ok' else 'FAIL '||coalesce(m::text,'none') end || ' ';
  select expected into m from public.tr_reconcile(d) where seller_id = us; r := r || 'seller_expected=' || case when m = 200 then 'ok' else 'FAIL '||coalesce(m::text,'none') end || ' ';
  perform public.tr_record_handover(d, 'vehicle', 450, p_vehicle => b1);
  select short into m from public.tr_reconcile(d) where vehicle_id = b1; r := r || 'settled=' || case when m = 0 then 'ok' else 'FAIL' end || ' ';
  select owed_total, extra into ow, o from public.tr_owner_summary where tenant_id = ta;
  r := r || 'summary=' || case when ow = 200 and (o->>'trip_costs')::numeric = 250 then 'ok' else 'FAIL '||coalesce(ow::text,'none') end || ' ';

  -- a bus that only had a cost has a line, below zero, and money can still be handed in for it
  perform public.tr_add_cost(d, 'repair', 700, 'onboard', p_vehicle => b2);
  select expected into m from public.tr_reconcile(d) where vehicle_id = b2; r := r || 'only_cost=' || case when m = -700 then 'ok' else 'FAIL '||coalesce(m::text,'none') end || ' ';
  perform public.tr_record_handover(d, 'vehicle', 10, p_vehicle => b2); r := r || 'below_zero=ok ';
  perform public.tr_add_cost(d, 'repair', 30, 'office', p_vehicle => b2);
  select expected into m from public.tr_reconcile(d) where seller_id = ua; r := r || 'only_office=' || case when m = -30 then 'ok' else 'FAIL '||coalesce(m::text,'none') end || ' ';
  perform public.tr_add_cost(d - 60, 'toll', 5, 'office', p_vehicle => b1); r := r || 'manager_old=ok ';
  begin perform public.tr_add_cost(d - 61, 'toll', 5, 'office', p_vehicle => b1); r := r || 'too_old=FAIL '; exception when others then r := r || 'too_old=' || case sqlerrm when 'bad_day' then 'ok' else sqlerrm end || ' '; end;

  begin perform public.tr_void_cost(c1, ' '); r := r || 'why=FAIL '; exception when others then r := r || 'why=' || case sqlerrm when 'reason_required' then 'ok' else sqlerrm end || ' '; end;
  perform public.tr_void_cost(c1, 'No receipt');
  select expected into m from public.tr_reconcile(d) where vehicle_id = b1; r := r || 'struck=' || case when m = 600 then 'ok' else 'FAIL' end || ' ';
  begin perform public.tr_void_cost(c1, 'Again'); r := r || 'twice=FAIL '; exception when others then r := r || 'twice=' || case sqlerrm when 'already_reversed' then 'ok' else sqlerrm end || ' '; end;

  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  select count(*) into n from public.tr_trip_costs; r := r || 'other_sees=' || case when n = 0 then 'ok' else 'FAIL' end || ' ';
  begin perform public.tr_void_cost(c2, 'Not mine'); r := r || 'other_void=FAIL '; exception when others then r := r || 'other_void=' || case sqlerrm when 'cost_not_found' then 'ok' else sqlerrm end || ' '; end;
  reset role; set local role anon;
  begin perform public.tr_add_cost(d, 'toll', 5, 'office', p_vehicle => b1); r := r || 'anon=FAIL '; exception when others then r := r || 'anon=ok '; end;
  begin select count(*) into n from public.tr_trip_costs; r := r || 'anon_reads=FAIL '; exception when others then r := r || 'anon_reads=ok '; end;
  reset role;
  raise exception 'RESULTS: %', r;
end $t$;
