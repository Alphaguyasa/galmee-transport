-- tr_standby_check_code: a ticket made from a standby place gets a check code like every other ticket.
-- tr_seat_next_standby was written before tickets had codes, so a seated standby had none and could not be scanned at
-- the door. Same function as before with the code added; nothing else changes. Tickets seated earlier stay without one
-- (they are listed as "sold without a code" on the check screen).

create or replace function private.tr_seat_next_standby(p_departure uuid, p_seat int)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_dep tr_departures%rowtype;
  v_row tr_standby%rowtype;
  v_ticket uuid;
begin
  select * into v_dep from tr_departures where id = p_departure and tenant_id = v_tenant for update;
  if not found then raise exception 'departure_not_found'; end if;
  if v_dep.status not in ('scheduled', 'boarding') then raise exception 'departure_closed'; end if;
  if p_seat is null or p_seat < 1 or p_seat > v_dep.seats then raise exception 'bad_seat'; end if;
  select * into v_row from tr_standby
   where departure_id = p_departure and tenant_id = v_tenant and status = 'waiting'
   order by number limit 1 for update;
  if not found then raise exception 'no_standby'; end if;
  begin
    insert into tr_tickets (tenant_id, departure_id, seat, fare, passenger_name, passenger_phone, method, channel, sold_by, sold_at, check_code)
    values (v_tenant, p_departure, p_seat, v_row.fare, v_row.passenger_name, v_row.passenger_phone, v_row.method, 'office',
            v_row.sold_by, v_row.sold_at, private.tr_new_check_code(v_tenant))
    returning id into v_ticket;
  exception when unique_violation then
    raise exception 'seat_taken';
  end;
  update tr_standby set status = 'seated', ticket_id = v_ticket, seated_at = now(), seated_by = auth.uid()
   where id = v_row.id;
  return jsonb_build_object('ticket', v_ticket, 'number', v_row.number, 'name', v_row.passenger_name);
end $$;
revoke all on function private.tr_seat_next_standby(uuid, int) from public, anon;
grant execute on function private.tr_seat_next_standby(uuid, int) to authenticated;
