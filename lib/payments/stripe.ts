// Stripe Connect implementation of PaymentProvider.
// Model: "separate charges and transfers". The buyer pays the platform; the money is held
// in the platform's Stripe balance; after delivery the supplier's share is transferred to
// their connected (Express) account. Stripe verifies suppliers and files their 1099s.
import Stripe from "stripe";
import type { PaymentEvent, PaymentProvider } from "./types";

export class StripeProvider implements PaymentProvider {
  readonly name = "stripe";
  private client: Stripe;

  constructor(secretKey: string, private webhookSecret: string | undefined) {
    this.client = new Stripe(secretKey);
  }

  async createPayment({ orderId, amountCents, currency, idempotencyKey }: Parameters<PaymentProvider["createPayment"]>[0]) {
    const intent = await this.client.paymentIntents.create(
      {
        amount: amountCents,
        currency,
        automatic_payment_methods: { enabled: true },
        transfer_group: orderId, // links the later supplier transfer to this payment
        metadata: { order_id: orderId },
      },
      { idempotencyKey },
    );
    return { providerPaymentId: intent.id, clientSecret: intent.client_secret };
  }

  async refund({ orderId, providerPaymentId, amountCents, restock, reason, idempotencyKey }: Parameters<PaymentProvider["refund"]>[0]) {
    const refund = await this.client.refunds.create(
      {
        payment_intent: providerPaymentId,
        ...(amountCents ? { amount: amountCents } : {}),
        metadata: { order_id: orderId, restock: String(restock), reason },
      },
      { idempotencyKey },
    );
    return { refundId: refund.id, completed: refund.status === "succeeded" };
  }

  async payOutSupplier({ orderId, payoutAccountId, providerPaymentId, amountCents, currency, idempotencyKey }: Parameters<PaymentProvider["payOutSupplier"]>[0]) {
    // Tie the transfer to the buyer's charge so it only ever uses that money.
    const pi = await this.client.paymentIntents.retrieve(providerPaymentId);
    const chargeId = typeof pi.latest_charge === "string" ? pi.latest_charge : pi.latest_charge?.id;
    const transfer = await this.client.transfers.create(
      {
        amount: amountCents,
        currency,
        destination: payoutAccountId,
        transfer_group: orderId,
        ...(chargeId ? { source_transaction: chargeId } : {}),
        metadata: { order_id: orderId },
      },
      { idempotencyKey },
    );
    return { transferId: transfer.id };
  }

  async onboardSupplier({ companyId, country, legalName, existingAccountId, returnUrl, refreshUrl }: Parameters<PaymentProvider["onboardSupplier"]>[0]) {
    let accountId = existingAccountId;
    if (!accountId) {
      const account = await this.client.accounts.create(
        {
          type: "express",
          country,
          business_type: "company",
          company: { name: legalName },
          capabilities: { transfers: { requested: true } },
          // Suppliers outside the US are paid through Stripe's cross-border payouts, which use
          // the "recipient" agreement. Confirm each country with Stripe before launch.
          ...(country === "US" ? {} : { tos_acceptance: { service_agreement: "recipient" } }),
          metadata: { company_id: companyId },
        },
        { idempotencyKey: `connect-account-${companyId}` },
      );
      accountId = account.id;
    }
    const link = await this.client.accountLinks.create({
      account: accountId,
      type: "account_onboarding",
      refresh_url: refreshUrl,
      return_url: returnUrl,
    });
    return { payoutAccountId: accountId, setupUrl: link.url };
  }

  async parseWebhook(request: Request): Promise<PaymentEvent> {
    const signature = request.headers.get("stripe-signature");
    if (!signature || !this.webhookSecret) throw new Error("missing webhook signature or secret");
    // Must use the raw text body: any re-formatting breaks the signature check.
    const event = this.client.webhooks.constructEvent(await request.text(), signature, this.webhookSecret);
    const eventId = `stripe:${event.id}`;
    const piId = (p: string | { id: string } | null | undefined) => (typeof p === "string" ? p : p?.id);

    switch (event.type) {
      case "payment_intent.succeeded": {
        const pi = event.data.object;
        if (!pi.metadata.order_id) return { eventId, type: "ignored" };
        return {
          eventId,
          type: "payment_succeeded",
          orderId: pi.metadata.order_id,
          providerPaymentId: pi.id,
          amountCents: pi.amount_received,
          currency: pi.currency,
        };
      }
      case "payment_intent.processing": {
        const orderId = event.data.object.metadata.order_id;
        return orderId ? { eventId, type: "payment_processing", orderId } : { eventId, type: "ignored" };
      }
      case "payment_intent.payment_failed":
      case "payment_intent.canceled": {
        const orderId = event.data.object.metadata.order_id;
        const final = event.type === "payment_intent.canceled";
        return orderId ? { eventId, type: "payment_failed", orderId, final } : { eventId, type: "ignored" };
      }
      case "refund.created":
      case "refund.updated": {
        const refund = event.data.object;
        const paymentId = piId(refund.payment_intent);
        if (refund.status !== "succeeded" || !paymentId) return { eventId, type: "ignored" };
        return {
          eventId,
          type: "refund_succeeded",
          providerPaymentId: paymentId,
          refundId: refund.id,
          amountCents: refund.amount,
          restock: refund.metadata?.restock === "true",
        };
      }
      case "charge.dispute.created": {
        const paymentId = piId(event.data.object.payment_intent);
        return paymentId ? { eventId, type: "dispute_opened", providerPaymentId: paymentId } : { eventId, type: "ignored" };
      }
      case "account.updated": {
        const account = event.data.object;
        return {
          eventId,
          type: "payout_account_updated",
          payoutAccountId: account.id,
          payoutsEnabled: account.payouts_enabled ?? false,
        };
      }
      default:
        return { eventId, type: "ignored" };
    }
  }
}
