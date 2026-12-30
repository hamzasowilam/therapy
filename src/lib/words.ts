import type { Dict } from "../i18n";
import type { Profession, Specialty, Therapist } from "./types";

type Who = { gender?: "female" | "male" | null; profession?: Profession | null };

/** Arabic names a woman's profession with its own word. English has one word for both, so both lists are the same there. */
export const professionOf = (t: Dict, x: Who): string =>
  x.profession ? (x.gender === "female" ? t.professionsOfWomen : t.professions)[x.profession] : "";

/** The therapist's page, with the sentences about a woman where the language has them. */
export const therapistWords = (t: Dict, x: Pick<Therapist, "gender">): Dict["therapist"] =>
  x.gender === "female" ? { ...t.therapist, ...t.therapistIfWoman } : t.therapist;

/** What a therapist helps with, as others see it. "Something else" says nothing to someone choosing, so it is left out. */
export const topicsOf = (all: Specialty[]): Specialty[] => all.filter((s) => s !== "other");
