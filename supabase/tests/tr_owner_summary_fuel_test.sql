-- tr_owner_summary (standby + fuel) test. Run AFTER the migration (or in one rolled-back block with it); it RAISES so everything rolls back.
do $t$
declare ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); ta uuid; tb uuid; ra uuid; va uuid; vb uuid; d uuid; s jsonb; b record; x record; r text := ''; msg text;
  today date := (now() at time zone 'Africa/Addis_Ababa')::date;
begin
  insert into auth.users(id, aud, role, email) values (ua,'authenticated','authenticated','tr-os-a@test.invalid'),(ub,'authenticated','authenticated','tr-os-b@test.invalid');
  insert into public.tenants(name, vertical) values ('OS A','transport') returning id into ta;
  insert into public.tenants(name, vertical) values ('OS B','transport') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (ua, ta, 'A owner','owner'), (ub, tb, 'B owner','owner');
  insert into public.tr_routes(tenant_id, origin, destination, fare) values (ta, 'Test A', 'Test B', 200) returning id into ra;
  insert into public.tr_vehicles(tenant_id, plate, name, seats) values (ta, 'TT-OS-1', 'Four seats', 4) returning id into va;
  insert into public.tr_vehicles(tenant_id, plate, name, seats) values (ta, 'TT-OS-2', 'Other', 4) returning id into vb;
  -- Six earlier fills of the first bus, 10 L a day each.
  insert into public.tr_fuel_logs(tenant_id, bus_id, litres, cost, filled_on, created_by, created_at)
    select ta, va, 20, 2000, today - 2 * g, ua, now() - make_interval(days => 2 * g) from generate_series(1, 6) g;
  perform set_config('role','authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  select * into b from public.tr_owner_summary;
  r := 'empty=' || b.tx_count || '/' || b.sales_total || '/' || (b.extra->>'fuel_fills') || '/' || (b.extra->>'fuel_flagged_buses');
  d := public.tr_schedule_departure(ra, va, date_trunc('minute', now()) + interval '2 hours', null, 200);
  perform public.tr_sell_ticket(d, 1, null, null, 'cash'); perform public.tr_sell_ticket(d, 2, null, null, 'cash'); perform public.tr_sell_ticket(d, 3, null, null, 'cash'); perform public.tr_sell_ticket(d, 4, null, null, 'cash');
  s := public.tr_sell_standby(d, null, null, 'cash');
  perform public.tr_sell_standby(d, null, null, 'telebirr');
  select * into x from public.tr_owner_summary;
  r := r || ' waiting=' || x.tx_count || '/' || x.sales_total || '/' || x.cash_total || '/' || x.owed_total || '/' || (x.extra->>'telebirr_total') || '/' || (x.extra->>'standby_waiting');
  perform public.tr_refund_standby((s->>'id')::uuid, 'test');
  select * into x from public.tr_owner_summary;
  r := r || ' refunded=' || x.tx_count || '/' || x.sales_total || '/' || x.cash_total || '/' || (x.extra->>'standby_waiting');
  perform public.tr_log_fuel(vb, 40, 4000);
  select * into x from public.tr_owner_summary;
  r := r || ' fuel=' || (x.extra->>'fuel_fills') || '/' || (x.extra->>'fuel_litres') || '/' || (x.extra->>'fuel_total') || '/' || (x.extra->>'fuel_flagged');
  perform public.tr_log_fuel(va, 60, 6000);
  select * into x from public.tr_owner_summary;
  r := r || ' flagged=' || (x.extra->>'fuel_fills') || '/' || (x.extra->>'fuel_flagged') || '/' || (x.extra->>'fuel_flagged_buses') || ' sales_same=' || (x.sales_total = 1000);
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  select * into x from public.tr_owner_summary;
  r := r || ' other=' || (select count(*) from public.tr_owner_summary) || '/' || (x.extra->>'fuel_fills') || '/' || (x.tenant_id = tb);
  perform set_config('role','anon', true); perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin perform 1 from public.tr_owner_summary; msg := 'allowed'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || ' anon=' || msg;
  perform set_config('role','postgres', true);
  r := r || ' writable=' || has_table_privilege('authenticated','public.tr_owner_summary','UPDATE') || ' service=' || has_table_privilege('service_role','public.tr_owner_summary','SELECT');
  perform set_config('role','service_role', true);
  select * into x from public.tr_owner_summary where tenant_id = ta;
  r := r || ' as_bot=' || (x.extra->>'fuel_flagged') || '/' || x.sales_total;
  raise exception 'RESULTS: %', r;
end $t$;
