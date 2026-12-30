// Client-side BIP39 recovery key (zero-knowledge): the server only ever stores SHA-256(public key).
// Typed port of backend/tools/jscheck/sign.mjs, which the backend test-suite runs against the real server.
import { generateMnemonic, mnemonicToSeed, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { ed25519 } from "@noble/curves/ed25519.js";
import { toLatinDigits } from "./phone";

const hex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
/** Every word on the list has a fixed number, from 0001 to 2048. For someone who doesn't write English, four digits are
 *  easier to copy and check than an English word, so a number is accepted wherever a word is. */
export const wordNumber = (w: string): string => String(wordlist.indexOf(w) + 1).padStart(4, "0");
const asWord = (x: string): string => (/^\d{1,4}$/.test(x) ? (wordlist[Number(x) - 1] ?? x) : x);
export const normalize = (m: string): string => toLatinDigits(m).trim().toLowerCase().split(/\s+/).map(asWord).join(" ");
export const wordCount = (m: string): number => (m.trim() ? normalize(m).split(" ").length : 0);
export const newMnemonic = (): string => generateMnemonic(wordlist, 128); // 12 words
export const isValidMnemonic = (m: string): boolean => validateMnemonic(normalize(m), wordlist);

/** Words that are not on the list at all, so a typing mistake can be pointed at. The check happens here, in the browser. */
export const unknownWords = (m: string): string[] =>
  m.trim()
    ? normalize(m)
        .split(" ")
        .filter((w) => !wordlist.includes(w))
    : [];

export async function deriveRecoveryKey(mnemonic: string): Promise<{ priv: Uint8Array; pub: Uint8Array }> {
  const seed = await mnemonicToSeed(normalize(mnemonic));
  const ikm = await crypto.subtle.importKey("raw", seed as BufferSource, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: new TextEncoder().encode("therapy-recovery-ed25519-v1") },
    ikm,
    256,
  );
  const priv = new Uint8Array(bits);
  return { priv, pub: ed25519.getPublicKey(priv) };
}

export async function pubKeyHash(pub: Uint8Array): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", pub as BufferSource)));
}

export const signRecovery = (priv: Uint8Array, alias: string, nonce: string): string =>
  hex(ed25519.sign(new TextEncoder().encode(`recover:v1:${alias.toLowerCase()}:${nonce}`), priv));

export const toHex = hex;

/** Pick 3 distinct word positions to re-enter (mandatory zero-knowledge recovery confirmation). */
export function pickChallenge(words: number, n = 3): number[] {
  const idx = new Set<number>();
  const buf = new Uint32Array(64);
  crypto.getRandomValues(buf);
  for (const v of buf) {
    if (idx.size < n) idx.add(v % words);
  }
  return [...idx].sort((a, b) => a - b);
}
