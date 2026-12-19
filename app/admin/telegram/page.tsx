import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { getWords } from "@/lib/lang";
import { rememberedPeople, telegramReady } from "@/lib/telegram";
import { forgetPerson } from "../actions";
import { ActionForm } from "../client";
import { Shell } from "../shell";
import css from "../admin.module.css";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getWords()).t("Telegram") });

export default async function TelegramPage() {
  await requireAdmin();
  const { t, rich } = await getWords();
  const people = await rememberedPeople();
  return (
    <Shell title={t("Telegram")}>
      <section className={css.card}>
        <h2>{t("Accounts that can open this admin")}</h2>
        <p>{rich("Open your bot in Telegram and tap {button}. The first time, it asks for the admin password. After that it opens by itself.", { button: <b>{t("Open admin")}</b> })}</p>
        {!telegramReady() && <p className={css.warn}>{t("The bot is not connected yet. Add TELEGRAM_BOT_TOKEN to this site's settings.")}</p>}
        {!people.length ? <p>{t("No Telegram account has signed in yet.")}</p> : (
          <ul className={css.lines}>
            {people.map((p) => (
              <li key={p.id}><span>{p.name}</span>
                <ActionForm action={forgetPerson} ask={t("Remove {name}? This account will need the password again.", { name: p.name })}><input type="hidden" name="person" value={p.id} /><button className={css.text}>{t("Remove")}</button></ActionForm></li>
            ))}
          </ul>
        )}
        <p className="note">{t("Lost a phone? Remove its account here, and it is signed out at once. Changing the admin password removes every account.")}</p>
      </section>
    </Shell>
  );
}
