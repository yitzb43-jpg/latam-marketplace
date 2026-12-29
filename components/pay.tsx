"use client";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import type { Stripe } from "@stripe/stripe-js";
// "pure" loads Stripe's code only when a real payment form is shown.
import { loadStripe } from "@stripe/stripe-js/pure";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/client";

// "Set aside for you for 14:52". When it reaches zero the page reloads and shows what happened.
export function HoldTimer({ until }: { until: string }) {
  const t = useT();
  const router = useRouter();
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => {
      const seconds = Math.max(0, Math.floor((new Date(until).getTime() - Date.now()) / 1000));
      setLeft(seconds);
      if (seconds === 0) { clearInterval(timer); router.refresh(); }
    };
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until, router]);
  return (
    <p className="rounded-[10px] bg-[#fff3cc] px-4 py-3 text-[#6b4a00]">
      <b>{left === null ? t("Your items are set aside for you.") : t("Your items are set aside for you for {time}.", { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` })}</b>{" "}{t("Nobody else can buy them while you pay.")}</p>
  );
}

let stripe: Promise<Stripe | null> | undefined;

export function StripePay({ clientSecret, publishableKey, label, returnUrl }: { clientSecret: string; publishableKey: string; label: string; returnUrl: string }) {
  stripe ??= loadStripe(publishableKey);
  return (
    <Elements stripe={stripe} options={{ clientSecret, appearance: { variables: { colorPrimary: "#0b5d4e", borderRadius: "8px" } } }}>
      <StripeForm label={label} returnUrl={returnUrl} />
    </Elements>
  );
}

function StripeForm({ label, returnUrl }: { label: string; returnUrl: string }) {
  const t = useT();
  const stripeJs = useStripe();
  const elements = useElements();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="flex flex-col gap-4" onSubmit={async (e) => {
      e.preventDefault();
      if (!stripeJs || !elements) return;
      setBusy(true);
      setError("");
      // Only returns if something went wrong; otherwise the browser moves to returnUrl.
      const result = await stripeJs.confirmPayment({ elements, confirmParams: { return_url: returnUrl } });
      setError(result.error.message ?? t("The payment didn't go through. Please try again."));
      setBusy(false);
    }}>
      <PaymentElement />
      {error && <p role="alert" className="rounded-lg bg-orange-50 p-3 text-sm font-semibold text-rust">{error}</p>}
      <button className="btn" disabled={!stripeJs || busy}>{busy ? t("One moment…") : label}</button>
      <p className="text-center text-[13px] text-muted">{t("The amount on this button is exactly what you'll be charged. Payments are processed by Stripe; we never see your card number.")}</p>
    </form>
  );
}

// After paying, the bank's confirmation can take a few seconds to arrive: keep checking briefly.
export function CheckAgain() {
  const router = useRouter();
  useEffect(() => {
    let tries = 0;
    const timer = setInterval(() => { router.refresh(); if (++tries >= 15) clearInterval(timer); }, 2000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
