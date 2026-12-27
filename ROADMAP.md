# ROADMAP: Galmee Transport

## Buses and the door

- [x] All parcels waiting for a route go on the bus in one tap; every parcel can be listed
- [x] A cash count, report or departure that could not be read says so instead of showing nothing or zero
- [x] Several seats in one sale, for a family or a group: one ticket and code per seat, the total on the button, all slips printed together, one message with every code; also without a network, and a seat sold elsewhere meanwhile is named while the others are kept
- [x] Fuel log: litres, birr, odometer and station per fill, also without a network; each fill compared with the bus's own usual and flagged when far above; litres per week; same-day correction by owner or manager
- [x] Fuel in the week and month reports: per bus litres, birr, birr per km and what the tickets leave after fuel; in the CSV
- [x] Ticket check at the bus door: code and QR on every ticket, scan or type, seats not checked yet, second use refused; works from the list on the phone without a network
- [x] Standby places for a full departure: numbered line, slip, first in line gets a freed seat, money given back when the bus leaves without them
- [x] Tickets made from a standby place carry a check code too
- [x] A ticket let on without a network that the office list refuses later (used at another door, or voided) is shown on the phone that let it on, on the home screen and at the door, until someone has seen it
- [x] A bus that slowly drinks more: litres per 100 km of the last 30 days against the 90 days before; over 10% is shown on the fuel list and on the bus, with the litres and birr it came to
- [x] Fuel flag in the owner's evening summary, with the plates
- [x] Label for the parcel itself (58 mm): destination, waybill number large enough to read on a shelf, QR; the receiver's phone only by its last digits
- [x] Waybill QR: scan the paper or the label at the counter to open that parcel; search also finds sender and receiver by name in any script, and a phone however it is written
- [x] A page for each parcel: photo taken when it is handed in (kept on the phone until the network is back), every step with time and person, and at the end the photo to compare with and the name of whoever took it

## Planning ahead

- [x] Holidays ahead (owner and manager): for the three days before and after each holiday, last year's trips and passengers per route around the same feast (Ethiopian, Orthodox and Muslim dates), the trips on the board now and how many are still missing, with a link that opens the schedule form on that day and route; reminder on the home screen three weeks before
- [x] Charters: a whole bus hired for a wedding, a school trip or an NGO, from quote to confirmed to done, with deposit and balance, a paper to sign, a message for the customer, and a warning when a trip is planned with a bus that is away
- [x] One departure scheduled on several days at once (up to two weeks, same bus, driver, time and fare); days the bus already leaves at that time are counted, not refused
- [x] A bus or driver planned on a second trip before the first can be over is shown above the day's departures (owner and manager); how long a trip takes comes from the departed and arrived times of the last 30 days

## M-polish: everyday details

- [x] The day of a new departure is picked in the Ethiopian calendar (day, month, year) instead of a Gregorian date box; a past day is flagged
- [x] Another bus, driver or time for a departure with tickets sold: tickets, seats and codes stay good, passengers get the new time by SMS, every change is kept with its reason
- [x] Move a passenger to another seat or a later bus of the same route and fare, with the same ticket and code
- [x] Owner and manager change a fare, a bus (plate, name, seats) or a driver (name, phone) in Setup, and stop using or use again a route, bus or driver; departures already planned keep their fare and seats
- [x] Long route, bus and people names wrap; the departures board and the reports no longer scroll sideways on a phone

## M-next: Tier 1 close-out

- [x] App shell: bottom nav + tenant header
- [x] Wire departures, cash and parcels screens into the shell
- [x] Reports screen on `tr_route_report`
- [ ] Ticket SMS: shared sender consumes the `notifications` queue
- [x] Galmee design system applied (shared components, tokens, fonts, logo)

## M-after: Tier 2 and 3

