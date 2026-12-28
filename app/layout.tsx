import type { Metadata } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import { Footer, Header } from "@/components/chrome";
import { SITE_NAME, siteUrl } from "@/lib/config";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const grotesk = Space_Grotesk({ variable: "--font-grotesk", subsets: ["latin"] });

export function generateMetadata(): Metadata {
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: `${SITE_NAME}: wholesale direct from Latin America`, template: `%s | ${SITE_NAME}` },
    description: "US businesses buy wholesale from verified suppliers in Mexico and South America. Full price up front, payment held until delivery.",
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${grotesk.variable} antialiased`}>
      <body className="flex min-h-screen flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:p-3">Skip to content</a>
        <Header />
        <main id="main" className="flex-1">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
