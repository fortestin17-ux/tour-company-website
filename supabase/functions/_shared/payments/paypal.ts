// PayPal – placeholder provider so PayPal (or any other gateway) can be connected later
// without touching the site or the booking flow.
//
// To connect PayPal:
//   1. Set PayPal's client id/secret in admin → Payments (or as function secrets).
//   2. Implement createCheckout(): POST /v2/checkout/orders (intent CAPTURE, amount in AUD,
//      custom_id = bookingId, return_url = successUrl, cancel_url = cancelUrl) and return the
//      "payer-action" link as `url`.
//   3. Add a webhook function for PAYMENT.CAPTURE.COMPLETED that calls finalizePaidBooking()
//      (supabase/functions/_shared/bookings.ts) with the booking id from custom_id.
//   4. Turn PayPal on in admin → Payments.
import type { PaymentProvider } from './types.ts';

export const paypalProvider: PaymentProvider = {
  id: 'paypal',
  configured: (s) => !!(s.paypal_client_id && s.paypal_client_secret) && false, // flip to true once createCheckout() is implemented
  supports: (method) => method === 'PayPal',
  createCheckout() {
    return Promise.reject(new Error('PayPal provider not implemented yet'));
  },
};
