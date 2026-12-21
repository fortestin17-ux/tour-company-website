// Stripe → this endpoint (Stripe dashboard → Developers → Webhooks), events:
//   checkout.session.completed, checkout.session.async_payment_succeeded,
//   checkout.session.async_payment_failed, checkout.session.expired
// Deploy with --no-verify-jwt (Stripe signs requests with STRIPE_WEBHOOK_SECRET instead).
import Stripe from 'npm:stripe@17.7.0';
import { stripeClient } from '../_shared/payments/stripe.ts';
import { admin } from '../_shared/db.ts';
import { finalizePaidBooking } from '../_shared/bookings.ts';
import { loadSecrets } from '../_shared/secrets.ts';

const crypto = Stripe.createSubtleCryptoProvider();

Deno.serve(async (req) => {
  const secrets = await loadSecrets();
  const stripe = stripeClient(secrets);
  const SECRET = secrets.stripe_webhook_secret ?? '';
  if (!stripe || !SECRET) return new Response('Stripe not configured', { status: 503 });
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(await req.text(), req.headers.get('stripe-signature') ?? '', SECRET, undefined, crypto);
  } catch (err) {
    console.error('bad signature', err);
    return new Response('Invalid signature', { status: 400 });
  }
  try {
    const s = event.data.object as Stripe.Checkout.Session;
    const id = s.metadata?.booking_id ?? s.client_reference_id;
    if (!id) return new Response('ok');
    const ref = typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id ?? s.id;
    switch (event.type) {
      case 'checkout.session.completed':
        if (s.payment_status === 'paid') await finalizePaidBooking(id, ref);
        break;                       // Alipay/WeChat may confirm later via async_payment_succeeded
      case 'checkout.session.async_payment_succeeded':
        await finalizePaidBooking(id, ref);
        break;
      case 'checkout.session.async_payment_failed':
      case 'checkout.session.expired':
        await admin.from('tour_bookings').update({ status: 'payment_failed' }).eq('id', id).eq('status', 'awaiting_payment');
        break;
    }
    return new Response('ok');
  } catch (err) {
    console.error(err);
    return new Response('error', { status: 500 }); // Stripe retries
  }
});
