// POST { action: 'status' }  – admins only.
// Tells the admin screen which payment keys are set and whether Stripe accepts them.
import { handle, json } from '../_shared/http.ts';
import { requireAdmin } from '../_shared/db.ts';
import { loadSecrets } from '../_shared/secrets.ts';
import { stripeClient } from '../_shared/payments/stripe.ts';

Deno.serve(handle(async (req) => {
  await requireAdmin(req);
  const s = await loadSecrets();
  let stripe: Record<string, unknown> = { keySet: !!s.stripe_secret_key, webhookSet: !!s.stripe_webhook_secret };
  if (s.stripe_secret_key) {
    try {
      const acct = await stripeClient(s)!.accounts.retrieve();
      stripe = {
        ...stripe,
        ok: true,
        live: !s.stripe_secret_key.startsWith('sk_test'),
        account: acct.settings?.dashboard?.display_name || acct.business_profile?.name || acct.email || acct.id,
        country: acct.country,
        chargesEnabled: acct.charges_enabled,
      };
    } catch (err) {
      stripe = { ...stripe, ok: false, error: (err as Error).message.slice(0, 200) };
    }
  }
  return json({
    stripe,
    email: { keySet: !!s.resend_api_key, from: s.email_from ?? '' },
    translate: { keySet: !!s.anthropic_api_key },
  });
}));
