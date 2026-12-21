# Features

## Customer site
- Services: **Airport transfer** (pick-up or drop-off), **Private driver tour** (4–14 hours), **Book my cab**.
- Four-step booking: vehicle, contact details, payment method, confirmation. Sign-in is required before payment; the draft
  booking is kept and resumed after sign-in.
- Vehicle cards with passenger and luggage limits, extras (for example child seat) and automatic surcharges (peak season, night).
- Prices shown in the visitor's currency (live or manual exchange rates). Payment is always in AUD; the amount payable to the
  driver on site is shown in the local currency.
- Booking confirmation page, booking history and loyalty points for signed-in customers.
- 14 languages, hero slideshow with optional video, notices pop-up, contact and partner forms, social and messenger links.

## Accounts
E-mail sign-up with confirmation, sign-in, password reset, optional Google sign-in. Roles: customer, staff, manager, admin.

## Admin panel
Tabs are grouped by task; each has a Save button and a live preview of the customer site at real device sizes.
- **Content:** edit any text in any language; optional auto-translation into all languages on save.
- **Bookings:** paid bookings, confirm and send e-mail, resend, cancel.
- **Prices:** rules by service, place, destination or hours, and vehicle, each with a pay-now amount and an on-site amount.
  Extras and surcharges. The server re-checks every price.
- **Payments:** Stripe keys, connection check, enabled payment methods.
- **Emails:** the e-mail sent after payment (pending or confirmed), editable per language.
- **Images and Vehicles:** every photo on the site, hero videos, vehicle list with photos.
- **Brand, Font, Contact, Links, Currencies, Tour hours, Notice, Affiliates, Homepage stats, Backup.**
- **Staff** (admin only): register people as staff, manager or admin, and choose which tabs each role may use. Enforced in the
  database, not only hidden.
- **Notifications:** an alert sounds when a payment, contact message, partner application or chat tap arrives.

## Security
Row-level security on every table. Bookings are written only by Edge Functions. Payment keys are stored where only the server
can read them. The site accepts preview drafts only from its own origin or the matching `admin.` host.
