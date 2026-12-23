-- tr_owner_summary, second version: standby places and fuel.
-- Same columns as before (the owner-summary contract does not change). New in the figures:
--   tx_count, sales_total, cash_total, owed_total  also count standby places sold today and still waiting for a seat
--                          (their money is in the seller's hands; a seated place counts through its ticket, a refunded one nowhere)
--   extra                += standby_waiting, fuel_fills, fuel_litres, fuel_total (fills dated today),
--                          fuel_flagged (buses with a fill today more than 25% above their own usual) and
--                          fuel_flagged_buses (their plates, five at most)
-- The bot reads this view as service_role, so that role may run the flag function too (read only, checks nothing by itself:
-- it runs with the caller's own rights).
grant execute on function private.tr_fuel_judge(uuid) to service_role;

create or replace view public.tr_owner_summary with (security_invoker = true) as
with bounds as (
  select (now() at time zone 'Africa/Addis_Ababa')::date as day
)
select t.id as tenant_id,
       b.day,
       (coalesce(tk.n, 0) + coalesce(pc.n, 0) + coalesce(sb.n, 0))::integer as tx_count,
       (coalesce(tk.total, 0) + coalesce(pc.total, 0) + coalesce(sb.total, 0))::numeric(14,2) as sales_total,
       (coalesce(tk.cash, 0) + coalesce(pc.cash, 0) + coalesce(sb.cash, 0))::numeric(14,2) as cash_total,
       0::numeric(14,2) as credit_total,
       greatest(coalesce(tk.cash, 0) + coalesce(pc.cash, 0) + coalesce(sb.cash, 0) - coalesce(h.handed, 0), 0)::numeric(14,2) as owed_total,
       coalesce(wt.n, 0)::integer as attention_count,
       jsonb_build_object(
         'telebirr_total', (coalesce(tk.telebirr, 0) + coalesce(pc.telebirr, 0) + coalesce(sb.telebirr, 0))::numeric(14,2),
         'other_total', (coalesce(tk.other, 0) + coalesce(pc.other, 0) + coalesce(sb.other, 0))::numeric(14,2),
         'ticket_total', coalesce(tk.total, 0)::numeric(14,2),
         'parcel_total', coalesce(pc.total, 0)::numeric(14,2),
         'tickets', coalesce(tk.n, 0),
         'parcels', coalesce(pc.n, 0),
         'handed_in', coalesce(h.handed, 0)::numeric(14,2),
         'departures_today', coalesce(dp.n, 0),
         'standby_waiting', coalesce(sb.n, 0),
         'fuel_fills', coalesce(fu.n, 0),
         'fuel_litres', coalesce(fu.litres, 0)::numeric(12,2),
         'fuel_total', coalesce(fu.cost, 0)::numeric(14,2),
         'fuel_flagged', coalesce(fl.n, 0),
         'fuel_flagged_buses', coalesce(fl.plates, '[]'::jsonb)
       ) as extra
  from public.tenants t
 cross join bounds b
  left join lateral (
    select count(*) as n, sum(tt.fare) as total,
           sum(tt.fare) filter (where tt.method = 'cash') as cash,
           sum(tt.fare) filter (where tt.method = 'telebirr') as telebirr,
           sum(tt.fare) filter (where tt.method not in ('cash', 'telebirr')) as other
      from public.tr_tickets tt
     where tt.tenant_id = t.id and tt.sold_day = b.day and tt.voided_at is null
  ) tk on true
  left join lateral (
    select count(*) as n, sum(p.fee) as total,
           sum(p.fee) filter (where p.method = 'cash') as cash,
           sum(p.fee) filter (where p.method = 'telebirr') as telebirr,
           sum(p.fee) filter (where p.method not in ('cash', 'telebirr')) as other
      from public.tr_parcels p
     where p.tenant_id = t.id and p.sold_day = b.day and p.status <> 'cancelled'
  ) pc on true
  left join lateral (
    select sum(ch.amount) as handed
      from public.tr_cash_handovers ch
     where ch.tenant_id = t.id and ch.day = b.day and ch.reversed_at is null
  ) h on true
  left join lateral (
    select count(*) as n from public.tr_parcels p where p.tenant_id = t.id and p.status = 'arrived'
  ) wt on true
  left join lateral (
    select count(*) as n from public.tr_departures d where d.tenant_id = t.id and d.departs_day = b.day and d.status <> 'cancelled'
  ) dp on true
  left join lateral (
    select count(*) as n, sum(s.fare) as total,
           sum(s.fare) filter (where s.method = 'cash') as cash,
           sum(s.fare) filter (where s.method = 'telebirr') as telebirr,
           sum(s.fare) filter (where s.method not in ('cash', 'telebirr')) as other
      from public.tr_standby s
     where s.tenant_id = t.id and s.sold_day = b.day and s.status = 'waiting'
  ) sb on true
  left join lateral (
    select count(*) as n, sum(f.litres) as litres, sum(f.cost) as cost
      from public.tr_fuel_logs f where f.tenant_id = t.id and f.filled_on = b.day
  ) fu on true
  left join lateral (
    select count(*) as n, jsonb_agg(q.plate order by q.plate) filter (where q.rn <= 5) as plates
      from (
        select v.plate, row_number() over (order by v.plate) as rn
          from public.tr_vehicles v
         where v.tenant_id = t.id
           and exists (
             select 1 from public.tr_fuel_logs f
              cross join lateral private.tr_fuel_judge(f.id) j
              where f.tenant_id = t.id and f.bus_id = v.id and f.filled_on = b.day and j.flagged
           )
      ) q
  ) fl on true
 where t.vertical = 'transport';

revoke all on public.tr_owner_summary from public, anon, authenticated;
grant select on public.tr_owner_summary to authenticated, service_role;
