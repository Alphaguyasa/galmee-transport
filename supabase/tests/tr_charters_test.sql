-- Run after ../20261223090000_tr_charters.sql in the same rolled-back block. Every check must say ok (36 checks).
do $t$
declare ta uuid; tb uuid; ua uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); b1 uuid; b2 uuid; bx uuid; dr uuid;
  c1 uuid; c2 uuid; c3 uuid; p1 uuid; x uuid; ref uuid := gen_random_uuid(); n int; r text := ''; v public.tr_charters%rowtype;
  h timestamptz := date_trunc('hour', now()) + interval '3 days';
begin
  insert into auth.users(id, aud, role, email) values (ua,'authenticated','authenticated',ua||'@example.invalid'),(us,'authenticated','authenticated',us||'@example.invalid'),(ub,'authenticated','authenticated',ub||'@example.invalid');
  insert into public.tenants(name, vertical) values ('Test buses A','transport') returning id into ta;
  insert into public.tenants(name, vertical) values ('Test buses B','transport') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (ua, ta, 'Test Owner','owner'),(us, ta, 'Test Staff','staff'),(ub, tb, 'Other Owner','owner');
  insert into public.tr_vehicles(tenant_id, plate, seats) values (ta,'TEST 1',45) returning id into b1;
  insert into public.tr_vehicles(tenant_id, plate, seats) values (ta,'TEST 2',24) returning id into b2;
  insert into public.tr_vehicles(tenant_id, plate, seats) values (tb,'OTHER 1',45) returning id into bx;
  insert into public.tr_drivers(tenant_id, name) values (ta,'Test Driver') returning id into dr;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);

  c1 := public.tr_save_charter('Wedding Party', '0911 000 001', 'A town', 'B town', h, h + interval '10 hours', 12000, p_client_ref => ref);
  select * into v from public.tr_charters where id = c1;
  r := r || 'quote=' || case when v.status = 'quote' and v.number = 1 and v.balance = 12000 and v.customer_phone = '0911000001' and v.created_by = ua then 'ok' else 'FAIL' end || ' ';
  x := public.tr_save_charter('Wedding Party', '0911000001', 'A town', 'B town', h, h + interval '10 hours', 12000, p_client_ref => ref);
  r := r || 'retry=' || case when x = c1 then 'ok' else 'FAIL' end || ' ';
  begin perform public.tr_save_charter('X', '0911000001', 'A town', 'B town', h, h + interval '1 hour', 1); r := r || 'name=FAIL '; exception when others then r := r || 'name=' || case sqlerrm when 'name_required' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_save_charter('Name', '12', 'A town', 'B town', h, h + interval '1 hour', 1); r := r || 'phone=FAIL '; exception when others then r := r || 'phone=' || case sqlerrm when 'bad_phone' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_save_charter('Name', '0911000001', 'A town', 'B town', h, h, 1); r := r || 'time=FAIL '; exception when others then r := r || 'time=' || case sqlerrm when 'bad_time' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_save_charter('Name', '0911000001', 'A town', 'B town', h, h + interval '1 hour', 0); r := r || 'price=FAIL '; exception when others then r := r || 'price=' || case sqlerrm when 'bad_amount' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_save_charter('Name', '0911000001', 'A town', 'B town', h, h + interval '1 hour', 5, p_vehicle => bx); r := r || 'foreign_bus=FAIL '; exception when others then r := r || 'foreign_bus=' || case sqlerrm when 'vehicle_not_found' then 'ok' else sqlerrm end || ' '; end;

  begin perform public.tr_set_charter_status(c1, 'confirmed'); r := r || 'no_bus=FAIL '; exception when others then r := r || 'no_bus=' || case sqlerrm when 'bus_required' then 'ok' else sqlerrm end || ' '; end;
  perform public.tr_save_charter('Wedding Party', '0911000001', 'A town', 'B town', h, h + interval '10 hours', 12500, p_charter => c1, p_vehicle => b1, p_driver => dr);
  p1 := public.tr_pay_charter(c1, 5000, 'telebirr', p_client_ref => ref);
  x := public.tr_pay_charter(c1, 5000, 'telebirr', p_client_ref => ref);
  select * into v from public.tr_charters where id = c1; r := r || 'deposit=' || case when v.paid_total = 5000 and v.balance = 7500 and x = p1 then 'ok' else 'FAIL' end || ' ';
  begin perform public.tr_pay_charter(c1, 7500.01); r := r || 'over=FAIL '; exception when others then r := r || 'over=' || case sqlerrm when 'overpayment' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_save_charter('Wedding Party', '0911000001', 'A town', 'B town', h, h + interval '10 hours', 4999, p_charter => c1, p_vehicle => b1); r := r || 'below_paid=FAIL '; exception when others then r := r || 'below_paid=' || case sqlerrm when 'price_below_paid' then 'ok' else sqlerrm end || ' '; end;
  perform public.tr_set_charter_status(c1, 'confirmed');
  select status into v.status from public.tr_charters where id = c1; r := r || 'confirmed=' || case when v.status = 'confirmed' then 'ok' else 'FAIL' end || ' ';

  c2 := public.tr_save_charter('Aid Office', '0911000002', 'A town', 'C town', h + interval '9 hours', h + interval '2 days', 30000, p_vehicle => b1);
  begin perform public.tr_set_charter_status(c2, 'confirmed'); r := r || 'overlap=FAIL '; exception when others then r := r || 'overlap=' || case sqlerrm when 'bus_hired' then 'ok' else sqlerrm end || ' '; end;
  perform public.tr_save_charter('Aid Office', '0911000002', 'A town', 'C town', h + interval '10 hours', h + interval '2 days', 30000, p_charter => c2, p_vehicle => b1);
  perform public.tr_set_charter_status(c2, 'confirmed'); r := r || 'touching=ok ';
  begin perform public.tr_save_charter('Aid Office', '0911000002', 'A town', 'C town', h + interval '5 hours', h + interval '2 days', 30000, p_charter => c2, p_vehicle => b1); r := r || 'move_into=FAIL '; exception when others then r := r || 'move_into=' || case sqlerrm when 'bus_hired' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_save_charter('Aid Office', '0911000002', 'A town', 'C town', h + interval '10 hours', h + interval '2 days', 30000, p_charter => c2); r := r || 'bus_off=FAIL '; exception when others then r := r || 'bus_off=' || case sqlerrm when 'bus_required' then 'ok' else sqlerrm end || ' '; end;
  perform public.tr_save_charter('Aid Office', '0911000002', 'A town', 'C town', h + interval '5 hours', h + interval '2 days', 30000, p_charter => c2, p_vehicle => b2); r := r || 'other_bus=ok ';

  -- ---- cancelling and giving money back
  begin perform public.tr_set_charter_status(c1, 'cancelled', 'Called off'); r := r || 'has_money=FAIL '; exception when others then r := r || 'has_money=' || case sqlerrm when 'charter_has_money' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_reverse_charter_payment(p1, 'x'); r := r || 'why=FAIL '; exception when others then r := r || 'why=' || case sqlerrm when 'reason_required' then 'ok' else sqlerrm end || ' '; end;
  x := public.tr_reverse_charter_payment(p1, 'Deposit given back');
  select * into v from public.tr_charters where id = c1; r := r || 'given_back=' || case when v.paid_total = 0 and exists (select 1 from public.tr_charter_payments where id = x and amount = -5000 and method = 'telebirr') then 'ok' else 'FAIL' end || ' ';
  begin perform public.tr_reverse_charter_payment(p1, 'Once more'); r := r || 'twice=FAIL '; exception when others then r := r || 'twice=' || case sqlerrm when 'already_reversed' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_reverse_charter_payment(x, 'Undo undo'); r := r || 'undo=FAIL '; exception when others then r := r || 'undo=' || case sqlerrm when 'payment_not_found' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_set_charter_status(c1, 'cancelled'); r := r || 'cancel_why=FAIL '; exception when others then r := r || 'cancel_why=' || case sqlerrm when 'reason_required' then 'ok' else sqlerrm end || ' '; end;
  perform public.tr_set_charter_status(c1, 'cancelled', 'Called off');
  begin perform public.tr_pay_charter(c1, 1); r := r || 'closed=FAIL '; exception when others then r := r || 'closed=' || case sqlerrm when 'charter_closed' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_set_charter_status(c1, 'confirmed'); r := r || 'reopen=FAIL '; exception when others then r := r || 'reopen=' || case sqlerrm when 'bad_status' then 'ok' else sqlerrm end || ' '; end;
  c3 := public.tr_save_charter('Third Party', '0911000003', 'A town', 'B town', h, h + interval '4 hours', 9000, p_vehicle => b1);
  perform public.tr_set_charter_status(c3, 'confirmed'); r := r || 'free_again=ok ';
  perform public.tr_set_charter_status(c3, 'done'); perform public.tr_pay_charter(c3, 9000);
  select * into v from public.tr_charters where id = c3; r := r || 'paid_after=' || case when v.balance = 0 and v.number = 3 then 'ok' else 'FAIL' end || ' ';

  -- ---- who sees what
  begin update public.tr_charters set price = 1; get diagnostics n = row_count; r := r || 'direct=' || case when n = 0 then 'ok' else 'FAIL' end || ' '; exception when others then r := r || 'direct=ok '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role','authenticated')::text, true);
  select count(*) into n from public.tr_charters; r := r || 'staff_names=' || case when n = 0 then 'ok' else 'FAIL' end || ' ';
  select count(*) into n from public.tr_charter_payments; r := r || 'staff_money=' || case when n = 0 then 'ok' else 'FAIL' end || ' ';
  select count(*) into n from public.tr_charter_days(h, h + interval '1 day') where vehicle_id = b2; r := r || 'staff_days=' || case when n = 1 then 'ok' else 'FAIL '||n end || ' ';
  begin perform public.tr_save_charter('Name', '0911000001', 'A town', 'B town', h, h + interval '1 hour', 5); r := r || 'staff=FAIL '; exception when others then r := r || 'staff=' || case sqlerrm when 'not_allowed' then 'ok' else sqlerrm end || ' '; end;
  begin perform public.tr_pay_charter(c2, 5); r := r || 'staff_pay=FAIL '; exception when others then r := r || 'staff_pay=' || case sqlerrm when 'not_allowed' then 'ok' else sqlerrm end || ' '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  select (select count(*) from public.tr_charters) + (select count(*) from public.tr_charter_days(h, h + interval '1 day')) into n; r := r || 'other_sees=' || case when n = 0 then 'ok' else 'FAIL' end || ' ';
  begin perform public.tr_pay_charter(c2, 5); r := r || 'other=FAIL '; exception when others then r := r || 'other=' || case sqlerrm when 'charter_not_found' then 'ok' else sqlerrm end || ' '; end;
  reset role; set local role anon;
  begin perform public.tr_charter_days(h, h + interval '1 day'); r := r || 'anon=FAIL '; exception when others then r := r || 'anon=ok '; end;
  reset role;
  raise exception 'RESULTS: %', r;
end $t$;
