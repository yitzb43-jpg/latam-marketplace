// Pretend payments for demos and testing: no real money ever moves and no account is needed.
// Turned on only by PAYMENT_PROVIDER=test, and the site shows a "test mode" banner while it is.
import type { PaymentProvider } from "./types";

export class TestProvider implements PaymentProvider {
  readonly name = "test";

  async createPayment({ orderId }: Parameters<PaymentProvider["createPayment"]>[0]) {
    return { providerPaymentId: `test_pay_${orderId}`, clientSecret: null };
  }
  async refund({ orderId }: Parameters<PaymentProvider["refund"]>[0]) {
    return { refundId: `test_refund_${orderId}`, completed: true };
  }
  async payOutSupplier({ orderId }: Parameters<PaymentProvider["payOutSupplier"]>[0]) {
    return { transferId: `test_transfer_${orderId}` };
  }
  async onboardSupplier({ companyId, returnUrl }: Parameters<PaymentProvider["onboardSupplier"]>[0]) {
    return { payoutAccountId: `test_account_${companyId}`, setupUrl: returnUrl };
  }
  async parseWebhook(): Promise<never> {
    throw new Error("the test provider has no webhooks");
  }
}
