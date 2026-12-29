// Picks the payment provider. To add another one, implement PaymentProvider (./types.ts)
// and add a case here; then set PAYMENT_PROVIDER in the environment.
import { StripeProvider } from "./stripe";
import { TestProvider } from "./test";
import type { PaymentProvider } from "./types";

let provider: PaymentProvider | null = null;

export function payments(): PaymentProvider {
  if (provider) return provider;
  const which = process.env.PAYMENT_PROVIDER ?? "stripe";
  switch (which) {
    case "stripe": {
      const key = process.env.STRIPE_SECRET_KEY;
      if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
      provider = new StripeProvider(key, process.env.STRIPE_WEBHOOK_SECRET);
      return provider;
    }
    case "test":
      provider = new TestProvider();
      return provider;
    default:
      throw new Error(`Unknown PAYMENT_PROVIDER: ${which}`);
  }
}

export type { PaymentProvider, PaymentEvent } from "./types";
