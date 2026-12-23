-- tr_parcel_photo: a photo of the parcel taken when it is handed in, shown when it is collected, and who took it.
--
-- One private bucket, one photo per parcel. Path: "tr-parcels/<tenant_id>/<parcel_id>/<uuid>.<jpg|png|webp>".
--  * upload: any member of the company (the counter takes the photo), only in its own business folder, only for one of
--    its own parcels that is still open, and only names of exactly that shape;
--  * read: anyone in the company; delete: owners and managers only; no update policy (a new photo is a new file);
--  * anon gets nothing. The bucket caps size at 1 MB and allows only JPEG, PNG and WebP (the app shrinks photos first).
-- tr_parcels gets a nullable photo_path, written only by tr_attach_parcel_photo, and collected_to / collected_by,
-- written only by tr_collect_parcel. tr_set_parcel_status keeps working as before (collected without a name).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tr-parcels', 'tr-parcels', false, 1048576, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists tr_parcel_photos_insert on storage.objects;
create policy tr_parcel_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'tr-parcels'
    and (storage.foldername(name))[1] = (select private.current_tenant())::text
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
    and exists (
      select 1 from public.tr_parcels p
      where p.tenant_id = (select private.current_tenant()) and p.id::text = (storage.foldername(name))[2]
        and p.status not in ('collected', 'cancelled')
    )
  );

drop policy if exists tr_parcel_photos_select on storage.objects;
create policy tr_parcel_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'tr-parcels' and (storage.foldername(name))[1] = (select private.current_tenant())::text);

drop policy if exists tr_parcel_photos_delete on storage.objects;
create policy tr_parcel_photos_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'tr-parcels'
    and (storage.foldername(name))[1] = (select private.current_tenant())::text
    and (select private.current_app_role()) in ('owner','manager')
  );

alter table public.tr_parcels
  add column photo_path text,
  add column collected_to text check (char_length(btrim(collected_to)) between 2 and 120),
  add column collected_by uuid references public.profiles(user_id),
  add constraint tr_parcels_photo_path_check check (
    photo_path is null or (
      split_part(photo_path, '/', 1) = tenant_id::text
      and split_part(photo_path, '/', 2) = id::text
      and photo_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
    )
  );
create index tr_parcels_collected_by_idx on public.tr_parcels (collected_by);

-- Links an uploaded photo to its parcel. Returns the photo it replaced (null when none).
-- Once the parcel is on the bus only an owner or manager may replace the photo: it is the proof of what was handed in.
create function private.tr_attach_parcel_photo(p_parcel uuid, p_path text)
returns text language plpgsql security definer set search_path = public, private as $f$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_parcel tr_parcels%rowtype;
begin
  select * into v_parcel from tr_parcels where id = p_parcel and tenant_id = v_tenant for update;
  if not found then raise exception 'parcel_not_found'; end if;
  if v_parcel.photo_path = p_path then return null; end if;
  if v_parcel.status in ('collected', 'cancelled') then raise exception 'bad_status'; end if;
  if p_path is null or split_part(p_path, '/', 1) <> v_tenant::text or split_part(p_path, '/', 2) <> p_parcel::text
     or p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$' then
    raise exception 'bad_file';
  end if;
  perform 1 from storage.objects where bucket_id = 'tr-parcels' and name = p_path;
  if not found then raise exception 'file_missing'; end if;
  if v_parcel.photo_path is not null and v_parcel.status <> 'received' then perform private.tr_require_manager(); end if;
  update tr_parcels set photo_path = p_path where id = p_parcel;
  return v_parcel.photo_path;
end $f$;

-- Hands an arrived parcel over and keeps the name of the person who took it. Safe to repeat with the same name.
create function private.tr_collect_parcel(p_parcel uuid, p_to text)
returns void language plpgsql security definer set search_path = public, private as $f$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_parcel tr_parcels%rowtype;
  v_to text := btrim(regexp_replace(coalesce(p_to, ''), '\s+', ' ', 'g'));
begin
  if char_length(v_to) not between 2 and 120 then raise exception 'name_required'; end if;
  select * into v_parcel from tr_parcels where id = p_parcel and tenant_id = v_tenant for update;
  if not found then raise exception 'parcel_not_found'; end if;
  if v_parcel.status = 'collected' and v_parcel.collected_to = v_to then return; end if;
  if v_parcel.status <> 'arrived' then raise exception 'bad_status'; end if;
  update tr_parcels set status = 'collected', collected_at = now(), collected_to = v_to, collected_by = auth.uid() where id = p_parcel;
end $f$;

create function public.tr_attach_parcel_photo(p_parcel uuid, p_path text)
returns text language sql security invoker set search_path = public, private as $f$ select private.tr_attach_parcel_photo(p_parcel, p_path) $f$;
create function public.tr_collect_parcel(p_parcel uuid, p_to text)
returns void language sql security invoker set search_path = public, private as $f$ select private.tr_collect_parcel(p_parcel, p_to) $f$;

revoke all on function private.tr_attach_parcel_photo(uuid, text) from public, anon;
revoke all on function public.tr_attach_parcel_photo(uuid, text) from public, anon;
revoke all on function private.tr_collect_parcel(uuid, text) from public, anon;
revoke all on function public.tr_collect_parcel(uuid, text) from public, anon;
grant execute on function private.tr_attach_parcel_photo(uuid, text) to authenticated;
grant execute on function public.tr_attach_parcel_photo(uuid, text) to authenticated;
grant execute on function private.tr_collect_parcel(uuid, text) to authenticated;
grant execute on function public.tr_collect_parcel(uuid, text) to authenticated;
