import type { DirectoryEntry, Gender, Language, Specialty } from "./types";

export type Filters = {
  q: string;
  specialties: Specialty[];
  language: "any" | Language;
  gender: "any" | Gender;
  maxPrice: number | null;
  sort: "soonest" | "price" | "experience";
};
export const NO_FILTERS: Filters = { q: "", specialties: [], language: "any", gender: "any", maxPrice: null, sort: "soonest" };

/** Fold case, Latin accents, Arabic vowel marks and common letter variants, so "احمد" finds "أحمد". */
export const fold = (s: string): string =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .toLowerCase();

export function applyFilters(list: DirectoryEntry[], f: Filters, words: (t: DirectoryEntry) => string): DirectoryEntry[] {
  const terms = fold(f.q).split(/\s+/).filter(Boolean);
  const soon = (t: DirectoryEntry) => (t.next_slot ? Date.parse(t.next_slot) : Infinity);
  const by = {
    soonest: (a: DirectoryEntry, b: DirectoryEntry) => soon(a) - soon(b) || b.years_experience - a.years_experience,
    price: (a: DirectoryEntry, b: DirectoryEntry) => a.session_price_piasters - b.session_price_piasters,
    experience: (a: DirectoryEntry, b: DirectoryEntry) => b.years_experience - a.years_experience,
  }[f.sort];
  return list
    .filter((t) => {
      const text = fold(words(t));
      return (
        terms.every((w) => text.includes(w)) &&
        (!f.specialties.length || f.specialties.some((s) => t.specialties.includes(s))) &&
        (f.language === "any" || t.languages.includes(f.language)) &&
        (f.gender === "any" || t.gender === f.gender) &&
        (f.maxPrice === null || t.session_price_piasters <= f.maxPrice)
      );
    })
    .sort((a, b) => by(a, b) || a.display_name.localeCompare(b.display_name));
}
