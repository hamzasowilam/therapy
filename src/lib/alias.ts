import type { Lang } from "../i18n";

const WORDS: Record<Lang, [string[], string[]]> = {
  en: [
    ["calm", "quiet", "gentle", "bright", "steady", "warm", "kind", "brave", "still", "soft"],
    ["river", "olive", "dune", "falcon", "lotus", "palm", "breeze", "harbor", "sparrow", "ember"],
  ],
  ar: [
    ["نهر", "زيتون", "كثيب", "صقر", "لوتس", "نخيل", "نسيم", "ميناء", "عصفور", "قمر"],
    ["هادئ", "ساكن", "لطيف", "مشرق", "ثابت", "دافئ", "طيب", "شجاع", "رقيق", "صافٍ"],
  ],
};

const pick = (n: number): number => crypto.getRandomValues(new Uint32Array(1))[0] % n;

export function randomAlias(lang: Lang): string {
  const [first, second] = WORDS[lang];
  return `${first[pick(first.length)]}-${second[pick(second.length)]}-${1000 + pick(9000)}`.normalize("NFC").replace(/\p{M}/gu, "");
}

/** Same rule as the server: Latin and Arabic letters, digits, dot, dash and underscore. */
export const ALIAS = /^[A-Za-z0-9\u0621-\u064A\u0660-\u0669_.-]{3,32}$/;
