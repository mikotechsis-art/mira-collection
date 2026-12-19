import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { getChannel } from "@/lib/channel";
import { getWords } from "@/lib/lang";
import { rememberedPeople } from "@/lib/telegram";
import { telegramReady } from "@/lib/telegram-api";
import { LANGS } from "@/lib/words";
import { addChannel, channelLang, forgetPerson, removeChannel } from "../actions";
import { ActionForm } from "../client";
import { Shell } from "../shell";
import css from "../admin.module.css";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getWords()).t("Telegram") });

export default async function TelegramPage() {
  await requireAdmin();
  const { t, rich } = await getWords();
  const [people, channel] = await Promise.all([rememberedPeople(), getChannel()]);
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
      <section className={css.card}>
        <h2>{t("Your channel")}</h2>
        {channel ? (
          <>
            <p>{rich("New items are posted to {name} when you add them. You can untick this for any item.", { name: <b>{channel.title}</b> })}</p>
            <ActionForm action={channelLang} className={css.form}>
              <label>{t("Language of the posts")}<select name="lang" defaultValue={channel.lang}>{Object.entries(LANGS).map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select></label>
              <button className="btn">{t("Save")}</button>
            </ActionForm>
            <ActionForm action={removeChannel} ask={t("Disconnect {name}? New items will not be posted there.", { name: channel.title })}><button className={css.text}>{t("Disconnect")}</button></ActionForm>
          </>
        ) : (
          <>
            <p>{t("Post every new item to your Telegram channel, with its photo, price and sizes.")}</p>
            <ol className={css.steps}><li>{t("In Telegram, open your channel and go to Administrators.")}</li><li>{t("Add your bot as an admin, and let it post messages.")}</li><li>{t("Write the channel's name here. A private channel has no name: it connects by itself when you add the bot.")}</li></ol>
            <ActionForm action={addChannel} className={css.form}>
              <label>{t("Channel name")}<input name="channel" required maxLength={100} placeholder="@mychannel" autoCapitalize="none" autoComplete="off" spellCheck={false} /></label>
              <button className="btn">{t("Connect")}</button>
            </ActionForm>
          </>
        )}
      </section>
    </Shell>
  );
}
