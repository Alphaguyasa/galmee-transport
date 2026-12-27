-- tr_ticket_bot test. It RAISES so everything rolls back.
do $$
declare r text := ''; t uuid; own uuid := gen_random_uuid(); ro uuid; v uuid; d uuid; k uuid; j jsonb; m text;
begin
  insert into auth.users(id, aud, role, email) values (own,'authenticated','authenticated','tb-o@test.invalid');
  insert into public.tenants(name, vertical, default_lang, phone) values ('TB Bus','transport','om','0911000009') returning id into t;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (own,t,'o','staff');
  insert into public.tr_routes(tenant_id, origin, destination, fare) values (t,'Adama','Jimma',300) returning id into ro;
  insert into public.tr_vehicles(tenant_id, plate, seats) values (t,'3-A1',40) returning id into v;
  insert into public.tr_departures(tenant_id, route_id, vehicle_id, departs_at, fare, seats) values (t,ro,v,((current_date + 1) + time '06:30') at time zone 'Africa/Addis_Ababa',300,40) returning id into d;
  update public.bot_settings set bot_username = 'test_galmee_bot' where id; insert into public.bot_settings(id, bot_username) values (true, 'test_galmee_bot') on conflict (id) do nothing;
  perform set_config('request.jwt.claims', json_build_object('sub', own, 'role','authenticated')::text, true); set local role authenticated;
  k := public.tr_sell_ticket(d, 7, '0911223344', 'Hana Secret', 'cash', 'office', gen_random_uuid());
  r := r || 'name of the bot=' || public.tr_bot_name() || ' (expect test_galmee_bot); ';
  begin perform public.tr_bot_ticket(k); m := 'yes'; exception when insufficient_privilege then m := 'denied'; end; r := r || 'people of the app read it=' || m || ' (expect denied); ';
  reset role; set local role service_role; j := public.tr_bot_ticket(k); reset role;
  r := r || 'ticket=' || (j->>'business') || '/' || (j->>'lang') || '/' || (j->>'origin') || '/' || (j->>'time') || '/' || (j->>'bus') || '/' || (j->>'seat') || '/' || (j->>'status') || ' (expect TB Bus/om/Adama/06:30/3-A1/7/ok); ';
  r := r || 'code=' || (j->>'code' = (select check_code from public.tr_tickets where id = k)) || ' (expect true); ';
  r := r || 'no name, no phone of the passenger=' || (j::text !~ '(Hana|Secret|0911223344)') || ' (expect true); ';
  r := r || 'another id=' || coalesce(public.tr_bot_ticket(gen_random_uuid())::text, 'null') || ' (expect null); ';
  update public.tr_departures set status = 'cancelled' where id = d; r := r || 'cancelled bus=' || (public.tr_bot_ticket(k)->>'status') || ' (expect cancelled); ';
  update public.tr_departures set status = 'scheduled', departs_at = departs_at - interval '9 days' where id = d; r := r || 'long over=' || (public.tr_bot_ticket(k)->>'status') || ' (expect over); ';
  update public.tr_tickets set voided_at = now(), voided_by = own, void_reason = 'wrong day' where id = k; r := r || 'taken back=' || (public.tr_bot_ticket(k)->>'status') || ' (expect void); ';
  r := r || 'without a login=' || has_function_privilege('anon','public.tr_bot_ticket(uuid)','execute') || '/' || has_function_privilege('anon','public.tr_bot_name()','execute') || ' (expect false/false); ';
  raise exception 'RESULTS: %', r;
end $$;
