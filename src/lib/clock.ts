/** The server's time. A phone whose clock is wrong would otherwise end a payment early, or show a room as closed. */
let offset = 0;
const NOISE_MS = 2000; // the Date header has whole seconds, and the way back takes time
const SLOW_MS = 5000;

export const serverNow = (): number => Date.now() + offset;

/** Learns the difference from the Date header of an answer. One that took long says too little to learn from. */
export function learnClock(date: string | null, asked: number): void {
  const now = Date.now();
  const server = date ? Date.parse(date) : NaN;
  if (Number.isNaN(server) || now - asked > SLOW_MS || now < asked) return;
  const seen = server + 500 - (asked + now) / 2;
  offset = Math.abs(seen) < NOISE_MS ? 0 : seen;
}
