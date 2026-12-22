-- Run after ../20261222193000_tr_standby_check_code.sql in the same rolled-back block. Every check must say ok (8 checks).
do $t$
declare ta uuid; ua uuid := gen_random_uuid(); ro uuid; bu uuid; d uuid; t1 uuid; j jsonb; c text; r text := '';
begin
  insert into auth.users(id, aud, role, email) values (ua, 'authenticated', 'authenticated', ua || '@example.invalid');
  insert into public.tenants(name, vertical) values ('Test buses', 'transport') returning id into ta;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (ua, ta, 'Test Owner', 'owner');
  insert into public.tr_routes(tenant_id, origin, destination, fare) values (ta, 'A town', 'B town', 80) returning id into ro;
  insert into public.tr_vehicles(tenant_id, plate, seats) values (ta, 'TEST 1', 4) returning id into bu;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  d := public.tr_schedule_departure(p_route => ro, p_vehicle => bu, p_departs_at => now() + interval '3 hours');
  for i in 1..4 loop t1 := public.tr_sell_ticket(d, i); end loop;
  j := public.tr_sell_standby(d, p_name => 'First Waiting');
  r := r || 'place=' || case when j ->> 'number' = '1' then 'ok' else 'FAIL' end || ' ';
  begin perform public.tr_seat_next_standby(d, 4); r := r || 'taken=FAIL '; exception when others then r := r || 'taken=' || case sqlerrm when 'seat_taken' then 'ok' else sqlerrm end || ' '; end;
  perform public.tr_void_ticket(t1, 'changed plans');
  j := public.tr_seat_next_standby(d, 4);
  select check_code into c from public.tr_tickets where id = (j ->> 'ticket')::uuid;
  r := r || 'code=' || case when c ~ '^[23456789ACDEFHJKMNPRTWXY]{6}$' then 'ok' else 'FAIL' end || ' ';
  r := r || 'unique=' || case when (select count(distinct check_code) = count(*) from public.tr_tickets where tenant_id = ta) then 'ok' else 'FAIL' end || ' ';
  r := r || 'check=' || case when public.tr_check_ticket(c, d) ->> 'result' = 'ok' then 'ok' else 'FAIL' end || ' ';
  r := r || 'again=' || case when public.tr_check_ticket(c, d) ->> 'result' = 'already' then 'ok' else 'FAIL' end || ' ';
  begin perform public.tr_seat_next_standby(d, 4); r := r || 'nobody=FAIL '; exception when others then r := r || 'nobody=' || case sqlerrm when 'no_standby' then 'ok' else sqlerrm end || ' '; end;
  reset role; set local role anon;
  begin perform public.tr_seat_next_standby(d, 4); r := r || 'anon=FAIL '; exception when others then r := r || 'anon=ok '; end;
  reset role;
  raise exception 'RESULTS: %', r;
end $t$;
