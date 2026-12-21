#!/usr/bin/env node
/* =========================================================================
   SAMPLE TOURS – one-command Supabase setup (Management API, no dashboard clicks)

   Creates (or reuses) the homepage's own Supabase project, runs the schema,
   configures Auth (site URL, redirect URLs, Google), stores the server secrets,
   deploys the 4 Edge Functions, writes js/backend-config.js and makes the
   admin account admin.

   Usage (values in "…" are examples):
     SUPABASE_ACCESS_TOKEN=sbp_…            # supabase.com → Account → Access Tokens (account owner@example.com)
     SITE_URL=https://example.com         # customer homepage
     ADMIN_URL=https://admin.example.com  # admin address (see functions/_middleware.js)
     [SUPABASE_PROJECT_REF=abcd…]           # reuse a project; omitted → creates "tour-site" (Sydney)
     [ADMIN_EMAIL=admin@example.com]      # made admin if that account has signed in once
     [GOOGLE_CLIENT_ID=… GOOGLE_CLIENT_SECRET=…]
     [STRIPE_SECRET_KEY=sk_… STRIPE_WEBHOOK_SECRET=whsec_… RESEND_API_KEY=re_… EMAIL_FROM="Sample Tours <booking@example.com>" ANTHROPIC_API_KEY=sk-ant-…]
     node scripts/supabase-setup.mjs
   Safe to re-run (e.g. later with the Stripe keys added).
   ========================================================================= */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { authEmailConfig } from './auth-email-templates.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const E = process.env;
const API = 'https://api.supabase.com/v1';
const NAME = 'tour-site';
const die = (m) => { console.error(`✖ ${m}`); process.exit(1); };
if (!E.SUPABASE_ACCESS_TOKEN) die('SUPABASE_ACCESS_TOKEN is required');
if (!E.SITE_URL) die('SITE_URL is required (customer homepage address)');
const SITE_URL = E.SITE_URL.replace(/\/$/, '');
const ADMIN_URL = (E.ADMIN_URL || '').replace(/\/$/, '');

