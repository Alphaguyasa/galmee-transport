-- Run after ../20261224203000_tr_corrections.sql in the same rolled-back block. Every check must say ok (26 checks).
do $t$
declare ta uuid; tb uuid; ua uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); ro uuid; b1 uuid; d uuid; t1 uuid; t2 uuid; p1 uuid; p2 uuid; r text := ''; k public.tr_tickets%rowtype; a public.tr_parcels%rowtype;
begin
  insert into auth.users(id, aud, role, email) values (ua,'authenticated','authenticated',ua||'@example.invalid'),(us,'authenticated','authenticated',us||'@example.invalid'),(ub,'authenticated','authenticated',ub||'@example.invalid');
  insert into public.tenants(name, vertical) values ('Test buses A','transport') returning id into ta;
  insert into public.tenants(name, vertical) values ('Test buses B','transport') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (ua, ta, 'Test Owner','owner'),(us, ta, 'Test Staff','staff'),(ub, tb, 'Other Owner','owner');
  insert into public.tr_routes(tenant_id, origin, destination, fare) values (ta,'A town','B town',80) returning id into ro;
  insert into public.tr_vehicles(tenant_id, plate, seats) values (ta,'TEST 1',45) returning id into b1;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  d := public.tr_schedule_departure(p_route => ro, p_vehicle => b1, p_departs_at => date_trunc('hour', now()) + interval '5 hours');
  t1 := public.tr_sell_ticket(d, 1, '0911000001', 'Abebe'); t2 := public.tr_sell_ticket(d, 2, '0911000002');
  p1 := public.tr_register_parcel(ro, 'Sender One', 'Receiver One', '0911000011', 'Phone in a box', 60, '0911000010', 2.5);
  p2 := public.tr_register_parcel(ro, 'Sender Two', 'Receiver Two', '0911000021', 'Bag of coffee', 80);
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role','authenticated')::text, true);
  -- ---- a ticket, by staff before the bus leaves
  perform public.tr_fix_ticket(t1, ' Abebe Kebede ', '0922000001'); select * into k from public.tr_tickets where id = t1;
  r := r || 'ticket=' || case when k.passenger_name = 'Abebe Kebede' and k.passenger_phone = '0922000001' and k.seat = 1 and k.fare = 80 then 'ok' else 'FAIL' end || ' ';
  r := r || 'ticket_log=' || case when (select count(*) from public.tr_corrections where ticket_id = t1 and was = jsonb_build_object('name','Abebe','phone','0911000001') and became->>'phone' = '0922000001' and created_by = us) = 1 then 'ok' else 'FAIL' end || ' ';
  perform public.tr_fix_ticket(t1, 'Abebe Kebede', '0922000001');
  r := r || 'same_again=' || case when (select count(*) from public.tr_corrections) = 1 then 'ok' else 'FAIL' end || ' ';
  begin perform public.tr_fix_ticket(t1, 'Abebe', '12'); r := r || 'phone=FAIL '; exception when others then r := r || 'phone=' || case sqlerrm when 'bad_phone' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_fix_ticket(t1, 'A', '0922000001'); r := r || 'short_name=FAIL '; exception when others then r := r || 'short_name=' || case sqlerrm when 'name_required' then 'ok' else sqlerrm end || ' '; end;
  perform public.tr_fix_ticket(t2, null, null); select * into k from public.tr_tickets where id = t2;
  r := r || 'emptied=' || case when k.passenger_name is null and k.passenger_phone is null then 'ok' else 'FAIL' end || ' ';
  -- ---- a parcel still at the counter, by staff
  perform public.tr_fix_parcel(p1, 'Sender One', 'Receiver One', '0922000011', 'Phone in a box', '0911000010', 2.5); select * into a from public.tr_parcels where id = p1;
  r := r || 'parcel=' || case when a.receiver_phone = '0922000011' and a.sender_phone = '0911000010' and a.weight_kg = 2.5 and a.fee = 60 then 'ok' else 'FAIL' end || ' ';
  r := r || 'parcel_log=' || case when (select was = '{"receiver_phone": "0911000011"}' and became = '{"receiver_phone": "0922000011"}' from public.tr_corrections where parcel_id = p1) then 'ok' else 'FAIL' end || ' ';
  perform public.tr_fix_parcel(p1, 'Sender One', 'Receiver One', '0922000011', 'Phone in a box', '0911000010', 2.5);
  r := r || 'parcel_same=' || case when (select count(*) from public.tr_corrections where parcel_id = p1) = 1 then 'ok' else 'FAIL' end || ' ';
  begin perform public.tr_fix_parcel(p1, 'Sender One', 'Receiver One', '', 'Phone in a box'); r := r || 'no_receiver_phone=FAIL '; exception when others then r := r || 'no_receiver_phone=' || case sqlerrm when 'bad_phone' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_fix_parcel(p1, ' ', 'Receiver One', '0922000011', 'Phone in a box'); r := r || 'no_name=FAIL '; exception when others then r := r || 'no_name=' || case sqlerrm when 'name_required' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_fix_parcel(p1, 'Sender One', 'Receiver One', '0922000011', ' '); r := r || 'no_words=FAIL '; exception when others then r := r || 'no_words=' || case sqlerrm when 'description_required' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_fix_parcel(p1, 'Sender One', 'Receiver One', '0922000011', 'Phone', null, -1); r := r || 'weight=FAIL '; exception when others then r := r || 'weight=' || case sqlerrm when 'bad_weight' then 'ok' else sqlerrm end || ' '; end;
  -- ---- on the bus: owner and managers only
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  perform public.tr_set_parcel_status(p1, 'loaded', d); perform public.tr_set_departure_status(d, 'boarding'); perform public.tr_set_departure_status(d, 'departed');
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role','authenticated')::text, true);
  begin perform public.tr_fix_parcel(p1, 'Sender One', 'Somebody Else', '0933000011', 'Phone in a box'); r := r || 'staff_loaded=FAIL '; exception when others then r := r || 'staff_loaded=' || case sqlerrm when 'not_allowed' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_fix_ticket(t1, 'Somebody', null); r := r || 'staff_left=FAIL '; exception when others then r := r || 'staff_left=' || case sqlerrm when 'not_allowed' then 'ok' else sqlerrm end || ' '; end;
  begin perform 1 from (select 1) q where exists (select 1) ; insert into public.tr_corrections(was, became, ticket_id) values ('{}', '{}', t1); r := r || 'direct=FAIL '; exception when others then r := r || 'direct=' || case sqlerrm when 'permission denied for table tr_corrections' then 'ok' else sqlerrm end || ' '; end;
  r := r || 'staff_reads=' || case when (select count(*) from public.tr_corrections) = 3 then 'ok' else 'FAIL' end || ' ';
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  r := r || 'other_reads=' || case when (select count(*) from public.tr_corrections) = 0 then 'ok' else 'FAIL' end || ' ';
  begin perform public.tr_fix_ticket(t1, 'Thief', null); r := r || 'other_ticket=FAIL '; exception when others then r := r || 'other_ticket=' || case sqlerrm when 'ticket_not_found' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_fix_parcel(p1, 'Thief', 'Thief', '0933000011', 'Phone'); r := r || 'other_parcel=FAIL '; exception when others then r := r || 'other_parcel=' || case sqlerrm when 'parcel_not_found' then 'ok' else sqlerrm end || ' '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  perform public.tr_fix_ticket(t1, 'Abebe K.', '0922000001'); perform public.tr_fix_parcel(p1, 'Sender One', 'Receiver Uno', '0922000011', 'Phone in a box', '0911000010', 2.5);
  r := r || 'owner_after=' || case when (select passenger_name from public.tr_tickets where id = t1) = 'Abebe K.' and (select receiver_name from public.tr_parcels where id = p1) = 'Receiver Uno' then 'ok' else 'FAIL' end || ' ';
  perform public.tr_set_parcel_status(p1, 'arrived'); perform public.tr_collect_parcel(p1, 'Receiver Uno');
  begin perform public.tr_fix_parcel(p1, 'Sender One', 'Receiver One', '0922000011', 'Phone in a box'); r := r || 'handed_out=FAIL '; exception when others then r := r || 'handed_out=' || case sqlerrm when 'bad_status' then 'ok' else sqlerrm end || ' '; end;
  perform public.tr_set_parcel_status(p2, 'cancelled');
  begin perform public.tr_fix_parcel(p2, 'Sender Two', 'Receiver Two', '0911000021', 'Bag'); r := r || 'cancelled=FAIL '; exception when others then r := r || 'cancelled=' || case sqlerrm when 'bad_status' then 'ok' else sqlerrm end || ' '; end;
  perform public.tr_void_ticket(t2, 'Not travelling');
  begin perform public.tr_fix_ticket(t2, 'Late', null); r := r || 'voided=FAIL '; exception when others then r := r || 'voided=' || case sqlerrm when 'already_voided' then 'ok' else sqlerrm end || ' '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role','authenticated')::text, true);
  r := r || 'log_all=' || case when (select count(*) from public.tr_corrections) = 5 then 'ok' else 'FAIL' end || ' ';
  set local role anon; perform set_config('request.jwt.claims', '{}', true);
  begin perform public.tr_fix_ticket(t1, 'Anon', null); r := r || 'anon=FAIL '; exception when others then r := r || 'anon=' || case sqlerrm when 'permission denied for function tr_fix_ticket' then 'ok' else sqlerrm end || ' '; end;
  reset role;
  raise exception 'RESULTS: %', r;
end $t$;
