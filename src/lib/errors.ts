import type { Dict } from "../i18n";
import { ApiError } from "./api";

/** Server messages are developer English. Turn them into something a person can act on, in their language. */
export function errorText(e: unknown, t: Dict): string {
  if (!(e instanceof ApiError)) return t.errors.generic;
  const known = t.errors.byCode[e.detail];
  if (known) return known;
  if (e.status === 0) return t.errors.network;
  if (e.status === 401) return t.errors.session;
  if (e.status === 404) return t.errors.notFound;
  if (e.status === 422) return t.errors.invalid;
  if (e.status === 429) return t.errors.rate;
  return t.errors.generic;
}
