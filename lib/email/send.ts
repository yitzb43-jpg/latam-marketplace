// The email service. To use another one, add a case here and set EMAIL_PROVIDER.
export type Email = { to: string; subject: string; html: string; text: string };

export const emailIsOn = () => (process.env.EMAIL_PROVIDER || "off") !== "off";

// `key` stays the same when a send is retried, so the service can drop a duplicate.
export async function send(email: Email, key: string) {
  switch (process.env.EMAIL_PROVIDER) {
    case "resend": {
      const response = await fetch(`${process.env.RESEND_API_URL || "https://api.resend.com"}/emails`, {
        method: "POST",
        headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json", "idempotency-key": key },
        body: JSON.stringify({ from: process.env.EMAIL_FROM, ...email, to: [email.to] }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`resend ${response.status}: ${(await response.text()).slice(0, 300)}`);
      return;
    }
    default:
      throw new Error(`Unknown EMAIL_PROVIDER: ${process.env.EMAIL_PROVIDER}`);
  }
}
