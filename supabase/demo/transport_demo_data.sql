-- Sample bus company for the demo tenant: four routes out of Shashamane (Hawassa, Addis Ababa,
-- Arsi Negele, Dodola), eight vehicles, eight drivers, and a week of departures from six days ago
-- to tomorrow, with tickets (office and on board; cash, telebirr and CBE Birr; a few voided),
-- parcels at every stage (received, loaded, arrived and waiting, collected) and the evening cash
-- handovers for every past day, two of them short.
--
-- Runs only on the tenant named exactly "Galmee Transport Demo", and only once (it stops when the
-- tenant already has a route). Run it as the database owner (SQL editor), one statement. It only
-- adds rows; nothing that is already in the tenant is touched. Today's departures follow the clock
-- when it runs: earlier ones have left or arrived, later ones are boarding or scheduled, and
-- today's cash is not handed in yet, so the evening reconciliation has something to do.
--
-- Every name is made up. Phone numbers are in the unassigned 0900 000 4xx to 6xx range, and no SMS
-- or Telegram message is queued (rows are written directly, not through the sale functions), so
-- nobody is contacted.
do $demo$
declare
  v_tenant uuid;
  v_owner uuid;
  v_now timestamptz := now();
  v_today date := (now() at time zone 'Africa/Addis_Ababa')::date;
  -- Routes: destination, fare, minutes on the road.
  v_dest text[] := array['Hawassa', 'Addis Ababa', 'Arsi Negele', 'Dodola'];
  v_fare numeric[] := array[80, 550, 60, 140];
  v_minutes int[] := array[40, 300, 35, 100];
  -- Vehicles: plate, name, seats. 1-2 big buses (Addis), 3-4 midibuses (Dodola), 5-8 minibuses.
  v_plate text[] := array['3-41207', '3-41862', '3-27455', '3-27610', '3-19034', '3-19288', '3-20571', '3-20916'];
  v_vname text[] := array['Abay', 'Gibe', 'Wabe', 'Awash', 'Bilate', 'Gidabo', 'Dawa', 'Genale'];
  v_vseats int[] := array[45, 45, 24, 24, 12, 12, 12, 12];
  v_driver text[] := array['Tesfaye Bekele', 'Gudeta Wakjira', 'Mulugeta Alemu', 'Abdisa Tolera',
                           'Dereje Hirpa', 'Kebede Shiferaw', 'Lemma Fayisa', 'Bulcha Daba'];
  -- Daily timetable: route index, vehicle index, Addis time.
  v_t_route int[] := array[2, 2, 1, 1, 1, 1, 1, 1, 3, 3, 4, 4];
  v_t_vehicle int[] := array[1, 2, 5, 6, 5, 8, 7, 6, 7, 8, 3, 4];
  v_t_time time[] := array['06:00', '06:30', '07:00', '07:30', '09:00', '10:30', '13:00', '15:30', '08:00', '13:30', '07:15', '12:45'];
  v_first text[] := array['Abel', 'Aster', 'Biruk', 'Bontu', 'Chala', 'Chaltu', 'Dawit', 'Eden', 'Ebisa', 'Feven',
                          'Gemechu', 'Gadise', 'Hailu', 'Hana', 'Kaleb', 'Kidist', 'Lencho', 'Meron', 'Nahom', 'Obse',
                          'Robel', 'Ruth', 'Samuel', 'Saron', 'Tolera', 'Tigist', 'Yonas', 'Hawi', 'Firaol', 'Ayantu'];
  v_last text[] := array['Girma', 'Negash', 'Tadesse', 'Regassa', 'Assefa', 'Kumsa', 'Megersa', 'Worku', 'Gemeda', 'Belay'];
  v_goods text[] := array['Coffee beans, 1 sack', 'Spare tyre', 'Box of school books', 'Teff, 2 bags', 'Phone and charger, small box',
                          'Clothes, travel bag', 'Avocados, 1 crate', 'Motorbike parts', 'Medicine box (sealed)', 'Butter, sealed tin'];
  v_void_reasons text[] := array['Passenger changed to a later bus', 'Wrong seat entered', 'Passenger did not travel, money returned'];
  v_routes uuid[] := '{}';
  v_vehicles uuid[] := '{}';
  v_drivers uuid[] := '{}';
  v_id uuid; v_dep uuid;
  v_day date; v_at timestamptz; v_end timestamptz; v_sold timestamptz;
  v_status text; v_fill numeric; v_seats int; v_r int; v_v int;
  v_channel text; v_method public.pay_method; v_phone text; v_name text;
  v_waybill int := 0; v_pstatus text; v_expected numeric; v_short numeric;
  d int; k int; s int; p int;
