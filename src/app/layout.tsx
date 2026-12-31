import type { Metadata, Viewport } from "next";
import { Fraunces, Manrope } from "next/font/google";
import type { ReactNode } from "react";
import { AccountProvider } from "@/components/providers/account-provider";
import { PreferencesProvider } from "@/components/providers/preferences-provider";
import { siteConfig } from "@/config/site";
import "./globals.css";

const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], style: ["normal", "italic"] });
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: `${siteConfig.name} · Fictions interactives`, template: `%s · ${siteConfig.name}` },
  description: siteConfig.description,
  applicationName: siteConfig.name,
};

export const viewport: Viewport = {
  themeColor: "#0d0a12",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang={siteConfig.locale} className={`${fraunces.variable} ${manrope.variable} antialiased`}>
      <body className="min-h-dvh">
        <PreferencesProvider>
          <AccountProvider>{children}</AccountProvider>
        </PreferencesProvider>
      </body>
    </html>
  );
}
