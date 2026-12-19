"use client";
import { useMemo } from "react";
import { useLang } from "@/components/words";
import { ADMIN_AM } from "@/lib/am-admin";
import { SHOP_AM } from "@/lib/am-shop";
import { words, type Key } from "@/lib/words";

const ALL = { ...SHOP_AM, ...ADMIN_AM };
export function useAdminWords() {
  const lang = useLang();
  return useMemo(() => words<Key>(lang, ALL), [lang]);
}
