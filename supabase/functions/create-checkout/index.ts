// POST { svc, date, time, airport|city, country, dest|hours|pickup+dropoff, pax, bags, vehicle, contact, pay, lang }
// → { url, bookingId }   Signed-in customers only. Price is computed here, never taken from the browser.
import { handle, json, PublicError } from '../_shared/http.ts';
import { admin, loadConfig, requireUser } from '../_shared/db.ts';
import { enabledMethods, quote } from '../_shared/pricing.ts';
import { providerFor } from '../_shared/payments/index.ts';
import { loadSecrets } from '../_shared/secrets.ts';

const SITE_URL = (Deno.env.get('SITE_URL') ?? '').replace(/\/$/, '');
const SVC_TITLE = { airport: 'Airport Transfer', tour: 'Private Driver Tour', cab: 'Book My Cab' } as const;
const DIR_TITLE: Record<string, string> = { pickup: 'Airport pickup', dropoff: 'Airport drop-off' };

Deno.serve(handle(async (req) => {
  if (req.method !== 'POST') throw new PublicError('method_not_allowed', 405);
  const { user } = await requireUser(req);
  const cfg = await loadConfig();
  const q = quote(await req.json().catch(() => null), cfg);

  if (!enabledMethods(cfg).includes(q.method)) throw new PublicError('method_unavailable');
  const provider = providerFor(q.method);
  if (!provider) throw new PublicError('method_unavailable');
  const secrets = await loadSecrets();
  if (!provider.configured(secrets)) throw new PublicError(q.method === 'PayPal' ? 'method_unavailable' : 'payments_unavailable', 503);

  const { data: row, error } = await admin.from('tour_bookings').insert({
    svc: q.svc, user_id: user.id, email: q.contact.email, lang: q.lang,
    service_date: q.date, service_time: q.time, pax: q.pax, bags: q.bags,
    vehicle_id: q.vehicleId, vehicle_name: q.vehicleName, pay_method: q.method,
    amount_aud: q.aud, onsite_text: q.onsite, points: q.points, details: q.details, provider: provider.id,
  }).select('id').single();
  if (error) throw error;

  const d = q.details as Record<string, string | number>;
  const where = q.svc === 'tour' ? `${d.city} · ${d.hours}h` : `${d.from} → ${d.to}`;
  const session = await provider.createCheckout({
    bookingId: row.id,
    email: user.email ?? q.contact.email,
    lang: q.lang,
    method: q.method,
    amountAud: q.aud,
    title: `${q.dir ? DIR_TITLE[q.dir] : SVC_TITLE[q.svc]} – ${q.vehicleName}`,
    description: `${q.date} ${q.time} · ${where} · ${q.pax} pax. Pay to driver on the day: ${q.onsite}`.slice(0, 480),
    successUrl: `${SITE_URL}/#/thanks/b/${row.id}`,
    cancelUrl: `${SITE_URL}/#/resume`,
  }, secrets);
  await admin.from('tour_bookings').update({ provider_session: session.sessionId }).eq('id', row.id);
  return json({ url: session.url, bookingId: row.id });
}));
