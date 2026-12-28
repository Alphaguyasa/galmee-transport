-- tr_check_ticket_once: one ticket lets one person on the bus, also when two phones read it at the same moment.
-- The function looked whether the ticket was used without holding it, so a ticket and its copy shown to two people at once
-- were both answered "ok". Now the ticket's row is locked while it is judged.
-- Only this function changes; its rights stay as they are (create or replace).

CREATE OR REPLACE FUNCTION private.tr_check_ticket(p_code text, p_departure uuid, p_client_ref uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare
  v_tenant uuid := private.tr_require_tenant();
  v_dep tr_departures%rowtype := private.tr_check_departure(p_departure);
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  t tr_tickets%rowtype;
  v_label text;
  v_who text;
begin
  if p_client_ref is not null then
    select * into t from tr_tickets where tenant_id = v_tenant and check_client_ref = p_client_ref;
    if found then
      return jsonb_build_object('result', 'ok', 'seat', t.seat, 'name', split_part(coalesce(t.passenger_name, ''), ' ', 1),
        'phone_tail', right(coalesce(t.passenger_phone, ''), 3), 'fare', t.fare);
    end if;
  end if;
  if (select count(*) from tr_tickets where checked_by = auth.uid() and checked_in_at > now() - interval '1 minute') >= 60 then
    raise exception 'rate_limited';
  end if;
  -- With a lock: of two phones reading the same ticket at once, the second waits and hears that it was used.
  select * into t from tr_tickets where tenant_id = v_tenant and check_code = v_code and voided_at is null for update;
  if not found then return jsonb_build_object('result', 'not_found'); end if;
  if t.departure_id <> v_dep.id then
    select r.origin || ' - ' || r.destination || ' ' || private.tr_eth_date(d.departs_day) || ' '
           || to_char(d.departs_at at time zone 'Africa/Addis_Ababa', 'HH24:MI')
      into v_label from tr_departures d join tr_routes r on r.id = d.route_id where d.id = t.departure_id;
    return jsonb_build_object('result', 'wrong_departure', 'departure', v_label, 'seat', t.seat);
  end if;
  if t.checked_in_at is not null then
    select full_name into v_who from profiles where user_id = t.checked_by;
    return jsonb_build_object('result', 'already', 'at', t.checked_in_at, 'by', v_who, 'seat', t.seat);
  end if;
  update tr_tickets set checked_in_at = now(), checked_by = auth.uid(), check_client_ref = p_client_ref where id = t.id;
  return jsonb_build_object('result', 'ok', 'seat', t.seat, 'name', split_part(coalesce(t.passenger_name, ''), ' ', 1),
    'phone_tail', right(coalesce(t.passenger_phone, ''), 3), 'fare', t.fare);
end $function$;
