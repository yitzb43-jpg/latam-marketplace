// The ONE plug-in point for payments.
//
// Everything else in the app (checkout, delivery, refunds, the webhook) talks to this
// interface, never to Stripe directly. To switch providers (another processor, a licensed
// escrow service, or your own), write a new file that implements PaymentProvider and
// register it in ./index.ts. The database and the rest of the app don't change.

export type Money = { amountCents: number; currency: string };

export interface PaymentProvider {
  /** Short id stored on each order, e.g. "stripe". */
  readonly name: string;

  /** Start collecting payment for an order. Must be safe to call twice with the same key. */
  createPayment(input: Money & { orderId: string; idempotencyKey: string }): Promise<{
    providerPaymentId: string;
    /** What the checkout page needs to show the payment form (for Stripe: client secret). */
    clientSecret: string | null;
  }>;

  /** Give money back to the buyer. restock = put the items back on sale once it succeeds. */
  refund(input: {
    orderId: string;
    providerPaymentId: string;
    amountCents?: number; // omit for a full refund
    restock: boolean;
    reason: string;
    idempotencyKey: string;
  }): Promise<{
    refundId: string;
    /** True when the money is already on its way back; false when the webhook will say so later. */
    completed: boolean;
  }>;

  /** Send the supplier their share of a delivered order. */
  payOutSupplier(input: Money & {
    orderId: string;
    payoutAccountId: string;
    providerPaymentId: string;
    idempotencyKey: string;
  }): Promise<{ transferId: string }>;

  /** Create (first time) the supplier's payout account and return a setup link. */
  onboardSupplier(input: {
    companyId: string;
    country: string;
    legalName: string;
    existingAccountId: string | null;
    returnUrl: string;
    refreshUrl: string;
  }): Promise<{ payoutAccountId: string; setupUrl: string }>;

  /**
   * Check a webhook really came from the provider and translate it into the app's own
   * events. Throw if the signature is wrong.
   */
  parseWebhook(request: Request): Promise<PaymentEvent>;
}

// The provider-neutral events the app reacts to.
export type PaymentEvent = { eventId: string } & (
  | { type: "payment_succeeded"; orderId: string; providerPaymentId: string; amountCents: number; currency: string }
  /** A slow payment (bank transfer) has started and will clear in a few days. */
  | { type: "payment_processing"; orderId: string }
  /** final = the payment can't be tried again. */
  | { type: "payment_failed"; orderId: string; final: boolean }
  | { type: "refund_succeeded"; providerPaymentId: string; refundId: string; amountCents: number; restock: boolean }
  | { type: "dispute_opened"; providerPaymentId: string }
  | { type: "payout_account_updated"; payoutAccountId: string; payoutsEnabled: boolean }
  | { type: "ignored" }
);
