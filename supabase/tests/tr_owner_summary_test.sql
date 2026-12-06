-- tr_owner_summary test. Run with Supabase `execute_sql` after the migration (or wrapped with it in one block);
-- it RAISES so everything rolls back. Uses the existing demo owners (no auth.users writes), adds a test route and
-- bus, and compares before/after.
do $$
declare
  tt uuid := '2593b0bd-8015-4212-a645-63c7c6549582';  -- Galmee Transport Demo
  us uuid := '8b44ffde-85fc-484b-93dd-def9908f4be7';  -- its owner
  up uuid := 'b2a3e6ed-0def-44d1-89da-37d08f451de2';  -- Galmee Pharmacy Demo owner
  rte uuid; veh uuid; dep uuid; par uuid; b record; x record; r text := '';
  today date := (now() at time zone 'Africa/Addis_Ababa')::date;
begin
  insert into public.tr_routes(tenant_id, origin, destination, fare) values (tt, 'Test A', 'Test B', 200) returning id into rte;
  insert into public.tr_vehicles(tenant_id, plate, name, seats) values (tt, 'TT-T-901', 'Test bus', 12) returning id into veh;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true);
  select * into b from public.tr_owner_summary;
  r := r || 'rows=' || (select count(*) from public.tr_owner_summary) || ' (expect 1); ';
  r := r || 'day=' || (b.day = today) || ' (expect true); ';

  dep := public.tr_schedule_departure(rte, veh, date_trunc('minute', now()) + interval '2 hours', null, 200);
  perform public.tr_sell_ticket(dep, 1, '0911000921', 'Summary Test One', 'cash');
  perform public.tr_sell_ticket(dep, 2, '0911000922', 'Summary Test Two', 'telebirr');
  par := public.tr_register_parcel(rte, 'Summary Sender', 'Summary Receiver', '0911000923', 'Box (test)', 150);
  perform public.tr_set_parcel_status(par, 'loaded', dep);
  perform public.tr_set_parcel_status(par, 'arrived');
  perform public.tr_record_handover(today, 'seller', 100, us);

  select * into x from public.tr_owner_summary;
  r := r || 'tx+' || (x.tx_count - b.tx_count) || ' sales+' || (x.sales_total - b.sales_total) || ' cash+' || (x.cash_total - b.cash_total)
       || ' credit=' || x.credit_total || ' (expect tx+3 sales+550.00 cash+350.00 credit=0.00); ';
  r := r || 'owed+' || (x.owed_total - b.owed_total) || ' attention+' || (x.attention_count - b.attention_count)
       || ' (expect owed+250.00 attention+1); ';
  r := r || 'telebirr+' || ((x.extra->>'telebirr_total')::numeric - (b.extra->>'telebirr_total')::numeric)
       || ' tickets+' || ((x.extra->>'tickets')::int - (b.extra->>'tickets')::int)
       || ' parcels+' || ((x.extra->>'parcels')::int - (b.extra->>'parcels')::int)
       || ' handed+' || ((x.extra->>'handed_in')::numeric - (b.extra->>'handed_in')::numeric)
       || ' departures+' || ((x.extra->>'departures_today')::int - (b.extra->>'departures_today')::int)
       || ' (expect telebirr+200.00 tickets+2 parcels+1 handed+100.00 departures+1); ';
  r := r || 'no names=' || (x.extra::text not like '%Summary%' and x.extra::text not like '%091100092%') || ' (expect true); ';

  perform set_config('request.jwt.claims', json_build_object('sub', up, 'role', 'authenticated')::text, true);
  r := r || 'pharmacy owner sees transport=' || (select count(*) from public.tr_owner_summary) || ' (expect 0); ';

  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin
    perform 1 from public.tr_owner_summary;
    r := r || 'anon=allowed (expect permission denied); ';
  exception when insufficient_privilege then r := r || 'anon=permission denied (expect permission denied); ';
  end;
  perform set_config('role', 'postgres', true);
  r := r || 'authenticated may write=' || (has_table_privilege('authenticated', 'public.tr_owner_summary', 'UPDATE')
       or has_table_privilege('authenticated', 'public.tr_owner_summary', 'INSERT')) || ' (expect false); ';
  raise exception 'TR_SUMMARY_TEST_RESULTS: %', r;
end $$;
