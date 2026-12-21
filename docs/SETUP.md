# Setup

## 1. Run locally in demo mode
No database or account is needed. Serve the folder with any static server:
```
python -m http.server 8000
```
Site: `http://localhost:8000` · Admin: `http://localhost:8000/admin.html`. Leave `supabaseUrl` and `supabaseAnonKey` in
`js/backend-config.js` empty. Demo sign-ins are listed in the README. Data lives in the browser's localStorage
(`site_demo_v1`); clear it to reset. Payments are simulated and no e-mails are sent.

## 2. Connect Supabase
Requirements: a Supabase account and its access token (Account → Access Tokens), Node 18+.

Automatic (creates or reuses a project, applies the schema, configures Auth, stores secrets, deploys the functions and writes
`js/backend-config.js`):
```
SUPABASE_ACCESS_TOKEN=sbp_... \
SITE_URL=https://example.com ADMIN_URL=https://admin.example.com \
ADMIN_EMAIL=admin@example.com \
node scripts/supabase-setup.mjs
```
Optional variables: `SUPABASE_PROJECT_REF` (reuse a project), `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`,
`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `ANTHROPIC_API_KEY`. The script is safe to re-run.

Manual: run `supabase/migrations/0001_schema.sql` then `0002_site_notices.sql` in the SQL editor, deploy the functions in
`supabase/functions/`, and put the project URL and anon key in `js/backend-config.js`.

The migrations were checked on a clean Postgres: every table has row-level security enabled.

## 3. First admin
Create a user in Supabase (Authentication → Users, tick Auto Confirm), then in the SQL editor:
```
select tour_make_admin('you@example.com');
```
Sign in at `/admin.html` with that account. Add the rest of the team under Admin → Staff.

## 4. Payments and e-mail
- **Stripe:** paste the secret key and webhook signing secret in Admin → Payments (no redeploy). Webhook URL:
  `https://<project-ref>.supabase.co/functions/v1/stripe-webhook`; events `checkout.session.completed`,
  `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`.
- **E-mail:** create a Resend API key and verified sender domain; set it in Admin → Payments. For branded sign-up and
  password-reset e-mails configure custom SMTP in Supabase (Authentication → SMTP), then re-run the setup script.
- **Google sign-in:** create a Google OAuth client (Web) with redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`,
  then re-run the setup script with the client id and secret.
- **Other gateways:** add a provider under `supabase/functions/_shared/payments/` implementing `createCheckout()`.

## 5. Deploy
Cloudflare Pages: no build command, output directory `/`. Add the customer domain and an `admin.` domain to the same project.
Set the Pages variable `SITE_URL` to the customer address. `functions/_middleware.js` serves the admin only on `admin.` hosts
(or hosts listed in `ADMIN_HOSTS`).

## 6. Maintenance
- After changing vehicles, countries or airports in `js/data.js`: `node scripts/build-catalog.js`, then redeploy `create-checkout`.
- After editing `js/i18n.js` or `js/content-i18n.js`: `node scripts/build-lang-packs.js`.
- Prices, extras and surcharges are edited in the admin and apply immediately.
