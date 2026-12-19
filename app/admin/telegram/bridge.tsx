"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { downloadLink } from "../actions";
import css from "../admin.module.css";
import { useAdminWords } from "../words";
import { inTelegram, webApp } from "./webapp";

/** The page one step up, for Telegram's back button. The four main pages have none. */
function parent(path: string) {
  const parts = path.split("/").filter(Boolean); // admin, orders, 1001, receipt
  if (parts.length <= 2) return parts[1] === "telegram" ? "/admin" : null;
  if (parts[1] === "orders") return parts[3] ? `/admin/orders/${parts[2]}` : "/admin";
  return `/admin/${parts[1]}`;
}

/** Makes the admin behave like an app inside Telegram. Does nothing in a normal browser. */
export function TelegramBridge() {
  const path = usePathname(), router = useRouter(), { t } = useAdminWords(), now = useRef(t), [loaded, setLoaded] = useState(false);
  const [photo, setPhoto] = useState(""), box = useRef<HTMLDialogElement>(null);
  useEffect(() => { now.current = t; }, [t]);

  useEffect(() => {
    if (!inTelegram()) return;
    const script = Object.assign(document.createElement("script"), { src: "https://telegram.org/js/telegram-web-app.js", async: true });
    script.onload = () => {
      const app = webApp();
      if (!app) return;
      app.ready(); app.expand();
      if (app.isVersionAtLeast("6.9")) { app.setHeaderColor("#ffffff"); app.setBackgroundColor("#ffffff"); }
      if (app.isVersionAtLeast("7.7")) app.disableVerticalSwipes(); // scrolling up must not close the app
      if (app.isVersionAtLeast("7.10")) app.setBottomBarColor("#ffffff");
      setLoaded(true);
    };
    document.head.append(script);

    // Telegram cannot open new tabs or save files the way a browser does.
    async function click(e: MouseEvent) {
      const a = (e.target as Element).closest?.("a"), app = webApp();
      if (!a || !app) return;
      const url = new URL(a.href), ours = url.origin === location.origin, take = () => { e.preventDefault(); e.stopPropagation(); };
      if (a.hasAttribute("download")) {
        take();
        const link = await downloadLink(url.pathname + url.search).catch(() => null);
        if (!link) return app.showAlert(now.current("The file could not be made. Check your internet and try again."));
        const full = location.origin + link;
        if (app.isVersionAtLeast("8.0")) app.downloadFile({ url: full, file_name: `${url.pathname.split("/").at(-1)}.csv` });
        else app.openLink(full);
      } else if (ours && url.pathname.startsWith("/admin/photo/")) { take(); setPhoto(a.href); }
      else if (/^https?:$/.test(url.protocol) && (!ours || url.pathname === "/")) { take(); app.openLink(url.href); }
    }
    document.addEventListener("click", click, true);
    return () => { document.removeEventListener("click", click, true); script.remove(); };
  }, []);

  useEffect(() => { if (photo) box.current?.showModal(); else box.current?.close(); }, [photo]);

  useEffect(() => {
    const app = webApp();
    if (!loaded || !app?.isVersionAtLeast("6.1")) return;
    const up = parent(path), back = app.BackButton;
    if (!up && !photo) { back.hide(); return; } // Telegram's methods return something, which React would run as a cleanup
    const go = () => { if (photo) setPhoto(""); else router.push(up!); };
    back.onClick(go); back.show();
    return () => { back.offClick(go); };
  }, [loaded, path, photo, router]);

  return (
    <dialog ref={box} className={css.viewer} onClose={() => setPhoto("")} onClick={() => setPhoto("")}>
      {photo && <img src={photo} alt={t("The photo, full size")} />}
      <button type="button" className={css.soft}>{t("Close")}</button>
    </dialog>
  );
}