begin
  select id into v_tenant from public.tenants where name = 'Galmee Transport Demo';
  if v_tenant is null then raise exception 'The tenant "Galmee Transport Demo" does not exist'; end if;
  select user_id into v_owner from public.profiles where tenant_id = v_tenant and role = 'owner' order by created_at limit 1;
  if v_owner is null then raise exception 'The demo tenant has no owner'; end if;
  if exists (select 1 from public.tr_routes where tenant_id = v_tenant) then
    raise exception 'The sample bus company is already loaded';
  end if;

  perform setseed(0.2019);

  for k in 1..4 loop
    insert into public.tr_routes (tenant_id, origin, destination, fare)
      values (v_tenant, 'Shashamane', v_dest[k], v_fare[k]) returning id into v_id;
    v_routes := v_routes || v_id;
  end loop;
  for k in 1..8 loop
    insert into public.tr_vehicles (tenant_id, plate, name, seats)
      values (v_tenant, v_plate[k], v_vname[k], v_vseats[k]) returning id into v_id;
    v_vehicles := v_vehicles || v_id;
    insert into public.tr_drivers (tenant_id, name, phone)
      values (v_tenant, v_driver[k], '090000040' || k) returning id into v_id;
    v_drivers := v_drivers || v_id;
  end loop;

  -- Departures and their tickets, six days ago to tomorrow.
  for d in -6..1 loop
    v_day := v_today + d;
    for k in 1..array_length(v_t_route, 1) loop
      v_r := v_t_route[k];
      v_v := v_t_vehicle[k];
      v_seats := v_vseats[v_v];
      v_at := (v_day + v_t_time[k]) at time zone 'Africa/Addis_Ababa';
      v_end := v_at + make_interval(mins => v_minutes[v_r]);
      v_status := case
        when d = -3 and k = 10 then 'cancelled'                       -- one afternoon trip called off
        when v_end + interval '5 minutes' <= v_now then 'arrived'
        when v_at + interval '5 minutes' <= v_now then 'departed'
        when v_at <= v_now + interval '30 minutes' then 'boarding'
        else 'scheduled' end;
      insert into public.tr_departures (tenant_id, route_id, vehicle_id, driver_id, departs_at, fare, seats, status,
                                        created_by, created_at, departed_at, arrived_at)
        values (v_tenant, v_routes[v_r], v_vehicles[v_v], v_drivers[v_v], v_at, v_fare[v_r], v_seats, v_status,
                v_owner, least(v_at - interval '1 day', v_now),
                case when v_status in ('departed', 'arrived') then v_at + interval '5 minutes' end,
                case when v_status = 'arrived' then v_end + interval '5 minutes' end)
        returning id into v_dep;
      continue when v_status = 'cancelled';

      v_fill := case
        when v_status in ('departed', 'arrived') then 0.6 + random() * 0.4
        when v_status = 'boarding' then 0.5 + random() * 0.3
        when d = 0 then 0.2 + random() * 0.3
        else 0.1 + random() * 0.2 end;                                 -- tomorrow: early bookings
      for s in 1..v_seats loop
        continue when random() > v_fill;
        v_channel := case when v_status in ('departed', 'arrived') and random() < 0.15 then 'onboard' else 'office' end;
        if v_channel = 'onboard' then
          v_sold := v_at + make_interval(mins => 5 + floor(random() * least(v_minutes[v_r] - 10, 30))::int);
          v_method := 'cash';
        else
          v_sold := v_at - make_interval(mins => 10 + floor(random() * case when d = 1 then 600 else 180 end)::int);
          v_method := case when random() < 0.8 then 'cash' when random() < 0.75 then 'telebirr' else 'cbe_birr' end;
        end if;
        if v_sold > v_now - interval '2 minutes' then                  -- booked ahead: sometime in the last five hours
          v_sold := v_now - make_interval(mins => 2 + floor(random() * 300)::int);
        end if;
        -- A pool of 200 numbers, so regular passengers show up in a week.
        v_phone := case when random() < 0.85 then '0900000' || (500 + floor(random() * 200)::int) end;
        v_name := case when random() < 0.55
          then v_first[1 + floor(random() * 30)::int] || ' ' || v_last[1 + floor(random() * 10)::int] end;
        insert into public.tr_tickets (tenant_id, departure_id, seat, fare, passenger_name, passenger_phone, method, channel,
                                       sold_by, sold_at, client_ref)
          values (v_tenant, v_dep, s, v_fare[v_r], v_name, v_phone, v_method, v_channel, v_owner, v_sold, gen_random_uuid())
          returning id into v_id;
        if v_channel = 'office' and d <= 0 and random() < 0.02 then
          update public.tr_tickets
             set voided_at = least(v_sold + interval '20 minutes', v_now - interval '1 minute'), voided_by = v_owner,
                 void_reason = v_void_reasons[1 + floor(random() * 3)::int]
           where id = v_id;
        end if;
      end loop;
    end loop;
  end loop;

  -- Parcels: about six a day until today, each put on the next departure of its route.
  for d in -6..0 loop
    v_day := v_today + d;
    for p in 1..(4 + floor(random() * 5)::int) loop
      v_r := 1 + floor(random() * 4)::int;
      v_sold := (v_day + time '06:00' + make_interval(mins => floor(random() * 540)::int)) at time zone 'Africa/Addis_Ababa';
      continue when v_sold > v_now - interval '5 minutes';
      select id, departs_at, departs_at + make_interval(mins => v_minutes[v_r]) into v_dep, v_at, v_end
        from public.tr_departures
       where tenant_id = v_tenant and route_id = v_routes[v_r]
         and status <> 'cancelled' and departs_at > v_sold
       order by departs_at limit 1;
      v_pstatus := case
        when v_dep is null or v_at > v_now then 'received'
        when v_end > v_now then 'loaded'
        when v_end < v_now - interval '2 days' and random() < 0.75 then 'collected'
        else 'arrived' end;
      v_waybill := v_waybill + 1;
      insert into public.tr_parcels (tenant_id, waybill_no, route_id, departure_id, sender_name, sender_phone,
                                     receiver_name, receiver_phone, description, weight_kg, fee, method, status,
                                     received_by, sold_at, client_ref, loaded_at, arrived_at, collected_at)
        values (v_tenant, v_waybill, v_routes[v_r], case when v_pstatus <> 'received' then v_dep end,
                v_first[1 + floor(random() * 30)::int] || ' ' || v_last[1 + floor(random() * 10)::int],
                '0900000' || (700 + floor(random() * 100)::int),
                v_first[1 + floor(random() * 30)::int] || ' ' || v_last[1 + floor(random() * 10)::int],
                '0900000' || (800 + floor(random() * 100)::int),
                v_goods[1 + floor(random() * 10)::int], round((1 + random() * 39)::numeric, 1),
                (5 + floor(random() * 50)::int) * 10, case when random() < 0.85 then 'cash' else 'telebirr' end::public.pay_method,
                v_pstatus, v_owner, v_sold, gen_random_uuid(),
                case when v_pstatus <> 'received' then v_at - interval '10 minutes' end,
                case when v_pstatus in ('arrived', 'collected') then v_end + interval '5 minutes' end,
                case when v_pstatus = 'collected' then least(v_end + make_interval(hours => 2 + floor(random() * 40)::int), v_now - interval '1 minute') end);
      v_dep := null;
    end loop;
  end loop;

  -- Evening handovers for every past day: the office seller and every bus with on-board cash.
  -- Two are short: the seller three days ago, and one bus yesterday.
  for d in -6..-1 loop
    v_day := v_today + d;
    v_expected := private.tr_expected_cash(v_tenant, v_day, 'seller', v_owner, null);
    v_short := case when d = -3 then 150 else 0 end;
    if v_expected - v_short > 0 then
      insert into public.tr_cash_handovers (tenant_id, day, kind, seller_id, amount, expected, note, received_by, client_ref, created_at)
        values (v_tenant, v_day, 'seller', v_owner, v_expected - v_short, v_expected,
                case when v_short > 0 then 'Short 150 birr, to be paid tomorrow' end, v_owner, gen_random_uuid(),
                ((v_day + time '19:30') at time zone 'Africa/Addis_Ababa'));
    end if;
    for k in 1..8 loop
      v_expected := private.tr_expected_cash(v_tenant, v_day, 'vehicle', null, v_vehicles[k]);
      continue when v_expected = 0;
      v_short := case when d = -1 and k = 6 then least(100, v_expected - 10) else 0 end;
      insert into public.tr_cash_handovers (tenant_id, day, kind, vehicle_id, amount, expected, note, received_by, client_ref, created_at)
        values (v_tenant, v_day, 'vehicle', v_vehicles[k], v_expected - v_short, v_expected,
                case when v_short > 0 then 'Conductor says one passenger paid by telebirr; to check' end, v_owner, gen_random_uuid(),
                ((v_day + time '19:00') at time zone 'Africa/Addis_Ababa'));
    end loop;
  end loop;
end
$demo$;
