-- tr_owner_summary: the transport business's row of the owner-summary contract (E3 step 11), read by the Telegram
-- bot's /today and /owed. One row per transport tenant the caller can see (security_invoker), for today in
-- Africa/Addis_Ababa.
--   tx_count               = tickets sold today (not voided) + parcels taken today (not cancelled)
--   sales_total            = ticket fares + parcel fees taken today (voided tickets and cancelled parcels left out)
--   cash_total             = of which cash
--   credit_total           = 0 (no credit sales)
--   owed_total             = cash taken today not yet handed in (cash minus today's handovers, never below 0)
--   attention_count        = parcels arrived and waiting for the receiver to collect
--   extra                  = telebirr_total, other_total, ticket_total, parcel_total, tickets, parcels, handed_in,
--                            departures_today
-- Figures only: no passenger, sender or receiver names or phones cross this view.
create or replace view public.tr_owner_summary with (security_invoker = true) as
with bounds as (
  select (now() at time zone 'Africa/Addis_Ababa')::date as day
)
select t.id as tenant_id,
       b.day,
       (coalesce(tk.n, 0) + coalesce(pc.n, 0))::integer as tx_count,
       (coalesce(tk.total, 0) + coalesce(pc.total, 0))::numeric(14,2) as sales_total,
       (coalesce(tk.cash, 0) + coalesce(pc.cash, 0))::numeric(14,2) as cash_total,
       0::numeric(14,2) as credit_total,
       greatest(coalesce(tk.cash, 0) + coalesce(pc.cash, 0) - coalesce(h.handed, 0), 0)::numeric(14,2) as owed_total,
       coalesce(wt.n, 0)::integer as attention_count,
       jsonb_build_object(
         'telebirr_total', (coalesce(tk.telebirr, 0) + coalesce(pc.telebirr, 0))::numeric(14,2),
         'other_total', (coalesce(tk.other, 0) + coalesce(pc.other, 0))::numeric(14,2),
         'ticket_total', coalesce(tk.total, 0)::numeric(14,2),
         'parcel_total', coalesce(pc.total, 0)::numeric(14,2),
         'tickets', coalesce(tk.n, 0),
         'parcels', coalesce(pc.n, 0),
         'handed_in', coalesce(h.handed, 0)::numeric(14,2),
         'departures_today', coalesce(dp.n, 0)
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
 where t.vertical = 'transport';

revoke all on public.tr_owner_summary from public, anon, authenticated;
grant select on public.tr_owner_summary to authenticated, service_role;