async function api(method, p, body) {
  const res = await fetch(API + p, {
    method,
    headers: { Authorization: `Bearer ${E.SUPABASE_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${p} → ${res.status} ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* 1 ─ project */
let ref = E.SUPABASE_PROJECT_REF;
if (!ref) {
  const projects = await api('GET', '/projects');
  const found = projects.find((p) => p.name === NAME);
  if (found) { ref = found.id; console.log(`• Reusing project ${NAME} (${ref})`); }
  else {
    const orgs = await api('GET', '/organizations');
    const org = E.SUPABASE_ORG_ID || (orgs[0] && (orgs[0].slug || orgs[0].id));
    if (!org) die('No Supabase organization found for this token');
    const dbPass = randomBytes(18).toString('base64url');
    const p = await api('POST', '/projects', { name: NAME, organization_id: org, region: 'ap-southeast-2', db_pass: dbPass });
    ref = p.id;
    console.log(`• Created project ${NAME} (${ref}) in Sydney.\n  Database password (store it somewhere safe – shown once): ${dbPass}`);
  }
}
process.stdout.write('• Waiting for the project to be ready');
for (let i = 0; i < 90; i++) {
  const p = await api('GET', `/projects/${ref}`);
  if (p.status === 'ACTIVE_HEALTHY') break;
  if (i === 89) die(`project status is still ${p.status}`);
  process.stdout.write('.'); await sleep(5000);
}
console.log(' ready');

/* 2 ─ schema */
for (const f of readdirSync(path.join(ROOT, 'supabase/migrations')).filter((n) => n.endsWith('.sql')).sort()) {
  await api('POST', `/projects/${ref}/database/query`, { query: readFileSync(path.join(ROOT, 'supabase/migrations', f), 'utf8') });
}
console.log('• Schema applied (tour_* tables, policies, storage bucket, realtime)');

/* 3 ─ public keys → js/backend-config.js */
const keys = await api('GET', `/projects/${ref}/api-keys`);
const anon = (keys.find((k) => k.name === 'anon') || {}).api_key;
if (!anon) die('anon key not found');
const cfgFile = path.join(ROOT, 'js/backend-config.js');
let cfg = readFileSync(cfgFile, 'utf8');
cfg = cfg.replace(/supabaseUrl: '[^']*'/, `supabaseUrl: 'https://${ref}.supabase.co'`)
  .replace(/supabaseAnonKey: '[^']*'/, `supabaseAnonKey: '${anon}'`)
  .replace(/siteUrl: '[^']*'/, `siteUrl: '${SITE_URL}'`);
writeFileSync(cfgFile, cfg);
console.log('• js/backend-config.js updated (URL + public anon key)');

/* 4 ─ auth */
const redirects = [SITE_URL, `${SITE_URL}/**`, ADMIN_URL, ADMIN_URL && `${ADMIN_URL}/**`, 'http://localhost:8000/**', ...(E.EXTRA_REDIRECTS || '').split(',')].filter(Boolean);
// branded confirmation / reset e-mails in the customer's language (scripts/auth-email-templates.mjs)
const auth = { site_url: SITE_URL, uri_allow_list: redirects.join(','), external_email_enabled: true, mailer_autoconfirm: false };
if (E.GOOGLE_CLIENT_ID && E.GOOGLE_CLIENT_SECRET) Object.assign(auth, { external_google_enabled: true, external_google_client_id: E.GOOGLE_CLIENT_ID, external_google_secret: E.GOOGLE_CLIENT_SECRET });
await api('PATCH', `/projects/${ref}/config/auth`, auth);
try {
  await api('PATCH', `/projects/${ref}/config/auth`, authEmailConfig());
  console.log('• Branded 14-language confirmation / reset e-mails installed');
} catch (err) {
  console.log('  (custom auth e-mails need custom SMTP on the free plan – set SMTP in Supabase, then re-run)');
}
console.log(`• Auth configured (email${auth.external_google_enabled ? ' + Google' : ' – Google pending: set GOOGLE_CLIENT_ID/SECRET and re-run'})`);

/* 5 ─ server secrets */
const SECRET_NAMES = ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'RESEND_API_KEY', 'EMAIL_FROM', 'ANTHROPIC_API_KEY', 'PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET'];
const secrets = [{ name: 'SITE_URL', value: SITE_URL }, ...SECRET_NAMES.filter((n) => E[n]).map((name) => ({ name, value: E[name] }))];
await api('POST', `/projects/${ref}/secrets`, secrets);
console.log(`• Secrets set: ${secrets.map((s) => s.name).join(', ')}`);
const missing = SECRET_NAMES.slice(0, 5).filter((n) => !E[n]);
if (missing.length) console.log(`  (not yet set: ${missing.join(', ')} – payments/emails/translate stay off until you re-run with them)`);

/* 6 ─ edge functions */
for (const [fn, extra] of [['create-checkout', []], ['stripe-webhook', ['--no-verify-jwt']], ['admin-bookings', []], ['translate', []]]) {
  const r = spawnSync('npx', ['-y', 'supabase@2', 'functions', 'deploy', fn, '--project-ref', ref, '--use-api', ...extra], { cwd: ROOT, stdio: 'inherit', env: E });
  if (r.status !== 0) die(`deploy ${fn} failed`);
}
console.log('• Edge Functions deployed');

/* 7 ─ admin account */
if (E.ADMIN_EMAIL) {
  const out = await api('POST', `/projects/${ref}/database/query`, { query: `select public.tour_make_admin('${E.ADMIN_EMAIL.replace(/'/g, "''")}') as result;` });
  console.log(`• ${out && out[0] ? out[0].result : 'admin update sent'}`);
}

console.log(`
Done. Next:
  • Stripe webhook URL: https://${ref}.supabase.co/functions/v1/stripe-webhook
  • Google OAuth redirect URI: https://${ref}.supabase.co/auth/v1/callback
  • Commit + push js/backend-config.js so the site connects.`);
