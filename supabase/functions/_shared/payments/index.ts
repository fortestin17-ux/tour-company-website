import type { PaymentProvider } from './types.ts';
import { stripeProvider } from './stripe.ts';
import { paypalProvider } from './paypal.ts';

const PROVIDERS: PaymentProvider[] = [stripeProvider, paypalProvider];

export function providerFor(method: string): PaymentProvider | undefined {
  return PROVIDERS.find((p) => p.supports(method));
}
export type { PaymentProvider };
