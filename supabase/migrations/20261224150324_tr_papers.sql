-- tr_papers: the papers a bus or a driver must carry (insurance, yearly inspection, route permit, licence) and the day they run out.
-- A bus stopped at a checkpoint with an expired paper loses the day; the app reminds the owner a month before.
-- One line per paper; renewing moves the day. A line no longer needed is switched off, never deleted.

create table public.tr_papers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  vehicle_id uuid,
  driver_id uuid,
  kind text not null check (kind in ('insurance', 'inspection', 'permit', 'licence', 'other')),
  label text check (label is null or char_length(btrim(label)) between 2 and 60),
  number text check (number is null or char_length(btrim(number)) between 1 and 60),
  expires_on date not null check (expires_on between date '2000-01-01' and date '2100-01-01'),
  active boolean not null default true,
  created_by uuid not null default auth.uid() references public.profiles(user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- a bus or a driver, never both; a licence is a driver's, the rest of the named ones a bus's
  check ((vehicle_id is null) <> (driver_id is null)),
  check (kind = 'other' or (kind = 'licence') = (driver_id is not null)),
  check ((kind = 'other') = (label is not null)),
  foreign key (tenant_id, vehicle_id) references public.tr_vehicles(tenant_id, id),
  foreign key (tenant_id, driver_id) references public.tr_drivers(tenant_id, id)
);
create unique index tr_papers_vehicle_uq on public.tr_papers (tenant_id, vehicle_id, kind, (coalesce(lower(btrim(label)), ''))) where active and vehicle_id is not null;
create unique index tr_papers_driver_uq on public.tr_papers (tenant_id, driver_id, kind, (coalesce(lower(btrim(label)), ''))) where active and driver_id is not null;
create index tr_papers_expires_idx on public.tr_papers (tenant_id, expires_on) where active;
create index tr_papers_vehicle_idx on public.tr_papers (tenant_id, vehicle_id);
create index tr_papers_driver_idx on public.tr_papers (tenant_id, driver_id);
create index tr_papers_created_by_idx on public.tr_papers (created_by);

create function private.tr_papers_touch() returns trigger language plpgsql set search_path = public, private as $$
begin
  new.updated_at := now();
  return new;
end $$;
revoke all on function private.tr_papers_touch() from public, anon, authenticated;
create trigger tr_papers_touch before update on public.tr_papers for each row execute function private.tr_papers_touch();

alter table public.tr_papers enable row level security;
revoke all on public.tr_papers from anon, authenticated;
grant select on public.tr_papers to authenticated;
grant insert (vehicle_id, driver_id, kind, label, number, expires_on) on public.tr_papers to authenticated;
grant update (number, expires_on, active) on public.tr_papers to authenticated;

-- Licence numbers are personal: owner and managers only, like the money.
create policy tr_papers_sel on public.tr_papers for select to authenticated
  using (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) in ('owner', 'manager'));
create policy tr_papers_ins on public.tr_papers for insert to authenticated
  with check (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) in ('owner', 'manager'));
create policy tr_papers_upd on public.tr_papers for update to authenticated
  using (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) in ('owner', 'manager'))
  with check (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) in ('owner', 'manager'));
