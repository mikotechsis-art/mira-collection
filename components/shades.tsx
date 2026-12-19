"use client";
import { useEffect, useRef, useState } from "react";
import { flyToBag } from "@/lib/browser";
import { PRODUCTS } from "@/lib/products";
import { createSkin } from "@/lib/smear";
import { useShop } from "./shop-provider";
import { useWords } from "./words";
import { Swatches } from "./ui";

const lipstick = PRODUCTS.find((p) => p.art === "lipstick");
const SKINS: Record<string, string> = { Deep: "#4a2a1c", Brown: "#7d4c30", Tan: "#b57e57", Light: "#e6bd9c" };

export function Shades() {
  const canvas = useRef<HTMLCanvasElement>(null), skin = useRef<ReturnType<typeof createSkin>>(null);
  const [shade, setShade] = useState(lipstick ? Object.keys(lipstick.colors)[0] : ""), [tone, setTone] = useState("Tan");
  const { add } = useShop(), { t, say, money } = useWords();
  useEffect(() => {
    if (!canvas.current || !lipstick) return;
    const s = createSkin(canvas.current, lipstick.colors, SKINS.Tan);
    skin.current = s;
    return () => s.destroy();
  }, []);
  if (!lipstick) return null;
  return (
    <section className="shades band" id="shades">
      <div className="shadetext">
        <h2>{t("Swipe a shade before you choose")}</h2>
        <p>{t("Drag across the skin to try the lipstick, or tap a shade and it swipes itself.")}</p>
        <fieldset id="lips"><legend>{t("Shade")}</legend><Swatches label={t("Shade")} options={lipstick.colors} value={shade} onPick={(s) => { setShade(s); skin.current?.swipe(s); }} /></fieldset>
        <fieldset id="skins"><legend>{t("Skin tone")}</legend><Swatches label={t("Skin tone")} options={SKINS} value={tone} onPick={(t) => { setTone(t); skin.current?.setTone(SKINS[t]); }} /></fieldset>
        <div className="row">
          <button className="btn" id="add-lip" onClick={() => { add({ id: lipstick.id, color: shade }); flyToBag(document.querySelector(`[data-id="${lipstick.id}"] .pic`)?.firstElementChild, document.querySelector("#add-lip")!.getBoundingClientRect()); }}>{t("Add {shade}, {price}", { shade: say(shade), price: money(lipstick.price) })}</button>
          <button className="btn plain" id="wipe" onClick={() => skin.current?.wipe()}>{t("Wipe clean")}</button>
        </div>
      </div>
      <canvas id="skin" ref={canvas} role="img" aria-label={t("Lipstick swatches on skin")} />
    </section>
  );
}
