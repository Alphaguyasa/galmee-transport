-- Run after pending/20261214005000_tr_ticket_check.sql (same rolled-back block).
-- Expected: RESULTS: code_format=true codes_unique=true sms_has_code=true old_ticket_code=null ok=ok:1 replay=ok
--   already=already wrong=wrong_departure forged=not_found typed=ok:2 manifest=3 future=out_of_window
--   summary={"sold": 3, "checked": 2, "unchecked_seats": [3]} voided=not_found other_check=departure_not_found
--   other_manifest=departure_not_found anon=denied
do $t$
declare ta uuid; tb uuid; uo uuid; ub uuid; rt uuid; vh uuid; d_now uuid; d_yday uuid; d_week uuid;
  t1 uuid; t2 uuid; t3 uuid; ty uuid; c1 text; c2 text; cy text; r text := ''; j jsonb; ref1 uuid := gen_random_uuid(); n int; s text;
begin
  select id into ta from public.tenants where name = 'Galmee Transport Demo';
  select user_id into uo from public.profiles where tenant_id = ta and role = 'owner' limit 1;
  select p.tenant_id, p.user_id into tb, ub from public.profiles p where p.tenant_id <> ta and p.role = 'owner' limit 1;
  insert into public.tr_routes(tenant_id, origin, destination, fare) values (ta, 'Check Test A', 'Check Test B', 300) returning id into rt;
  insert into public.tr_vehicles(tenant_id, plate, name, seats) values (ta, 'CHECK-TEST-1', 'Check bus', 30) returning id into vh;
  insert into public.tr_departures(tenant_id, route_id, vehicle_id, departs_at, fare, seats) values (ta, rt, vh, now() + interval '2 hours', 300, 30) returning id into d_now;
  insert into public.tr_departures(tenant_id, route_id, vehicle_id, departs_at, fare, seats) values (ta, rt, vh, now() - interval '20 hours', 300, 30) returning id into d_yday;
  insert into public.tr_departures(tenant_id, route_id, vehicle_id, departs_at, fare, seats) values (ta, rt, vh, now() + interval '7 days', 300, 30) returning id into d_week;
  insert into public.tr_tickets(tenant_id, departure_id, seat, fare, sold_by) values (ta, d_week, 9, 300, uo);

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
  t1 := public.tr_sell_ticket(d_now, 1, '0911223344', 'Chaltu Bekele');
  t2 := public.tr_sell_ticket(d_now, 2);
  t3 := public.tr_sell_ticket(d_now, 3);
  ty := public.tr_sell_ticket(d_yday, 1);
  select check_code into c1 from public.tr_tickets where id = t1;
  select check_code into c2 from public.tr_tickets where id = t2;
  select check_code into cy from public.tr_tickets where id = ty;
  r := r || 'code_format=' || (c1 ~ '^[23456789ACDEFHJKMNPRTWXY]{6}$') || ' ';
  select count(distinct check_code) = 4 into s from public.tr_tickets where id in (t1, t2, t3, ty);
  r := r || 'codes_unique=' || s || ' ';
  reset role;
  r := r || 'sms_has_code=' || exists (select 1 from public.notifications where tenant_id = ta and to_addr = '0911223344' and body like '%' || c1 || '%') || ' ';
  r := r || 'old_ticket_code=' || coalesce((select check_code from public.tr_tickets where departure_id = d_week and seat = 9), 'null') || ' ';
  set local role authenticated;

  j := public.tr_check_ticket(c1, d_now, ref1);
  r := r || 'ok=' || (j->>'result') || ':' || (j->>'seat') || ' ';
  j := public.tr_check_ticket(c1, d_now, ref1);
  r := r || 'replay=' || (j->>'result') || ' ';
  j := public.tr_check_ticket(c1, d_now, gen_random_uuid());
  r := r || 'already=' || (j->>'result') || ' ';
  j := public.tr_check_ticket(cy, d_now, gen_random_uuid());
  r := r || 'wrong=' || (j->>'result') || ' ';
  j := public.tr_check_ticket('ZZZZZZ', d_now, gen_random_uuid());
  r := r || 'forged=' || (j->>'result') || ' ';
  j := public.tr_check_ticket(lower(substr(c2, 1, 3)) || ' ' || lower(substr(c2, 4)), d_now, gen_random_uuid());
  r := r || 'typed=' || (j->>'result') || ':' || (j->>'seat') || ' ';
  select count(*) into n from public.tr_departure_manifest(d_now);
  r := r || 'manifest=' || n || ' ';
  begin perform * from public.tr_departure_manifest(d_week); r := r || 'future=FAIL ';
  exception when others then r := r || 'future=' || sqlerrm || ' '; end;
  r := r || 'summary=' || public.tr_check_summary(d_now)::text || ' ';
  perform public.tr_void_ticket(t3, 'test void');
  j := public.tr_check_ticket((select check_code from public.tr_tickets where id = t3), d_now, gen_random_uuid());
  r := r || 'voided=' || (j->>'result') || ' ';
  reset role;

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  begin perform public.tr_check_ticket(c2, d_now, gen_random_uuid()); r := r || 'other_check=FAIL ';
  exception when others then r := r || 'other_check=' || sqlerrm || ' '; end;
  begin perform * from public.tr_departure_manifest(d_now); r := r || 'other_manifest=FAIL ';
  exception when others then r := r || 'other_manifest=' || sqlerrm || ' '; end;
  reset role;

  set local role anon;
  begin perform public.tr_check_ticket(c2, d_now, null); r := r || 'anon=FAIL';
  exception when insufficient_privilege then r := r || 'anon=denied'; end;
  reset role;
  raise exception 'RESULTS: %', r;
end $t$;