- [x] Offline queue for `tr_sell_ticket` (`client_ref` already idempotent)
- [ ] Parcel arrival SMS wiring
- [x] Parcels waiting to be collected: arrived parcels not yet collected, longest waiting first, with days since arrival (over 3 days flagged)
- [x] Until the SMS sender is live: the ticket can be sent to the passenger as a message from the office phone (SMS, Telegram or copy), and an arrived parcel has a "tell the receiver" SMS from the office phone
- [x] Route and bus report by Ethiopian month, with CSV export
- [x] Departure times report (owner and manager): per route and clock time over the last 14, 30 or 60 days, trips, seats sold on average, empty seats and how full; times that fill and times under 40% flagged
- [x] Owner evening Telegram: takings and shorts per bus
- [x] Until the evening Telegram is automatic: the day's cash summary (sold, handed in, short and who was short) as a message from the cash screen, shared to Telegram or copied
- [x] Yesterday per bus on today's departures screen (owner and manager): trips, tickets, takings, how full each bus ran and any cash short at the count, short buses first
- [x] Staff invite and roles (invite by code or link, change role, deactivate)
- [x] Per-seller shortage history (last 7, 14 or 30 days: days short, total short, day by day)
- [x] Voided tickets review (owner and manager): per seller sold and voided over 7 or 30 days with the share (over 5% flagged) and the money voided, then every void with route, seat, who sold, who voided and the reason
- [x] Driver days (owner and manager): per driver and day over 7 or 14 days, trips and hours from the first departure to the last arrival; days over 14 hours flagged
- [x] Departure manifest print (passenger list for the driver and road checks)
- [x] Driver settlement slip per trip on the 58 mm printer: tickets at the office and on the bus (by how they were paid), parcels carried, trip total and the on-board cash to hand over, with signature lines
- [x] TV departure board (`/board`) for the office screen: next buses, seats left, refreshes every minute

Out of scope: online seat booking for passengers (sales stay at the window), GPS tracking. The setup screen stays as it is.

## M0: Foundation (shared pattern for all Galmee products)

- [x] Next.js App Router + TS + Tailwind + shadcn/ui scaffold; `npm run build` passes
- [x] PWA manifest, icons, offline shell; installs from Android Chrome
- [x] Supabase client (`@supabase/ssr`) with `.env.example` values; middleware session refresh
- [x] Auth: sign up, log in, log out; after first signup call `create_tenant` (vertical `transport`)
- [x] next-intl with `am`, `om`, `en`; language switcher; Ethiopic-friendly font (Noto Sans Ethiopic)
- [x] Ethiopian calendar date display helper + tests
- [x] App shell: bottom navigation on mobile, sidebar on desktop, tenant name and logo
- [x] Staff management (owner only): invite staff, set role
- [x] Generated Supabase TypeScript types committed (core, `tr_*` and `staff_*` objects; the transport data layer uses the typed client)

## M1: Core screens

- [x] ~~Customers with a balance~~ (tickets are paid at the window; regular passengers are the next line)
- [x] Regular passengers (owner and manager): people who travelled twice or more in the last 30 or 90 days, by the phone on their tickets, with trips, spend, routes and last trip; search by phone
- [x] ~~Items and stock~~ (not used by this product)
- [x] ~~Payments and credit~~ (no credit in this product; payments of a hired bus stand on the hire)
- [x] Reports: today / this week / this Ethiopian month; export CSV
- [x] Offline queue for the main money action with sync status indicator

## M2: Galmee Transport features

- [x] Ticket sale (route, departure, seat, passenger phone)
- [x] Departure board
- [x] An empty day can be scheduled like the day before or the same day last week (same routes, buses, drivers, times and fares; times already past and departures the day has are left out)
- [x] Cash handover per seller and per vehicle
- [x] Parcel (cargo) register
- [x] A boarding departure lists the parcels waiting for its route (oldest first) and loads each on this bus with one tap
- [x] Daily route report
- [x] Migration: tr_routes
- [x] Migration: tr_vehicles
- [x] Migration: tr_drivers
- [x] Migration: tr_departures
- [x] Migration: tr_tickets
- [x] Migration: tr_parcels
- [x] Migration: tr_cash_handovers
- [x] Unique (departure, seat) so a seat cannot be sold twice
- [x] End-of-day reconciliation: tickets sold vs cash handed over

