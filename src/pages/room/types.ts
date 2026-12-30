import type { Booking, PracticeBooking } from "../../lib/types";

export type Info = {
  id: string;
  me: "patient" | "therapist";
  other: string;
  /** Gives the other person's letters the same tone here as elsewhere. */
  tone: string;
  starts_at: string;
  ends_at: string;
  closes_at: string;
  can_join: boolean;
  /** Only a therapist is given it. */
  on_call_phone?: string;
};
/** An urgent concern keeps the room open for longer than the usual ten minutes. */
export const isExtended = (i: Info): boolean => Date.parse(i.closes_at) - Date.parse(i.ends_at) > 11 * 60_000;
export type Start = { mic: boolean; sound: boolean };

export const homeOf = (i: Info): string => (i.me === "patient" ? "/bookings" : "/practice");
export const asClient = (b: Booking): Info => ({ ...pick(b), me: "patient", other: b.therapist_name, tone: b.therapist_id });
export const asTherapist = (b: PracticeBooking, on_call_phone = ""): Info => ({
  ...pick(b),
  me: "therapist",
  other: b.patient_alias,
  tone: b.patient_alias,
  on_call_phone,
});
const pick = ({ id, starts_at, ends_at, closes_at, can_join }: Booking | PracticeBooking) => ({
  id,
  starts_at,
  ends_at,
  closes_at,
  can_join,
});
