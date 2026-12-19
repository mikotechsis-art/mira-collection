import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { rememberedPeople, telegramReady } from "@/lib/telegram";
import { forgetPerson } from "../actions";
import { ActionForm } from "../client";
import { Shell } from "../shell";
import css from "../admin.module.css";

export const metadata: Metadata = { title: "Telegram" };

export default async function TelegramPage() {
  await requireAdmin();
  const people = await rememberedPeople();
  return (
    <Shell title="Telegram">
      <section className={css.card}>
        <h2>Accounts that can open this admin</h2>
        <p>Open your bot in Telegram and tap <b>Open admin</b>. The first time, it asks for the admin password. After that it opens by itself.</p>
        {!telegramReady() && <p className={css.warn}>The bot is not connected yet. Add TELEGRAM_BOT_TOKEN to this site&apos;s settings.</p>}
        {!people.length ? <p>No Telegram account has signed in yet.</p> : (
          <ul className={css.lines}>
            {people.map((p) => (
              <li key={p.id}><span>{p.name}</span>
                <ActionForm action={forgetPerson} ask={`Remove ${p.name}? This account will need the password again.`}><input type="hidden" name="person" value={p.id} /><button className={css.text}>Remove</button></ActionForm></li>
            ))}
          </ul>
        )}
        <p className="note">Lost a phone? Remove its account here, and it is signed out at once. Changing the admin password removes every account.</p>
      </section>
    </Shell>
  );
}
