"use client";
import { useMemo } from "react";
import { useLang } from "@/components/words";
import { ADMIN_AM } from "@/lib/am-admin";
import { SHOP_AM } from "@/lib/am-shop";
import { dateWords } from "@/lib/datewords";

const ALL = { ...SHOP_AM, ...ADMIN_AM };
export function useAdminWords() {
  const lang = useLang();
  return useMemo(() => dateWords(lang, ALL), [lang]);
}
