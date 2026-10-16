// Uch til: o'zbek (lotin), o'zbek (kirill), rus.
// Matnlar kodda o'zbek lotinida yoziladi: t("Sinflar"). Kirill avtomatik o'giriladi,
// rus tili lug'atdan (ru.ts) olinadi.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { RU, RU_PATTERNS, SERVER_EN } from "./ru";
import { toCyrillic } from "./translit";

export type Lang = "uz" | "uz-Cyrl" | "ru";
export const LANGS: { code: Lang; label: string; short: string }[] = [
  { code: "uz", label: "O'zbekcha", short: "UZ" },
  { code: "uz-Cyrl", label: "Ўзбекча", short: "ЎЗ" },
  { code: "ru", label: "Русский", short: "RU" },
];

const STORAGE_KEY = "tp-lang";

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY) as Lang | null;
    if (saved && LANGS.some((l) => l.code === saved)) return saved;
  } catch {
    /* xotira yopiq */
  }
  return navigator.language?.toLowerCase().startsWith("ru") ? "ru" : "uz";
}

let current: Lang = initialLang();
const cyrCache = new Map<string, string>();
const missing = new Set<string>();

function interpolate(text: string, params?: Record<string, string | number>) {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m));
}

function toRussian(text: string): string {
  const exact = RU[text];
  if (exact !== undefined) return exact;
  // Serverdan keladigan, ichida son yoki nom bo'lgan xabarlar
  for (const [re, ru] of RU_PATTERNS) {
    const m = text.match(re);
    if (m) return ru.replace(/\$(\d)/g, (_, i) => m[Number(i)] ?? "");
  }
  if (import.meta.env.DEV && !missing.has(text)) {
    missing.add(text);
    console.warn("[i18n] ru tarjimasi yo'q:", text);
  }
  return text;
}

/** Matnni joriy tilga o'giradi. `params` — {n}, {name} kabi o'rinlarga qo'yiladigan qiymatlar. */
export function t(text: string, params?: Record<string, string | number>): string {
  if (!text) return text;
  text = SERVER_EN[text] ?? text;
  let out = text;
  if (current === "ru") out = toRussian(text);
  else if (current === "uz-Cyrl") {
    let c = cyrCache.get(text);
    if (c === undefined) {
      c = toCyrillic(text);
      cyrCache.set(text, c);
    }
    out = c;
  }
  return interpolate(out, params);
}

export function currentLang(): Lang {
  return current;
}

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: current, setLang: () => undefined });

export function I18nProvider({ children }: { children: (lang: Lang) => ReactNode }) {
  const [lang, setLangState] = useState<Lang>(current);
  const setLang = useCallback((l: Lang) => {
    current = l;
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* xotira yopiq */
    }
    setLangState(l);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang === "uz-Cyrl" ? "uz-Cyrl" : lang;
  }, [lang]);
  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  // Til almashganda ichki daraxt qayta chiziladi, shuning uchun komponentlar oddiy t() ni ishlatadi
  return <Ctx.Provider value={value}>{children(lang)}</Ctx.Provider>;
}

export const useLang = () => useContext(Ctx);
