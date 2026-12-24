-- Run after ../20261224100000_tr_papers.sql in the same rolled-back block. Every check must say ok (20 checks).
do $t$
declare ta uuid; tb uuid; ua uuid := gen_random_uuid(); us uuid := gen_random_uuid(); um uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); b1 uuid; bx uuid; d1 uuid; p1 uuid; p2 uuid; n int; r text := ''; v public.tr_papers%rowtype;
  d date := (now() at time zone 'Africa/Addis_Ababa')::date;
begin
  insert into auth.users(id, aud, role, email) select u,'authenticated','authenticated',u||'@example.invalid' from unnest(array[ua,us,um,ub]) u;
  insert into public.tenants(name, vertical) values ('Test buses A','transport') returning id into ta;
  insert into public.tenants(name, vertical) values ('Test buses B','transport') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (ua, ta, 'Test Owner','owner'),(um, ta, 'Test Manager','manager'),(us, ta, 'Test Staff','staff'),(ub, tb, 'Other Owner','owner');
  insert into public.tr_vehicles(tenant_id, plate, seats) values (ta,'TEST 1',45) returning id into b1;
  insert into public.tr_vehicles(tenant_id, plate, seats) values (tb,'OTHER 1',45) returning id into bx;
  insert into public.tr_drivers(tenant_id, name) values (ta,'Test Driver') returning id into d1;

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', um, 'role','authenticated')::text, true);
  insert into public.tr_papers(vehicle_id, kind, number, expires_on) values (b1, 'insurance', 'P-1', d + 20) returning id into p1;
  select * into v from public.tr_papers where id = p1;
  r := r || 'manager_adds=' || case when v.tenant_id = ta and v.created_by = um and v.active then 'ok' else 'FAIL' end || ' ';
  insert into public.tr_papers(driver_id, kind, expires_on) values (d1, 'licence', d - 3) returning id into p2; r := r || 'expired_ok=ok ';
  insert into public.tr_papers(driver_id, kind, label, expires_on) values (d1, 'other', 'Health card', d + 90); r := r || 'other=ok ';
  begin insert into public.tr_papers(vehicle_id, kind, expires_on) values (b1, 'insurance', d); r := r || 'twice=FAIL '; exception when unique_violation then r := r || 'twice=ok '; end;
  begin insert into public.tr_papers(driver_id, kind, label, expires_on) values (d1, 'other', ' health CARD ', d); r := r || 'twice_label=FAIL '; exception when unique_violation then r := r || 'twice_label=ok '; end;
  begin insert into public.tr_papers(vehicle_id, kind, expires_on) values (b1, 'licence', d); r := r || 'bus_licence=FAIL '; exception when check_violation then r := r || 'bus_licence=ok '; end;
  begin insert into public.tr_papers(driver_id, kind, expires_on) values (d1, 'insurance', d); r := r || 'driver_insurance=FAIL '; exception when check_violation then r := r || 'driver_insurance=ok '; end;
  begin insert into public.tr_papers(vehicle_id, driver_id, kind, label, expires_on) values (b1, d1, 'other', 'Both', d); r := r || 'both=FAIL '; exception when check_violation then r := r || 'both=ok '; end;
  begin insert into public.tr_papers(vehicle_id, kind, expires_on) values (b1, 'other', d); r := r || 'no_label=FAIL '; exception when check_violation then r := r || 'no_label=ok '; end;
  begin insert into public.tr_papers(vehicle_id, kind, expires_on) values (bx, 'insurance', d); r := r || 'foreign_bus=FAIL '; exception when foreign_key_violation then r := r || 'foreign_bus=ok '; end;
  begin insert into public.tr_papers(tenant_id, vehicle_id, kind, expires_on) values (tb, bx, 'insurance', d); r := r || 'foreign_tenant=FAIL '; exception when insufficient_privilege then r := r || 'foreign_tenant=ok '; end;
  update public.tr_papers set expires_on = d + 365 where id = p1; select * into v from public.tr_papers where id = p1; r := r || 'renew=' || case when v.expires_on = d + 365 then 'ok' else 'FAIL' end || ' ';
  begin update public.tr_papers set vehicle_id = null where id = p1; r := r || 'move=FAIL '; exception when insufficient_privilege then r := r || 'move=ok '; end;
  begin delete from public.tr_papers where id = p1; r := r || 'delete=FAIL '; exception when insufficient_privilege then r := r || 'delete=ok '; end;
  update public.tr_papers set active = false where id = p1;
  insert into public.tr_papers(vehicle_id, kind, expires_on) values (b1, 'insurance', d + 400); r := r || 'again_after_off=ok ';

  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role','authenticated')::text, true);
  select count(*) into n from public.tr_papers; r := r || 'staff_sees=' || case when n = 0 then 'ok' else 'FAIL' end || ' ';
  begin insert into public.tr_papers(vehicle_id, kind, expires_on) values (b1, 'permit', d); r := r || 'staff_adds=FAIL '; exception when insufficient_privilege then r := r || 'staff_adds=ok '; end;
  update public.tr_papers set expires_on = d + 999 where id = p2; get diagnostics n = row_count; r := r || 'staff_edits=' || case when n = 0 then 'ok' else 'FAIL' end || ' ';

  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  select count(*) into n from public.tr_papers; r := r || 'other_company=' || case when n = 0 then 'ok' else 'FAIL' end || ' ';
  set local role anon;
  begin select count(*) into n from public.tr_papers; r := r || 'anon=FAIL '; exception when insufficient_privilege then r := r || 'anon=ok '; end;
  raise exception 'RESULTS: %', r;
end $t$;
