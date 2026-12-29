"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

// While the next page loads: a thin bar at the top, and a spinner on the button that was tapped.
export function MovingOn() {
  const here = `${usePathname()}?${useSearchParams()}`;
  useEffect(() => {
    const root = document.documentElement;
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    const start = (what: Element | null) => {
      root.dataset.moving = "yes";
      what?.setAttribute("data-busy", "true");
      giveUp = setTimeout(stop, 10_000);
    };
    const stop = () => {
      clearTimeout(giveUp);
      delete root.dataset.moving;
      document.querySelectorAll("a[data-busy], form[role=search] [data-busy]").forEach((e) => e.removeAttribute("data-busy"));
    };
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.("a");
      if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.origin !== location.origin) return;
      if (a.pathname === location.pathname && a.search === location.search) return;
      start(a);
    };
    const search = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      if (!form.getAttribute("action")?.startsWith("/products")) return;
      const next = new URLSearchParams(new FormData(form) as unknown as Record<string, string>).toString();
      if (location.pathname !== "/products" || next !== location.search.slice(1)) start(null);
    };
    document.addEventListener("click", click, true);
    document.addEventListener("submit", search, true);
    return () => {
      stop();
      document.removeEventListener("click", click, true);
      document.removeEventListener("submit", search, true);
    };
  }, [here]);
  return <div aria-hidden className="moving-bar" />;
}