## M3: Notifications

- [ ] SMS ticket to passenger
- [ ] SMS to parcel receiver on arrival
- [x] Edge Function reads the `notifications` queue and sends the Telegram messages, every minute
- [ ] The same queue sends SMS (needs the key of the SMS service)

## M4: Demo ready

- [x] Demo tenant "Galmee Transport Demo" with data: Routes from Shashamane to Hawassa, Addis Ababa, Arsi Negele, Dodola; 8 buses; a week of tickets (`supabase/demo/transport_demo_data.sql`: 4 routes, 8 vehicles and drivers, 12 departures a day from six days ago to tomorrow, about 1,350 tickets, parcels at every stage, past evenings handed in with two shortages)
- [x] Demo login for the demo business (the password is handed over privately, never committed)
- [x] The main action works in airplane mode: the screen opens cold from its kept copy, a ticket sale waits on the phone and is recorded once when the internet is back (checked in a real browser at phone size with the network cut)
- [ ] Amharic and Afaan Oromo text reviewed list in the decision log for Alpha (native speaker)

## M5: Client ready

- [x] Receipt printing (58/80 mm thermal) and Telegram receipt: the 58 mm passenger ticket and parcel waybill, printed from the sale, the ticket list and the parcel list; the ticket shared to Telegram from the office phone; and a second code on the ticket opens it on the passenger's own Telegram
- [x] Data import from Excel/CSV: routes, buses and drivers (header in English, Amharic or Afaan Oromo, sample file to download, lines already in setup skipped)
- [x] Export all tenant data to Excel
- [x] Error monitoring hook (Sentry, DSN via env): server errors from pages, routes and actions
- [x] README: setup, env vars, deploy steps

## Q: Quality and security baseline (do these inside M0 and M1, not after)

- [x] `docs/DESIGN.md` written per the frontend guidelines (palette, type with Ethiopic support, layout wireframes, reviewed against generic defaults)
- [x] Tailwind theme tokens and `next/font` fonts from DESIGN.md
- [x] `server-only` Data Access Layer in `src/server/dal/`; every Server Action validates with zod and re-checks auth + role
- [x] Security headers and CSP with nonce (the security guidelines section 5)
- [x] Cross-tenant RLS test extended to this product's tables and passing
- [x] Playwright screenshot script for 360 px and 1280 px
- [x] `npm audit` clean, Dependabot active
- [x] Self-audit (the security guidelines section 9) recorded in the dev log
- [x] Screen theme: Light, Dark or follow the phone (at the end of home on a phone, in the side bar on wide screens); kept per browser and painted by the server, so there is no flash; dark colours pass WCAG AA (contrast test, and axe in both themes in the screenshots script)
- [x] The phone's address bar follows the chosen screen theme (the header colour in light and in dark, both with media queries when following the phone)

## M-offline: a phone that opens anywhere, and a phone that is shared

- [x] Every screen a person opened by tapping also opens without a network, with its scripts, and so do today's departures, even if nobody opened them; until now only a screen loaded whole was kept, so a tapped one could answer "no internet" during a power cut
- [x] Log out removes the kept screens from the phone, also those of anyone who was logged in there before, and waits until everything recorded without a network is sent, so it never goes out under the next person's name
- [x] A broken connection never throws away what was typed in a form: the text stays, and the screen says whether it was sent or may already be saved

## M-station: passengers and receivers on the phone

