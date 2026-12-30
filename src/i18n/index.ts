import { create } from "zustand";
import type { Dict } from "./en";

export type Lang = "en" | "ar";
// Only the language in use is fetched.
const FILES: Record<Lang, () => Promise<Dict>> = {
  en: () => import("./en").then((m) => m.en),
  ar: () => import("./ar").then((m) => m.ar),
};
const loaded: Partial<Record<Lang, Dict>> = {};
const load = async (lang: Lang): Promise<void> => void (loaded[lang] ??= await FILES[lang]());
const KEY = "sakina.lang";

function initial(): Lang {
  const saved = localStorage.getItem(KEY);
  if (saved === "en" || saved === "ar") return saved;
  return navigator.language.toLowerCase().startsWith("ar") ? "ar" : "en";
}

function applyToDocument(lang: Lang): void {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
}

export const useLang = create<{ lang: Lang; setLang: (l: Lang) => Promise<void> }>((set) => {
  const lang = initial();
  applyToDocument(lang);
  return {
    lang,
    setLang: async (l) => {
      await load(l);
      localStorage.setItem(KEY, l);
      applyToDocument(l);
      set({ lang: l });
    },
  };
});

/** To be waited for once, before anything is shown. After that the dictionary in use is always there. */
export const loadWords = (): Promise<void> => load(useLang.getState().lang);

/** The current dictionary. Every visible string in the app comes from here. */
export const useT = (): Dict => loaded[useLang((s) => s.lang)]!;
export const currentDict = (): Dict => loaded[useLang.getState().lang]!;
export type { Dict };
