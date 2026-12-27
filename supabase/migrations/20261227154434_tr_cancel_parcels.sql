-- tr_cancel_parcels: a cancelled bus gives its parcels back to the counter.
-- Until now a departure without tickets could be cancelled while parcels were loaded on it. They stayed "loaded" on a bus
-- that never goes: they could not be put on another one, only marked as arrived (which tells the receiver to come) or
-- cancelled. Only this function changes, and only in the step to 'cancelled'; everything else is the live text.

create or replace function private.tr_set_departure_status(p_departure uuid, p_status text)
returns void language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_dep tr_departures%rowtype;
  v_tenant_name text;
  v_parcel record;
begin
  select * into v_dep from tr_departures where id = p_departure and tenant_id = v_tenant for update;
  if not found then raise exception 'departure_not_found'; end if;
  if not (
    (v_dep.status = 'scheduled' and p_status in ('boarding','departed','cancelled'))
    or (v_dep.status = 'boarding' and p_status in ('departed','cancelled'))
    or (v_dep.status = 'departed' and p_status = 'arrived')
  ) then raise exception 'bad_status'; end if;
  if p_status = 'cancelled' then
    perform private.tr_require_manager();
    if exists (select 1 from tr_tickets where departure_id = p_departure and voided_at is null) then
      raise exception 'departure_has_tickets';
    end if;
  end if;
  update tr_departures set status = p_status,
    departed_at = case when p_status = 'departed' then now() else departed_at end,
    arrived_at = case when p_status = 'arrived' then now() else arrived_at end
  where id = p_departure;
  if p_status = 'cancelled' then
    -- This bus is not going: its parcels stand at the counter again and can go on the next one.
    update tr_parcels set status = 'received', departure_id = null, loaded_at = null
    where tenant_id = v_tenant and departure_id = p_departure and status = 'loaded';
  end if;
  if p_status = 'arrived' then
    select name into v_tenant_name from tenants where id = v_tenant;
    for v_parcel in
      update tr_parcels set status = 'arrived', arrived_at = now()
      where departure_id = p_departure and status = 'loaded'
      returning waybill_no, receiver_phone
    loop
      insert into notifications(tenant_id, channel, to_addr, body)
      values (v_tenant, 'sms', v_parcel.receiver_phone,
        format('%s: ጭነት ቁጥር %s ደርሷል። እባክዎ ይውሰዱ።', v_tenant_name, v_parcel.waybill_no));
    end loop;
  end if;
end;
$$;
