-- Run after ../migrations/20261227154434_tr_cancel_parcels.sql in the same rolled-back block. Every check must say ok (11 checks).
do $t$
declare ta uuid; tb uuid; ua uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); ro uuid; b1 uuid; b2 uuid; d1 uuid; d2 uuid; p1 uuid; p2 uuid; p3 uuid; tk uuid; n0 int; r text := ''; a public.tr_parcels%rowtype;
begin
  insert into auth.users(id, aud, role, email) values (ua,'authenticated','authenticated',ua||'@example.invalid'),(us,'authenticated','authenticated',us||'@example.invalid'),(ub,'authenticated','authenticated',ub||'@example.invalid');
  insert into public.tenants(name, vertical) values ('Test buses A','transport') returning id into ta;
  insert into public.tenants(name, vertical) values ('Test buses B','transport') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (ua, ta, 'Test Owner','owner'),(us, ta, 'Test Staff','staff'),(ub, tb, 'Other Owner','owner');
  insert into public.tr_routes(tenant_id, origin, destination, fare) values (ta,'A town','B town',80) returning id into ro;
  insert into public.tr_vehicles(tenant_id, plate, seats) values (ta,'TEST 1',45) returning id into b1;
  insert into public.tr_vehicles(tenant_id, plate, seats) values (ta,'TEST 2',45) returning id into b2;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  d1 := public.tr_schedule_departure(p_route => ro, p_vehicle => b1, p_departs_at => date_trunc('hour', now()) + interval '5 hours');
  d2 := public.tr_schedule_departure(p_route => ro, p_vehicle => b2, p_departs_at => date_trunc('hour', now()) + interval '6 hours');
  p1 := public.tr_register_parcel(ro, 'Sender One', 'Receiver One', '0911000011', 'Phone in a box', 60);
  p2 := public.tr_register_parcel(ro, 'Sender Two', 'Receiver Two', '0911000021', 'Bag of coffee', 80);
  p3 := public.tr_register_parcel(ro, 'Sender Three', 'Receiver Three', '0911000031', 'Shoes', 40);
  perform public.tr_set_parcel_status(p1, 'loaded', d1); perform public.tr_set_parcel_status(p2, 'loaded', d2); perform public.tr_set_parcel_status(p3, 'loaded', d1);
  perform public.tr_set_parcel_status(p3, 'cancelled');
  tk := public.tr_sell_ticket(d1, 1);
  -- ---- what was refused stays refused, and changes no parcel
  begin perform public.tr_set_departure_status(d1, 'cancelled'); r := r || 'tickets=FAIL '; exception when others then r := r || 'tickets=' || case sqlerrm when 'departure_has_tickets' then 'ok' else sqlerrm end || ' '; end;
  r := r || 'untouched=' || case when (select status from public.tr_parcels where id = p1) = 'loaded' then 'ok' else 'FAIL' end || ' ';
  perform public.tr_void_ticket(tk, 'Not travelling');
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role','authenticated')::text, true);
  begin perform public.tr_set_departure_status(d1, 'cancelled'); r := r || 'staff=FAIL '; exception when others then r := r || 'staff=' || case sqlerrm when 'not_allowed' then 'ok' else sqlerrm end || ' '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  begin perform public.tr_set_departure_status(d1, 'cancelled'); r := r || 'other=FAIL '; exception when others then r := r || 'other=' || case sqlerrm when 'departure_not_found' then 'ok' else sqlerrm end || ' '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  reset role; select count(*) into n0 from public.notifications where tenant_id = ta; set local role authenticated;
  -- ---- cancelled: the parcel is at the counter again
  perform public.tr_set_departure_status(d1, 'cancelled'); select * into a from public.tr_parcels where id = p1;
  r := r || 'back=' || case when a.status = 'received' and a.departure_id is null and a.loaded_at is null and a.fee = 60 then 'ok' else 'FAIL' end || ' ';
  r := r || 'other_bus=' || case when (select status = 'loaded' and departure_id = d2 from public.tr_parcels where id = p2) then 'ok' else 'FAIL' end || ' ';
  r := r || 'cancelled_parcel=' || case when (select status from public.tr_parcels where id = p3) = 'cancelled' then 'ok' else 'FAIL' end || ' ';
  reset role; r := r || 'nobody_told=' || case when (select count(*) from public.notifications where tenant_id = ta) = n0 then 'ok' else 'FAIL' end || ' '; set local role authenticated;
  -- ---- and goes with the next one
  perform public.tr_set_parcel_status(p1, 'loaded', d2);
  r := r || 'next_bus=' || case when (select status = 'loaded' and departure_id = d2 from public.tr_parcels where id = p1) then 'ok' else 'FAIL' end || ' ';
  perform public.tr_set_departure_status(d2, 'departed'); perform public.tr_set_departure_status(d2, 'arrived');
  r := r || 'arrived=' || case when (select count(*) from public.tr_parcels where id in (p1, p2) and status = 'arrived') = 2 then 'ok' else 'FAIL' end || ' ';
  reset role; r := r || 'receivers_told=' || case when (select count(*) from public.notifications where tenant_id = ta) = n0 + 2 then 'ok' else 'FAIL' end || ' ';
  raise exception 'RESULTS: %', r;
end $t$;
