import type { Metadata, Viewport } from "next";
import { Anybody, Instrument_Sans, Noto_Sans_Ethiopic } from "next/font/google";
import type { ReactNode } from "react";
import { LangProvider } from "@/components/words";
import { getLang, getWords } from "@/lib/lang";
import { SHOP } from "@/lib/products";
import "./globals.css";

const display = Anybody({ subsets: ["latin"], axes: ["wdth"], variable: "--font-anybody" });
const text = Instrument_Sans({ subsets: ["latin"], variable: "--font-instrument" });
// Only downloaded by a page that has Amharic letters on it.
const ethiopic = Noto_Sans_Ethiopic({ subsets: ["ethiopic"], variable: "--font-ethiopic", preload: false });

export const generateMetadata = async (): Promise<Metadata> => ({
  title: SHOP.name,
  description: (await getWords()).t("Clothes, bags, accessories and beauty from {shop}.", { shop: SHOP.name }),
});
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#ffffff" };

export default async function Layout({ children }: { children: ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} suppressHydrationWarning className={`${display.variable} ${text.variable} ${ethiopic.variable}`}>
      <body><LangProvider lang={lang}>{children}</LangProvider></body>
    </html>
  );
}
