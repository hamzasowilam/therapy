import { useLocation, useNavigate } from "react-router";
import { toast } from "../components/feedback";
import { logIn, useAuth } from "./auth";
import { api } from "./api";
import type { Booking, TokenPair } from "./types";

/** Carried from page to page while someone logs in or signs up, so they end up where they were going.
 *  `slotId` is a time they had already chosen, `at` when that is and `who` it is with: it is held for them as soon as
 *  they have an account. */
export type Intent = { from?: string; slotId?: string; at?: string; who?: string; alias?: string } | null;
const HOME = { PATIENT: "/bookings", THERAPIST: "/practice", ADMIN: "/admin" };

export function useAfterAuth() {
  const nav = useNavigate();
  const { state: carried, search } = useLocation();
  // in the address too, so that a reload or a copied link still leads to the application
  const applying = new URLSearchParams(search).get("type") === "therapist";
  const intent: Intent = (carried as Intent) ?? (applying ? { from: "/practice" } : null);
  return {
    intent,
    async finish(pair: TokenPair, message?: string, fallback?: string): Promise<void> {
      logIn(pair);
      const role = useAuth.getState().role;
      let to = intent?.from ?? fallback ?? (role ? HOME[role] : "/");
      let state = null;
      if (intent?.slotId && role === "PATIENT") {
        try {
          const booking = await api<Booking>("/bookings", { method: "POST", json: { slot_id: intent.slotId } });
          to = `/checkout/${booking.id}`;
        } catch {
          state = { lost: true }; // someone was quicker: their page says so and shows the other times
        }
      }
      nav(to, { replace: true, state });
      if (message) toast(message);
    },
  };
}
