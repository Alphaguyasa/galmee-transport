-- Run after ../migrations/20261228061048_tr_late_returns.sql in the same rolled-back block. Every line is "name=got (expect want)".
do $t$
declare
  ta uuid; tb uuid; ua uuid := gen_random_uuid(); um uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ub uuid := gen_random_uuid();
  bus uuid; rt uuid; dep uuid; k1 uuid; k2 uuid; k3 uuid; k4 uuid; k5 uuid; k6 uuid; p1 uuid; p2 uuid; p3 uuid; s1 uuid; s2 uuid; n int; m numeric; o jsonb; x text; r text := '';
  d date := (now() at time zone 'Africa/Addis_Ababa')::date; y timestamptz := ((now() at time zone 'Africa/Addis_Ababa')::date - 1 + time '10:00') at time zone 'Africa/Addis_Ababa';
begin
  insert into auth.users(id, aud, role, email) select u, 'authenticated', 'authenticated', u || '@example.invalid' from unnest(array[ua, um, us, ub]) u;
  insert into public.tenants(name, vertical) values ('Test buses A','transport') returning id into ta;
  insert into public.tenants(name, vertical) values ('Test buses B','transport') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (ua, ta, 'Test Owner','owner'),(um, ta, 'Test Manager','manager'),(us, ta, 'Test Staff','staff'),(ub, tb, 'Other Owner','owner');
  insert into public.tr_vehicles(tenant_id, plate, seats) values (ta,'TEST 1',45) returning id into bus;
  insert into public.tr_routes(tenant_id, origin, destination, fare) values (ta,'A town','B town',300) returning id into rt;
  insert into public.tr_departures(tenant_id, route_id, vehicle_id, departs_at, fare, seats) values (ta, rt, bus, now(), 300, 45) returning id into dep;
  -- yesterday, all by the staff member: 4 office tickets (one by Telebirr), 1 on the bus, 3 parcels, 2 standby places
  insert into public.tr_tickets(tenant_id, departure_id, seat, fare, method, channel, sold_by, sold_at) values (ta, dep, 1, 300, 'cash', 'office', us, y) returning id into k1;
  insert into public.tr_tickets(tenant_id, departure_id, seat, fare, method, channel, sold_by, sold_at) values (ta, dep, 2, 300, 'cash', 'office', us, y) returning id into k2;
  insert into public.tr_tickets(tenant_id, departure_id, seat, fare, method, channel, sold_by, sold_at) values (ta, dep, 3, 300, 'telebirr', 'office', us, y) returning id into k3;
  insert into public.tr_tickets(tenant_id, departure_id, seat, fare, method, channel, sold_by, sold_at) values (ta, dep, 4, 300, 'cash', 'onboard', us, y) returning id into k4;
  -- voided yesterday already: not a sale of yesterday
  insert into public.tr_tickets(tenant_id, departure_id, seat, fare, method, channel, sold_by, sold_at, voided_at, voided_by, void_reason) values (ta, dep, 5, 300, 'cash', 'office', us, y, y + interval '1 hour', um, 'Same day');
  insert into public.tr_parcels(tenant_id, waybill_no, route_id, sender_name, receiver_name, receiver_phone, description, fee, received_by, sold_at) values (ta, 1, rt, 'Sender', 'Receiver', '0911000000', 'Box', 80, us, y) returning id into p1;
  insert into public.tr_parcels(tenant_id, waybill_no, route_id, sender_name, receiver_name, receiver_phone, description, fee, received_by, sold_at) values (ta, 2, rt, 'Sender', 'Receiver', '0911000000', 'Box', 50, us, y) returning id into p2;
  -- cancelled today before this change: nobody is written down, so it stays as it was
  insert into public.tr_parcels(tenant_id, waybill_no, route_id, sender_name, receiver_name, receiver_phone, description, fee, received_by, sold_at, status, cancelled_at) values (ta, 3, rt, 'Sender', 'Receiver', '0911000000', 'Box', 999, us, y, 'cancelled', now());
  insert into public.tr_standby(tenant_id, departure_id, number, fare, sold_by, sold_at) values (ta, dep, 1, 300, us, y) returning id into s1;
  insert into public.tr_standby(tenant_id, departure_id, number, fare, sold_by, sold_at) values (ta, dep, 2, 300, us, y) returning id into s2;

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', um, 'role','authenticated')::text, true);
  select expected into m from public.tr_reconcile(d - 1) where seller_id = us; r := r || 'sale_day_before=' || m::numeric(12,0) || ' (expect 1330); ';  -- 600 tickets, 130 parcels, 600 standby
  perform public.tr_record_handover(d - 1, 'seller', 1330, us);
  perform public.tr_record_handover(d - 1, 'vehicle', 300, null, bus);

  -- today the manager gives money back for one of each
  perform public.tr_void_ticket(k1, 'Ill'); perform public.tr_void_ticket(k3, 'Ill'); perform public.tr_void_ticket(k4, 'Ill');
  perform public.tr_set_parcel_status(p1, 'cancelled'); perform public.tr_refund_standby(s1, 'Bus left');
  select expected::numeric(12,0) || '/' || short::numeric(12,0) || '/' || tickets || '/' || parcels || '/' || sold::numeric(12,0) into x from public.tr_reconcile(d - 1) where seller_id = us;
  r := r || 'sale_day_stays=' || x || ' (expect 1330/0/3/2/1630); ';
  select expected::numeric(12,0) || '/' || short::numeric(12,0) || '/' || tickets into x from public.tr_reconcile(d - 1) where vehicle_id = bus; r := r || 'bus_stays=' || x || ' (expect 300/0/1); ';
  select expected::numeric(12,0) || '/' || tickets || '/' || sold::numeric(12,0) into x from public.tr_reconcile(d) where seller_id = um; r := r || 'giver_today=' || x || ' (expect -980/0/0); ';  -- 300 + 300 on the bus + 80 + 300, not Telebirr
  select count(*) into n from public.tr_reconcile(d) where seller_id = us or vehicle_id = bus; r := r || 'nobody_else_today=' || n || ' (expect 0); ';
  select cancelled_by = um into x from public.tr_parcels where id = p1; r := r || 'who_cancelled=' || x || ' (expect true); ';

  -- same day: as before
  k5 := public.tr_sell_ticket(dep, 10, null, null, 'cash', 'office', gen_random_uuid());
  perform public.tr_sell_ticket(dep, 11, null, null, 'cash', 'office', gen_random_uuid());
  perform public.tr_void_ticket(k5, 'Mistake');
  select expected::numeric(12,0) || '/' || tickets into x from public.tr_reconcile(d) where seller_id = um; r := r || 'same_day=' || x || ' (expect -680/1); ';

  -- a staff member gives back what he sold today, and not what he sold yesterday
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role','authenticated')::text, true);
  begin perform public.tr_refund_standby(s2, 'Bus left'); x := 'done'; exception when others then x := sqlerrm; end; r := r || 'staff_late=' || x || ' (expect not_allowed); ';
  select count(*) into n from public.tr_late_returns(d); r := r || 'staff_sees_his_sales=' || n || ' (expect 5); ';
  begin perform public.tr_reconcile(d); x := 'done'; exception when others then x := 'refused'; end; r := r || 'staff_reconcile=' || x || ' (expect refused); ';

  -- the owner's figures
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  select count(*) || '/' || sum(amount)::numeric(12,0) into x from public.tr_late_returns(d); r := r || 'given_today=' || x || ' (expect 5/1280); ';
  select count(*) || '/' || count(*) filter (where given_day = d) into x from public.tr_late_returns(d - 1); r := r || 'sold_yesterday=' || x || ' (expect 5/5); ';
  select origin || '-' || destination || '/' || no || '/' || reason into x from public.tr_late_returns(d) where kind = 'standby'; r := r || 'line=' || x || ' (expect A town-B town/1/Bus left); ';
  select owed_total::numeric(12,0) || '/' || cash_total::numeric(12,0) || '/' || (extra ->> 'given_back')::numeric(12,0) into x from public.tr_owner_summary where tenant_id = ta; r := r || 'summary=' || x || ' (expect 0/300/1280); ';
  perform public.tr_void_ticket(k2, 'Ill');
  select expected::numeric(12,0)::text into x from public.tr_reconcile(d) where seller_id = ua; r := r || 'owner_gives=' || x || ' (expect -300); ';
  select sum(expected)::numeric(12,0) || '/' || (select sum(expected)::numeric(12,0) from public.tr_reconcile(d - 1)) into x from public.tr_reconcile(d); r := r || 'both_days=' || x || ' (expect -980/1630); ';
  -- the first standby place in line gets a seat: still one sale of yesterday, whoever gives it back later
  perform public.tr_seat_next_standby(dep, 20);
  select sum(expected)::numeric(12,0)::text into x from public.tr_reconcile(d - 1); r := r || 'seated=' || x || ' (expect 1630); ';
  select id into k6 from public.tr_tickets where departure_id = dep and seat = 20; perform public.tr_void_ticket(k6, 'Ill');
  select sum(expected)::numeric(12,0) || '/' || (select expected::numeric(12,0) from public.tr_reconcile(d) where seller_id = ua) into x from public.tr_reconcile(d - 1); r := r || 'seated_given_back=' || x || ' (expect 1630/-600); ';
  -- trips: what was voided is not earned
  select ticket_total::numeric(12,0)::text into x from public.tr_route_report(d); r := r || 'trip_report=' || x || ' (expect 300); ';

  -- others
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  select count(*) into n from public.tr_late_returns(d); r := r || 'other_business=' || n || ' (expect 0); ';
  begin perform private.tr_given_back_on(ta, d); x := 'read'; exception when others then x := 'refused'; end; r := r || 'inner_closed=' || x || ' (expect refused); ';
  begin perform private.tr_expected_cash(ta, d, 'seller', us, null); x := 'read'; exception when others then x := 'refused'; end; r := r || 'expected_closed=' || x || ' (expect refused); ';
  reset role; set local role anon;
  begin perform public.tr_late_returns(d); x := 'read'; exception when others then x := 'refused'; end; r := r || 'anon=' || x || ' (expect refused); ';
  reset role;
  select extra into o from public.tr_owner_summary where tenant_id = ta;
  x := private.bot_format_summary('Test', 'transport', 'en', d, 1, 300, 300, 0, 0, 0, o);
  r := r || 'evening=' || (x like '%Given back for sales of earlier days: 1,880 ETB%') || ' (expect true); ';
  raise exception 'RESULTS: %', r;
end $t$;
