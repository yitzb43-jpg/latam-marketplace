import type { NextConfig } from "next";

// Pages that look the same for everyone who isn't logged in. Netlify keeps a copy of each for a
// minute (and may show it for 4 more while it fetches a new one), so most visits run no code.
// Checkout, orders and everything private are never kept. Prices and stock are checked again at
// checkout, so a slightly old page can't cause a wrong order.
const PUBLIC_PAGES = ["/", "/products", "/products/:id", "/suppliers/:id", "/how-it-works", "/photo-credits"];
const LOGIN_COOKIE = `sb-${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://localhost").hostname.split(".")[0]}-auth-token`;
const loginCookies = [LOGIN_COOKIE, `${LOGIN_COOKIE}.0`];

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      { source: "/samples/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=2592000" }] },
      ...PUBLIC_PAGES.flatMap((source) => [
        // A separate copy for each login, cart and language, so nobody sees someone else's page.
        { source, headers: [{ key: "Netlify-Vary", value: `query,header=accept-language,cookie=${loginCookies.join("|")}|cart|lang` }] },
        {
          source,
          missing: loginCookies.map((key) => ({ type: "cookie" as const, key })),
          headers: [{ key: "Netlify-CDN-Cache-Control", value: "public, max-age=60, stale-while-revalidate=240, durable" }],
        },
      ]),
    ];
  },
};

export default nextConfig;
