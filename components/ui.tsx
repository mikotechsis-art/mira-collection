"use client";
import Image from "next/image";
import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from "react";
import { drawArt } from "@/lib/art";
import { animatePicture, type Drawing } from "@/lib/browser";
import type { Product } from "@/lib/products";
import { useWords } from "./words";

type PictureProps = { product: Product; color: string; width?: number; height?: number; still?: boolean; plain?: boolean; style?: CSSProperties };

/** The product photo, or a live drawing in the chosen colour until there is one. */
export function Picture({ product, color, width = 480, height = 576, still, plain = false, style }: PictureProps) {
  const ref = useRef<HTMLCanvasElement>(null), drawing = useRef<Drawing>(null);
  const hex = product.colors[color];
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !product.art) return;
    const seed = [...product.id].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 997, 7);
    if (drawing.current) drawing.current.color = hex;
    else drawing.current = { art: product.art, color: hex, seed, plain, seen: false };
    drawArt(cv, product.art, hex, still ? 5 : performance.now() / 1000, seed, plain);
  }, [product, hex, plain, still]);
  useEffect(() => { if (ref.current && drawing.current && !still) return animatePicture(ref.current, drawing.current); }, [still]);
  if (product.photo) return <Image src={product.photo} alt={product.name} width={width} height={height} style={style} />;
  return <canvas ref={ref} width={width} height={height} style={style} aria-hidden="true" />;
}

type SwatchProps = { label: string; options: Record<string, string>; value: string; onPick: (name: string, el: HTMLElement) => void };
export function Swatches({ label, options, value, onPick }: SwatchProps) {
  const name = useId(), { say } = useWords();
  return (
    <div className="sws" role="radiogroup" aria-label={label}>
      {Object.entries(options).map(([k, hex]) => (
        <label key={k} className="sw" title={say(k)} style={{ "--c": hex } as CSSProperties}>
          <input type="radio" name={name} value={k} aria-label={say(k)} checked={k === value} onChange={(e) => onPick(k, e.currentTarget)} /><i />
        </label>
      ))}
    </div>
  );
}

/** Native dialog: the browser handles focus, Escape and the backdrop. */
export function Dialog({ id, open, onClose, labelledBy, children }: { id: string; open: boolean; onClose: () => void; labelledBy: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (open && !d?.open) d?.showModal();
    if (!open && d?.open) d.close();
  }, [open]);
  return (
    <dialog id={id} ref={ref} aria-labelledby={labelledBy} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget && e.detail) onClose(); }}>
      {children}
    </dialog>
  );
}
