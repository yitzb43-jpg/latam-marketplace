import type { Metadata } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import { Suspense, ViewTransition } from "react";
import { Footer, Header } from "@/components/chrome";
import { MovingOn } from "@/components/moving-on";
import { SITE_NAME, siteUrl } from "@/lib/config";
import { LangProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const grotesk = Space_Grotesk({ variable: "--font-grotesk", subsets: ["latin"] });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: `${SITE_NAME}: ${t("wholesale direct from Latin America")}`, template: `%s | ${SITE_NAME}` },
    description: t("US businesses buy wholesale from verified suppliers in Mexico and South America. Full price up front, payment held until delivery."),
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const t = await getT();
  return (
    <html lang={t.lang} dir={t.dir} className={`${inter.variable} ${grotesk.variable} antialiased`}>
      <body className="flex min-h-screen flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:p-3">{t("Skip to content")}</a>
        <LangProvider lang={t.lang}>
        <Suspense><MovingOn /></Suspense>
        <Header />
        <main id="main" className="flex-1"><ViewTransition default="page-swap"><div>{children}</div></ViewTransition></main>
        <Footer />
        </LangProvider>
      </body>
    </html>
  );
}
