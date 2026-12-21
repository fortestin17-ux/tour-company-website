// Stripe Checkout (hosted payment page).
// Key: admin → Payments (tour_secrets.stripe_secret_key), or the STRIPE_SECRET_KEY function secret.
import Stripe from 'npm:stripe@17.7.0';
import type { CheckoutInput, PaymentProvider, Secrets } from './types.ts';

export const stripeClient = (secrets: Secrets) => {
  const key = secrets.stripe_secret_key;
  return key ? new Stripe(key, { httpClient: Stripe.createFetchHttpClient() }) : null;
};

// Apple Pay / Google Pay are wallets on top of `card` – Checkout shows them on supported devices.
const TYPES: Record<string, Stripe.Checkout.SessionCreateParams.PaymentMethodType[]> = {
  'Credit Card': ['card'], 'Apple Pay': ['card'], 'Google Pay': ['card'], Alipay: ['alipay'], 'WeChat Pay': ['wechat_pay'],
};
const LOCALE: Record<string, Stripe.Checkout.SessionCreateParams.Locale> = {
  en: 'en', ko: 'ko', vi: 'vi', ja: 'ja', zh: 'zh', yue: 'zh-HK', th: 'th', id: 'id', ms: 'ms', pt: 'pt-BR', es: 'es', fr: 'fr', de: 'de',
};

export const stripeProvider: PaymentProvider = {
  id: 'stripe',
  configured: (s) => !!s.stripe_secret_key,
  supports: (method) => method in TYPES,
  async createCheckout(i: CheckoutInput, secrets: Secrets) {
    const stripe = stripeClient(secrets)!;
    const types = TYPES[i.method];
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      client_reference_id: i.bookingId,
      customer_email: i.email,
      payment_method_types: types,
      ...(types.includes('wechat_pay') ? { payment_method_options: { wechat_pay: { client: 'web' } } } : {}),
      line_items: [{
        quantity: 1,
        price_data: { currency: 'aud', unit_amount: Math.round(i.amountAud * 100), product_data: { name: i.title, description: i.description } },
      }],
      locale: LOCALE[i.lang] ?? 'auto',
      metadata: { booking_id: i.bookingId },
      payment_intent_data: { metadata: { booking_id: i.bookingId }, description: i.title },
      expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
      success_url: i.successUrl,
      cancel_url: i.cancelUrl,
    });
    return { url: session.url!, sessionId: session.id };
  },
};
