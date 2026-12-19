"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { load, save } from "@/lib/browser";
import type { Product } from "@/lib/products";

export type Line = { id: string; color: string; size?: string; n: number };
export const lineKey = (l: Line) => [l.id, l.color, l.size].join("|");

type Shop = {
  products: Product[];
  find: (id: string) => Product | undefined;
  bag: Line[];
  add: (...items: Omit<Line, "n">[]) => void;
  setCount: (key: string, n: number) => void;
  setSize: (key: string, size: string) => void;
  clear: () => void;
  bagOpen: boolean;
  openBag: (open: boolean) => void;
};
const Context = createContext<Shop | null>(null);
export function useShop() {
  const shop = useContext(Context);
  if (!shop) throw new Error("useShop needs ShopProvider");
  return shop;
}

/** Joins equal lines and keeps between 1 and 20 of each. */
function tidy(lines: Line[]) {
  const out = new Map<string, Line>();
  for (const l of lines) {
    const k = lineKey(l), n = Math.min(20, l.n + (out.get(k)?.n ?? 0));
    if (n > 0) out.set(k, { ...l, n });
  }
  return [...out.values()];
}
/** Drops saved lines whose product, colour or size is gone. */
function usable(l: Line, p: Product | undefined) {
  return !!p && (Object.keys(p.colors).length ? l.color in p.colors : !l.color) && Number.isInteger(l.n) && l.n > 0 && (p.sizes ? !!l.size && p.sizes.includes(l.size) : !l.size);
}

export function ShopProvider({ products, children }: { products: Product[]; children: ReactNode }) {
  const [saved, setBag] = useState<Line[]>([]);
  const [ready, setReady] = useState(false);
  const [bagOpen, openBag] = useState(false);
  const find = useCallback((id: string) => products.find((p) => p.id === id), [products]);
  // Never more pieces than are left, and nothing that has gone from the shop.
  const bag = useMemo(() => saved.flatMap((l) => {
    const p = find(l.id);
    return usable(l, p) ? [{ ...l, n: Math.min(l.n, p?.stock?.[l.size!] ?? 20) }] : [];
  }), [saved, find]);

  useEffect(() => {
    const old = load<Line[]>("bag", []);
    if (Array.isArray(old)) setBag((now) => tidy([...old.filter((l) => l && Number.isInteger(l.n)), ...now]));
    setReady(true);
    return () => { setReady(false); setBag([]); };
  }, []);
  useEffect(() => { if (ready) save("bag", saved); }, [saved, ready]);

  const add = useCallback<Shop["add"]>((...items) => setBag((b) => tidy([...b, ...items.map((i) => ({ ...i, n: 1 }))])), []);
  const setCount = useCallback<Shop["setCount"]>((key, n) => setBag((b) => tidy(b.map((l) => (lineKey(l) === key ? { ...l, n } : l)))), []);
  const setSize = useCallback<Shop["setSize"]>((key, size) => setBag((b) => tidy(b.map((l) => (lineKey(l) === key ? { ...l, size } : l)))), []);
  const clear = useCallback(() => setBag([]), []);
  const value = useMemo(() => ({ products, find, bag, add, setCount, setSize, clear, bagOpen, openBag }), [products, find, bag, add, setCount, setSize, clear, bagOpen]);
  return <Context value={value}>{children}</Context>;
}
