# Sample Tours – Tour & Transfer Booking Website

A multilingual website for selling airport transfers, private driver tours and taxi bookings, with a built-in admin panel.
Customers choose a service, vehicle and date, sign in, and pay online. Staff manage prices, content, bookings and payments
from the admin site. Works on phones first, in 14 languages.

## Features
- **Booking flow:** airport pick-up / drop-off, private driver tour (by hours), city cab. Vehicle choice, extras (child seat…),
  contact details, payment method, confirmation page and booking numbers.
- **Server-side pricing:** every price is recomputed by the backend from the same rules the site uses; prices from the browser
  are never trusted.
- **Accounts:** e-mail sign-up and sign-in, password reset, optional Google sign-in, booking history and loyalty points.
- **Admin panel:** content in every language, prices and rules, extras and surcharges, vehicles, images and hero videos,
  e-mail templates, payment keys, bookings, notices, links, brand and font, currencies, staff roles, live alerts, backup.
- **14 languages**, with optional auto-translation of admin edits.
- **Two addresses from one deployment:** a customer site and an admin site (`admin.` host).

Details are in [docs/FEATURES.md](docs/FEATURES.md).

## Run it in 30 seconds (no database)
```
python -m http.server 8000
```
Open `http://localhost:8000` for the site and `http://localhost:8000/admin.html` for the admin panel.
With `js/backend-config.js` left empty the site runs in **demo mode**: accounts, bookings and admin edits are stored in the
browser, and payments are simulated.

| Demo sign-in | Password | Role |
|---|---|---|
| admin@example.com | admin1234 | admin |
| manager@example.com | manager1234 | manager |
| staff@example.com | staff1234 | staff |
| customer@example.com | demo1234 | customer |

Not available in demo mode: real card payments, e-mails, Google sign-in and auto-translation.

## Build stack
- Static HTML, CSS and vanilla JavaScript (no build step)
- Supabase: Postgres with row-level security, Auth, Storage, Realtime, Edge Functions (Deno / TypeScript)
- Stripe Checkout for payments (other gateways plug in under `supabase/functions/_shared/payments/`)
- Resend for e-mail, Anthropic API for optional translation
- Cloudflare Pages (with a Pages middleware for the customer/admin host split)

## Project layout
| Path | Purpose |
|---|---|
| `index.html`, `css/`, `js/app.js` | Customer site |
| `admin.html`, `js/admin.js`, `js/admin-extra.js` | Admin panel |
| `js/backend.js`, `js/backend-config.js` | Backend adapter (Supabase, or demo mode) and its settings |
| `js/data.js`, `js/price-rules.js` | Shipped content and the price rules shared with the server |
| `js/i18n.js`, `js/content-i18n.js`, `js/lang/` | Translation sources and generated language packs |
| `supabase/migrations/` | Database schema and security rules |
| `supabase/functions/` | Edge Functions: checkout, Stripe webhook, admin bookings, payment status, translate |
| `scripts/` | Setup, catalog and language-pack generators |
| `functions/_middleware.js` | Cloudflare Pages middleware |
| `emails/` | HTML e-mail designs |

## Connect a real backend
See [docs/SETUP.md](docs/SETUP.md).