- [x] Tell every passenger of a departure that the bus is late, boarding or not going: one message per phone with the new time, opened in the SMS app of the office phone; the list remembers who was told
- [x] The receivers of parcels that arrived, and a second message for parcels still here after three days
- [x] The change to give back when a ticket is paid in cash
- [x] A form that is refused keeps what was typed; a second parcel, standby place or payment from a page kept on the phone is never taken for the first one, and a fuel fill entered on a kept page gets today's date
- [x] Amounts can be typed the way they are written on paper: 1,250.50

## M-costs: what a trip costs in cash

- [x] Driver's allowance, tolls, loading and repairs paid from the fares: written on the trip (also without a network) or on the cash screen, taken off what the bus or the seller must hand over, on the settlement slip, in the week and month report and in the Excel export

## M-window: the ticket window and the evening

- [x] Find a ticket for someone who lost it or forgot the bus: by phone in any form (or its last four digits), name, or the code typed or scanned; trips ahead first, a voided ticket with its date and reason, print or send again
- [x] The board puts buses that can still be sold first, then those on the road, then what is over; one route at a time, kept from day to day
- [x] A full bus, or one that has left, names the next buses of its route with seats
- [x] My sales, for everyone who sells: the cash that should be in the drawer, counted the way the office counts it, what was paid by phone or bank, and every sale of the day; says so when entries on the phone are not sent yet
- [x] Telebirr, CBE Birr and bank payments of a day (owner and manager), in time order with seller and phone, to tick off against the company's own account; the evening cash count never sees this money
- [x] Sales per seller over 7 or 30 days: tickets, parcels, cash against Telebirr and bank; a share far above the other sellers' is marked
- [x] The report itself comes first on the report screen; the other reports are one list below it
- [x] A phone that is known offers the name given with it last time, for a passenger, a standby place, a sender or a receiver: one tap instead of typing it again
- [x] Charter payments by Telebirr or bank are in the same list; charters, their payments and every change of a departure or ticket are in the Excel export
- [x] Charters in the week and month reports: what they brought in, together and per bus, next to fuel and trip costs, and what is left; trip costs and charters per bus in the CSV

## M-papers: papers of buses and drivers

- [x] Insurance, yearly inspection, route permits and driving licences with the day they run out, the soonest first; reminder on the home screen from 30 days before; renew in place; buses and drivers with nothing written down are named

- [x] The papers are in the full Excel export

## M-reader: papers and texts the way the passenger reads them

- [x] Ticket, standby slip, waybill, hire paper and every message in the passenger's language, chosen beside the paper and kept on the phone, while the seller's screen stays in the seller's own
- [x] The departure time on tickets, slips, hire papers and messages the way it is said ("ጠዋት 1:30 (07:30)", "ganama 1:30 (07:30)"), so nobody comes six hours early or late
- [x] Tickets, waybills, slips and hire papers fill the 58 or 80 mm roll: the margins of the browser took a third of the width
- [x] A proforma for schools, offices and NGOs that hire a bus: from a hire or empty, with seats of the own routes to pick, VAT, TIN and conditions, on A4 in the customer's language, or as a text

## M-route: which route is worth it

- [x] Week and month report: trip costs per route and what one trip leaves on average, so a full bus on a dear route can be compared with a half full one on a cheap route; both in the CSV

## M-correct: written wrong, put right

- [x] A wrong name or phone on a ticket, and names, phones, description or weight of a parcel, can be corrected without a new ticket or waybill; what stood there before stays readable with who and when; after the bus has left only owner and manager.

## M-pay: the company's own subscription

- [x] Subscription page (state, price, how to pay, payments sent), a notice in the last days and the days after, and a read-only app when it is not paid: money forms are closed and say why, and what was sold without a network waits on the phone until it is paid instead of being refused

## M-drawer: money that leaves the office drawer without a sale

- [x] Expenses, what the owner took, what went to the bank and change put in are written down when they happen; a wrong one is struck out with a reason; expenses of the month by kind (owner and manager)
- [x] The office drawer on the cash screen in one figure: cash handed in and paid for charters, with what was put in or left, and how it was worked out; also in the Excel export
