import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SHOP } from "@/lib/products";
import { TelegramBridge } from "./telegram/bridge";
import { START } from "./telegram/webapp";

export const metadata: Metadata = { title: { template: `%s, ${SHOP.name}`, default: SHOP.name }, robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <><script dangerouslySetInnerHTML={{ __html: START }} />{children}<TelegramBridge /></>;
}
