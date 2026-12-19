"use client";
import { useRouter } from "next/navigation";
import { createContext, useContext, useMemo, useTransition, type ReactNode } from "react";
import { setLanguage } from "@/app/actions";
import { SHOP_AM } from "@/lib/am-shop";
import { LANGS, words, type Lang, type ShopKey } from "@/lib/words";

const Context = createContext<Lang>("en");
export const LangProvider = ({ lang, children }: { lang: Lang; children: ReactNode }) => <Context value={lang}>{children}</Context>;
export const useLang = () => useContext(Context);
export function useWords() {
  const lang = useLang();
  return useMemo(() => words<ShopKey>(lang, SHOP_AM), [lang]);
}

/** Shows the other language, in that language. reload = load the page again, because the shop's moving parts are measured once. */
export function LangSwitch({ reload }: { reload?: boolean }) {
  const other = useLang() === "am" ? "en" : "am", [busy, start] = useTransition(), router = useRouter();
  return (
    <button type="button" className="lang" lang={other} disabled={busy} onClick={() => start(async () => {
      try { await setLanguage(other); } catch { return; } // no internet: nothing has changed
      if (reload) location.reload(); else router.refresh();
    })}>{LANGS[other]}</button>
  );
}
