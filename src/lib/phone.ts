const EG_MOBILE = /^(?:\+?20|0)?1[0125]\d{8}$/;
/** Accepts Arabic-Indic digits, spaces and dashes; returns what the server expects. */
export const toLatinDigits = (s: string): string => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
export const cleanPhone = (s: string): string => toLatinDigits(s).replace(/[\s-]/g, "");
export const isEgyptianMobile = (s: string): boolean => EG_MOBILE.test(cleanPhone(s));
export const isEmail = (s: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
