import { initials, tone } from "../lib/initials";

/** Stands in for a face. `seed` is the id behind the name, so the tone stays when a name is corrected. */
export const Monogram = ({ name, seed = name, className = "" }: { name: string; seed?: string; className?: string }) => (
  <span className={`mono mono-${tone(seed)} ${className}`} aria-hidden="true">
    {initials(name)}
  </span>
);
