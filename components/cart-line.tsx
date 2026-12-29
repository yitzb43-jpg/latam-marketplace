"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { setCartQuantity } from "@/app/actions/cart";
import { useT } from "@/lib/i18n/client";

// The quantity box in the cart. Saves a moment after the last change.
export function CartQuantity({ variantId, quantity, name }: { variantId: string; quantity: number; name: string }) {
  const t = useT();
  const [typed, setTyped] = useState(String(quantity));
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const change = (value: string) => {
    setTyped(value);
    clearTimeout(timer.current);
    const n = Number(value);
    if (n >= 1) timer.current = setTimeout(() => start(() => setCartQuantity(variantId, n)), 500);
  };
  const step = (by: number) => change(String(Math.max(1, (Number(typed) || 1) + by)));
  const stepButton = "h-11 w-11 bg-paper text-xl transition-colors duration-200 active:bg-mint";
  return (
    <div className="flex items-center gap-4">
      <div className={`flex items-center overflow-hidden rounded-[10px] border border-field transition-opacity ${pending ? "opacity-60" : ""}`}>
        <button type="button" aria-label={t("One fewer")} onClick={() => step(-1)} className={stepButton}>−</button>
        <input aria-label={t("Quantity of {name}", { name })} inputMode="numeric" value={typed} onChange={(e) => change(e.target.value.replace(/\D/g, "").slice(0, 6))} onBlur={() => !Number(typed) && setTyped(String(quantity))} className="h-11 w-16 text-center font-bold outline-offset-[-3px]" />
        <button type="button" aria-label={t("One more")} onClick={() => step(1)} className={stepButton}>+</button>
      </div>
      <button type="button" disabled={pending} onClick={() => { clearTimeout(timer.current); start(() => setCartQuantity(variantId, 0)); }} aria-label={t("Remove {name}", { name })} className="link py-2 text-sm">{t("Remove")}</button>
    </div>
  );
}
