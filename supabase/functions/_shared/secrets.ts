// Keys set in admin → Payments (table tour_secrets, readable only by the service role),
// falling back to Supabase function secrets (`supabase secrets set …`) when not set there.
import { admin } from './db.ts';

export type Secrets = Record<string, string | undefined>;
const ENV_FALLBACK: Record<string, string> = {
  stripe_secret_key: 'STRIPE_SECRET_KEY',
  stripe_webhook_secret: 'STRIPE_WEBHOOK_SECRET',
  resend_api_key: 'RESEND_API_KEY',
  email_from: 'EMAIL_FROM',
  anthropic_api_key: 'ANTHROPIC_API_KEY',
  paypal_client_id: 'PAYPAL_CLIENT_ID',
  paypal_client_secret: 'PAYPAL_CLIENT_SECRET',
};

export async function loadSecrets(): Promise<Secrets> {
  const out: Secrets = {};
  const { data, error } = await admin.from('tour_secrets').select('name, value');
  if (error) console.error('[secrets]', error.message);
  for (const row of data ?? []) out[row.name] = row.value;
  for (const [name, env] of Object.entries(ENV_FALLBACK)) if (!out[name]) out[name] = Deno.env.get(env) ?? undefined;
  return out;
}
