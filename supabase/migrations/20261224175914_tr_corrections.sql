-- tr_corrections: a wrong name or phone on a ticket or a parcel can be put right.
-- Today a mistyped phone means the message goes to a stranger: a ticket has to be voided and sold again, and a parcel
-- cancelled and registered again under another number, although the money and the paper were right.
--
-- 1. tr_fix_ticket: name and phone of the passenger. Everybody at the counter until the bus has left, then owner and managers.
-- 2. tr_fix_parcel: names, phones, description and weight. Everybody while the parcel is still at the counter; once it is on
--    the bus or has arrived only owner and managers, because the name decides who may take it. Never after it was handed out.
-- 3. The fee, the seat, the number and the code never change here.
-- 4. tr_corrections keeps who, when, and what stood there before. Read by the company, written by nobody directly.

create table public.tr_corrections (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  ticket_id uuid,
  parcel_id uuid,
  was jsonb not null,
  became jsonb not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((ticket_id is null) <> (parcel_id is null)),
  foreign key (tenant_id, ticket_id) references public.tr_tickets(tenant_id, id) on delete cascade,
  foreign key (tenant_id, parcel_id) references public.tr_parcels(tenant_id, id) on delete cascade
);
create index tr_corrections_ticket_idx on public.tr_corrections (tenant_id, ticket_id) where ticket_id is not null;
create index tr_corrections_parcel_idx on public.tr_corrections (tenant_id, parcel_id) where parcel_id is not null;
create index tr_corrections_created_idx on public.tr_corrections (tenant_id, created_at);
alter table public.tr_corrections enable row level security;
revoke all on public.tr_corrections from anon;
revoke insert, update, delete, truncate on public.tr_corrections from authenticated;
create policy tr_corrections_sel on public.tr_corrections for select to authenticated using (tenant_id = (select private.current_tenant()));

create function private.tr_fix_ticket(p_ticket uuid, p_name text, p_phone text)
returns void language plpgsql security definer set search_path = public, private as $f$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_ticket tr_tickets%rowtype;
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
begin
  select * into v_ticket from tr_tickets where id = p_ticket and tenant_id = v_tenant for update;
  if not found then raise exception 'ticket_not_found'; end if;
  if v_ticket.voided_at is not null then raise exception 'already_voided'; end if;
  if (select status from tr_departures where id = v_ticket.departure_id) not in ('scheduled', 'boarding') then perform private.tr_require_manager(); end if;
  if v_phone is not null and not private.tr_phone_ok(v_phone) then raise exception 'bad_phone'; end if;
  if char_length(v_name) not between 2 and 120 then raise exception 'name_required'; end if;
  if v_name is not distinct from v_ticket.passenger_name and v_phone is not distinct from v_ticket.passenger_phone then return; end if;
  update tr_tickets set passenger_name = v_name, passenger_phone = v_phone where id = p_ticket;
  insert into tr_corrections (tenant_id, ticket_id, was, became) values (v_tenant, p_ticket,
    jsonb_build_object('name', v_ticket.passenger_name, 'phone', v_ticket.passenger_phone), jsonb_build_object('name', v_name, 'phone', v_phone));
end $f$;

create function private.tr_fix_parcel(p_parcel uuid, p_sender_name text, p_sender_phone text, p_receiver_name text, p_receiver_phone text, p_description text, p_weight numeric)
returns void language plpgsql security definer set search_path = public, private as $f$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_was tr_parcels%rowtype;
  v_now tr_parcels%rowtype;
  v_old jsonb;
  v_new jsonb;
begin
  select * into v_was from tr_parcels where id = p_parcel and tenant_id = v_tenant for update;
  if not found then raise exception 'parcel_not_found'; end if;
  if v_was.status not in ('received', 'loaded', 'arrived') then raise exception 'bad_status'; end if;
  if v_was.status <> 'received' then perform private.tr_require_manager(); end if;
  if not private.tr_phone_ok(btrim(coalesce(p_receiver_phone, ''))) or (nullif(btrim(coalesce(p_sender_phone, '')), '') is not null and not private.tr_phone_ok(btrim(p_sender_phone))) then raise exception 'bad_phone'; end if;
  if coalesce(char_length(btrim(p_sender_name)), 0) not between 2 and 120 or coalesce(char_length(btrim(p_receiver_name)), 0) not between 2 and 120 then raise exception 'name_required'; end if;
  if coalesce(char_length(btrim(p_description)), 0) not between 2 and 300 then raise exception 'description_required'; end if;
  if p_weight is not null and p_weight <= 0 then raise exception 'bad_weight'; end if;
  update tr_parcels set sender_name = btrim(p_sender_name), sender_phone = nullif(btrim(coalesce(p_sender_phone, '')), ''), receiver_name = btrim(p_receiver_name),
    receiver_phone = btrim(p_receiver_phone), description = btrim(p_description), weight_kg = p_weight
  where id = p_parcel returning * into v_now;
  -- Only what is different is written down.
  select jsonb_object_agg(a.key, a.value), jsonb_object_agg(a.key, b.value) into v_old, v_new
    from jsonb_each(to_jsonb(v_was)) a join jsonb_each(to_jsonb(v_now)) b using (key)
   where a.key in ('sender_name', 'sender_phone', 'receiver_name', 'receiver_phone', 'description', 'weight_kg') and a.value is distinct from b.value;
  if v_old is null then return; end if;
  insert into tr_corrections (tenant_id, parcel_id, was, became) values (v_tenant, p_parcel, v_old, v_new);
end $f$;

create function public.tr_fix_ticket(p_ticket uuid, p_name text default null, p_phone text default null)
returns void language sql security invoker set search_path = public, private as $f$ select private.tr_fix_ticket(p_ticket, p_name, p_phone) $f$;
create function public.tr_fix_parcel(p_parcel uuid, p_sender_name text, p_receiver_name text, p_receiver_phone text, p_description text, p_sender_phone text default null, p_weight numeric default null)
returns void language sql security invoker set search_path = public, private as $f$ select private.tr_fix_parcel(p_parcel, p_sender_name, p_sender_phone, p_receiver_name, p_receiver_phone, p_description, p_weight) $f$;
revoke all on function private.tr_fix_ticket(uuid, text, text), public.tr_fix_ticket(uuid, text, text) from public, anon;
revoke all on function private.tr_fix_parcel(uuid, text, text, text, text, text, numeric), public.tr_fix_parcel(uuid, text, text, text, text, text, numeric) from public, anon;
grant execute on function private.tr_fix_ticket(uuid, text, text), public.tr_fix_ticket(uuid, text, text) to authenticated;
grant execute on function private.tr_fix_parcel(uuid, text, text, text, text, text, numeric), public.tr_fix_parcel(uuid, text, text, text, text, text, numeric) to authenticated;

-- A company that is unpaid or on hold cannot write here either.
do $g$ begin
  if to_regprocedure('private.apply_write_locks()') is not null then perform private.apply_write_locks(); end if;
  if to_regprocedure('private.apply_hold_policies()') is not null then perform private.apply_hold_policies(); end if;
end $g$;
