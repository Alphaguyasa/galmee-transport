-- tr_parcel_photo test. Run AFTER the migration (or inside one rolled-back block with it); it RAISES so everything rolls back.
do $t$
declare ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid();
  ta uuid; tb uuid; ra uuid; rb uuid; va uuid; d uuid; pa uuid; pa2 uuid; pb uuid; f1 text; f2 text; f3 text; old text; r text := ''; n int; msg text; x record;
begin
  insert into auth.users(id, aud, role, email) values
    (ua,'authenticated','authenticated','tr-pp-a@test.invalid'),(ub,'authenticated','authenticated','tr-pp-b@test.invalid'),(uc,'authenticated','authenticated','tr-pp-c@test.invalid');
  insert into public.tenants(name, vertical) values ('PP A','transport') returning id into ta;
  insert into public.tenants(name, vertical) values ('PP B','transport') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (ua, ta, 'A owner','owner'), (ub, tb, 'B owner','owner'), (uc, ta, 'A counter','staff');
  insert into public.tr_routes(tenant_id, origin, destination, fare) values (ta, 'Test A', 'Test B', 200) returning id into ra;
  insert into public.tr_routes(tenant_id, origin, destination, fare) values (tb, 'Test A', 'Test B', 200) returning id into rb;
  insert into public.tr_vehicles(tenant_id, plate, name, seats) values (ta, 'TT-PP-1', 'Test bus', 12) returning id into va;
  -- storage.protect_delete blocks every SQL delete on the live project; off here so the delete POLICY is what gets checked.
  perform set_config('storage.allow_delete_query', 'true', true);
  perform set_config('role','authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  pb := public.tr_register_parcel(rb, 'Sender', 'Receiver', '0911000001', 'Box', 100);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  d := public.tr_schedule_departure(ra, va, date_trunc('minute', now()) + interval '2 hours', null, 200);

  -- The counter registers, photographs and links.
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role','authenticated')::text, true);
  pa := public.tr_register_parcel(ra, 'Sender', 'Receiver', '0911000001', 'Box', 100);
  pa2 := public.tr_register_parcel(ra, 'Sender', 'Receiver', '0911000001', 'Bag', 100);
  f1 := ta || '/' || pa || '/' || gen_random_uuid() || '.jpg'; f2 := ta || '/' || pa || '/' || gen_random_uuid() || '.webp'; f3 := ta || '/' || pa || '/' || gen_random_uuid() || '.jpg';
  insert into storage.objects(bucket_id, name) values ('tr-parcels', f1);
  old := public.tr_attach_parcel_photo(pa, f1); r := r || 'first=' || coalesce(old, 'null');
  old := public.tr_attach_parcel_photo(pa, f1); r := r || ' repeat=' || coalesce(old, 'null');
  select count(*) into n from public.tr_parcels where id = pa and photo_path = f1; r := r || ' linked=' || n;
  begin perform public.tr_attach_parcel_photo(pa, f2); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' not_uploaded=' || msg;
  begin perform public.tr_attach_parcel_photo(pa2, f1); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' other_parcels_photo=' || msg;
  begin insert into storage.objects(bucket_id, name) values ('tr-parcels', ta || '/' || pa || '/x.jpg'); msg := 'ok'; exception when others then msg := 'denied'; end; r := r || ' bad_name=' || msg;
  begin insert into storage.objects(bucket_id, name) values ('tr-parcels', ta || '/' || pb || '/' || gen_random_uuid() || '.jpg'); msg := 'ok'; exception when others then msg := 'denied'; end; r := r || ' foreign_parcel=' || msg;
  begin insert into storage.objects(bucket_id, name) values ('tr-parcels', tb || '/' || pb || '/' || gen_random_uuid() || '.jpg'); msg := 'ok'; exception when others then msg := 'denied'; end; r := r || ' foreign_folder=' || msg;
  insert into storage.objects(bucket_id, name) values ('tr-parcels', f2);
  old := public.tr_attach_parcel_photo(pa, f2); r := r || ' replace_before_loading=' || (old = f1);
  delete from storage.objects where bucket_id = 'tr-parcels' and name = f1; get diagnostics n = row_count; r := r || ' staff_delete=' || n;
  begin update public.tr_parcels set photo_path = null where id = pa; get diagnostics n = row_count; msg := n::text; exception when others then msg := 'denied'; end; r := r || ' direct_update=' || msg;

  -- On the bus: the counter may not swap the proof any more, the owner may.
  perform public.tr_set_parcel_status(pa, 'loaded', d);
  insert into storage.objects(bucket_id, name) values ('tr-parcels', f3);
  begin perform public.tr_attach_parcel_photo(pa, f3); msg := 'ran'; exception when others then msg := 'denied'; end; r := r || ' staff_swap_loaded=' || msg;
  begin perform public.tr_collect_parcel(pa, 'Receiver'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' collect_early=' || msg;
  perform public.tr_set_parcel_status(pa, 'arrived');
  begin perform public.tr_collect_parcel(pa, ' x '); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' no_name=' || msg;
  perform public.tr_collect_parcel(pa, '  Test   Receiver '); perform public.tr_collect_parcel(pa, 'Test Receiver');
  select * into x from public.tr_parcels where id = pa; r := r || ' collected=' || (x.status = 'collected' and x.collected_to = 'Test Receiver' and x.collected_by = uc and x.collected_at is not null);
  begin perform public.tr_collect_parcel(pa, 'Someone Else'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' second_person=' || msg;
  begin insert into storage.objects(bucket_id, name) values ('tr-parcels', ta || '/' || pa || '/' || gen_random_uuid() || '.jpg'); msg := 'ok'; exception when others then msg := 'denied'; end; r := r || ' upload_after=' || msg;
  begin perform public.tr_attach_parcel_photo(pa, f3); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' swap_after=' || msg;

  -- Another company, and nobody at all.
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  select count(*) into n from storage.objects where bucket_id = 'tr-parcels'; r := r || ' b_sees=' || n;
  begin perform public.tr_attach_parcel_photo(pa2, f1); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' b_attach=' || msg;
  begin perform public.tr_collect_parcel(pa2, 'Thief'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' b_collect=' || msg;
  delete from storage.objects where bucket_id = 'tr-parcels' and name = f1; get diagnostics n = row_count; r := r || ' b_delete=' || n;
  perform set_config('role','anon', true); perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from storage.objects where bucket_id = 'tr-parcels'; r := r || ' anon_sees=' || n;
  begin perform public.tr_collect_parcel(pa2, 'Nobody'); msg := 'ran'; exception when others then msg := 'denied'; end; r := r || ' anon_collect=' || msg;
  perform set_config('role','authenticated', true); perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  delete from storage.objects where bucket_id = 'tr-parcels' and name = f1; get diagnostics n = row_count; r := r || ' owner_delete=' || n;
  raise exception 'RESULTS: %', r;
end $t$;
