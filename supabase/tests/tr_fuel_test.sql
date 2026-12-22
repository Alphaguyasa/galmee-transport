-- Run after pending/20261214004000_tr_fuel.sql (same rolled-back block).
-- Expected: RESULTS: first_rate=null min5=false steady=false flag=true median=20.00 rate=26.00 kind=l100
--   backwards=odo_backwards replay=same lpd=30.00 lpd_no_km=true stats_flag=true stats_median=20 stats_fills=7
--   bad_day=bad_day too_many_litres=check fix=ok fix_late=too_late staff_fix=denied direct_insert=denied
--   other_sees=0 other_logs_ours=bus_not_found anon=denied
do $t$
declare ta uuid; tb uuid; uo uuid; ub uuid; bus_a uuid; bus_b uuid; r text := ''; j jsonb; ref uuid := gen_random_uuid(); id1 uuid; n int;
  s text; b boolean; d date := (now() at time zone 'Africa/Addis_Ababa')::date;
begin
  select id into ta from public.tenants where name in ('Galmee Transport Demo', 'Galmee Garage Demo') order by name desc limit 1;
  select user_id into uo from public.profiles where tenant_id = ta and role = 'owner' limit 1;
  select p.tenant_id, p.user_id into tb, ub from public.profiles p where p.tenant_id <> ta and p.role = 'owner' limit 1;
  insert into public.tr_vehicles(tenant_id, plate, name, seats) values (ta, 'FUEL-TEST-A', 'Test A', 60) returning id into bus_a;
  insert into public.tr_vehicles(tenant_id, plate, name, seats) values (ta, 'FUEL-TEST-B', 'Test B', 12) returning id into bus_b;

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
  j := public.tr_log_fuel(bus_a, 100, 9000, 10000, d - 6);
  r := r || 'first_rate=' || coalesce(j->>'this_rate', 'null') || ' ';
  perform public.tr_log_fuel(bus_a, 100, 9000, 10500, d - 5);
  perform public.tr_log_fuel(bus_a, 100, 9000, 11000, d - 4);
  perform public.tr_log_fuel(bus_a, 100, 9000, 11500, d - 3);
  j := public.tr_log_fuel(bus_a, 140, 12600, 12000, d - 2);
  r := r || 'min5=' || (j->>'flagged') || ' ';
  j := public.tr_log_fuel(bus_a, 100, 9000, 12500, d - 1);
  r := r || 'steady=' || (j->>'flagged') || ' ';
  j := public.tr_log_fuel(bus_a, 130, 11700, 13000, d, 'Total Shashamane', null, ref);
  r := r || 'flag=' || (j->>'flagged') || ' median=' || (j->>'median') || ' rate=' || (j->>'this_rate') || ' kind=' || (j->>'rate_kind') || ' ';
  id1 := (j->>'id')::uuid;
  begin perform public.tr_log_fuel(bus_a, 50, 4500, 12000, d); r := r || 'backwards=FAIL ';
  exception when others then r := r || 'backwards=' || sqlerrm || ' '; end;
  j := public.tr_log_fuel(bus_a, 130, 11700, 13000, d, null, null, ref);
  r := r || 'replay=' || case when (j->>'id')::uuid = id1 then 'same' else 'FAIL' end || ' ';

  perform public.tr_log_fuel(bus_b, 50, 4500, null, d - 2);
  perform public.tr_log_fuel(bus_b, 60, 5400, null, d);
  select litres_per_day::text, litres_per_100km is null into s, b from public.tr_fuel_intervals where bus_id = bus_b order by filled_on desc limit 1;
  r := r || 'lpd=' || s || ' lpd_no_km=' || b || ' ';

  select last_flagged::text || ' stats_median=' || median_l100_30d::text || ' stats_fills=' || fills_30d into s from public.tr_fuel_stats where bus_id = bus_a;
  r := r || 'stats_flag=' || s || ' ';

  begin perform public.tr_log_fuel(bus_a, 50, 4500, null, d + 1); r := r || 'bad_day=FAIL ';
  exception when others then r := r || 'bad_day=' || sqlerrm || ' '; end;
  begin perform public.tr_log_fuel(bus_a, 700, 63000, null, d); r := r || 'too_many_litres=FAIL ';
  exception when check_violation then r := r || 'too_many_litres=check '; end;

  perform public.tr_fix_fuel(id1, 128, 11520, 13000, 'Total Shashamane', 'receipt re-read');
  select count(*) into n from public.tr_fuel_logs where id = id1 and litres = 128 and updated_by = uo and updated_at is not null;
  r := r || 'fix=' || case when n = 1 then 'ok' else 'FAIL' end || ' ';
  reset role;
  update public.tr_fuel_logs set created_at = created_at - interval '1 day' where id = id1;
  set local role authenticated;
  begin perform public.tr_fix_fuel(id1, 120, 10800, 13000); r := r || 'fix_late=FAIL ';
  exception when others then r := r || 'fix_late=' || sqlerrm || ' '; end;
  reset role;

  update public.profiles set role = 'staff' where user_id = uo and tenant_id = ta;
  set local role authenticated;
  begin perform public.tr_fix_fuel(id1, 120, 10800, 13000); r := r || 'staff_fix=FAIL ';
  exception when insufficient_privilege then r := r || 'staff_fix=denied '; end;
  begin insert into public.tr_fuel_logs(bus_id, litres, cost) values (bus_a, 10, 900); r := r || 'direct_insert=FAIL ';
  exception when insufficient_privilege then r := r || 'direct_insert=denied '; end;
  reset role;
  update public.profiles set role = 'owner' where user_id = uo and tenant_id = ta;

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  select count(*) into n from public.tr_fuel_logs;
  r := r || 'other_sees=' || n || ' ';
  begin perform public.tr_log_fuel(bus_a, 50, 4500, 14000, d); r := r || 'other_logs_ours=FAIL ';
  exception when others then r := r || 'other_logs_ours=' || sqlerrm || ' '; end;
  reset role;

  set local role anon;
  begin perform public.tr_log_fuel(bus_a, 50, 4500, 14000, d); r := r || 'anon=FAIL';
  exception when insufficient_privilege then r := r || 'anon=denied'; end;
  reset role;
  raise exception 'RESULTS: %', r;
end $t$;
