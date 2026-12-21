// A payment provider turns a priced booking into a hosted payment page, and later
// tells the webhook which booking a provider event belongs to.
import type { Secrets } from '../secrets.ts';

export interface CheckoutInput {
  bookingId: string;
  email: string;
  lang: string;
  method: string;          // 'Credit Card' | 'Apple Pay' | 'Google Pay' | 'Alipay' | 'WeChat Pay' | 'PayPal'
  amountAud: number;
  title: string;           // e.g. "Airport pickup – Sedan or SUV"
  description: string;     // e.g. "31 Oct 2026 10:00 · Haneda (HND) → Tokyo"
  successUrl: string;
  cancelUrl: string;
}
export interface CheckoutResult { url: string; sessionId: string }

export interface PaymentProvider {
  id: string;
  /** false when this provider's keys are not set — checkout is refused with a clear error */
  configured(secrets: Secrets): boolean;
  supports(method: string): boolean;
  createCheckout(input: CheckoutInput, secrets: Secrets): Promise<CheckoutResult>;
}
export type { Secrets };
