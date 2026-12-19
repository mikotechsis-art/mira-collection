// The parts of Telegram's own script that the admin uses. Everywhere else webApp() is undefined.
type WebApp = {
  isVersionAtLeast(v: string): boolean;
  ready(): void; expand(): void; disableVerticalSwipes(): void;
  setHeaderColor(c: string): void; setBackgroundColor(c: string): void; setBottomBarColor(c: string): void;
  openLink(url: string): void;
  downloadFile(file: { url: string; file_name: string }): void;
  showConfirm(text: string, done: (yes: boolean) => void): void;
  showAlert(text: string): void;
  BackButton: { show(): void; hide(): void; onClick(f: () => void): void; offClick(f: () => void): void };
  HapticFeedback: { notificationOccurred(kind: "success" | "error"): void };
};

export const inTelegram = () => typeof document !== "undefined" && document.documentElement.dataset.telegram !== undefined;
export const webApp = () => (inTelegram() ? (window as typeof window & { Telegram?: { WebApp?: WebApp } }).Telegram?.WebApp : undefined);

/** Runs before anything is drawn. Telegram puts its data after the # in the address, which is gone after the first link. */
export const START = `(function(){try{var h=location.hash.slice(1),s=sessionStorage;if(h.indexOf("tgWebAppData=")>=0){var p=Object.fromEntries(new URLSearchParams(h));s.setItem("__telegram__initParams",JSON.stringify(p));s.setItem("telegram",p.tgWebAppData)}if(s.getItem("telegram"))document.documentElement.dataset.telegram=""}catch(e){}})()`;
/** Telegram's signed note of who this is. */
export function telegramData() {
  try { return inTelegram() ? sessionStorage.getItem("telegram") ?? "" : ""; } catch { return ""; }
}

/** Asks in Telegram's own box there, and in the browser's box everywhere else. */
export function askFirst(question: string): Promise<boolean> {
  const app = webApp();
  if (!app?.isVersionAtLeast("6.2")) return Promise.resolve(confirm(question));
  return new Promise((done) => app.showConfirm(question.slice(0, 256), done));
}
export function buzz(kind: "success" | "error") {
  const app = webApp();
  if (app?.isVersionAtLeast("6.1")) app.HapticFeedback.notificationOccurred(kind);
}
