import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { deriveRecoveryKey, isValidMnemonic, pickChallenge, pubKeyHash, signRecovery, toHex, unknownWords, wordNumber } from "./seed";

const M = "legal winner thank year wave sausage worth useful legal winner thank yellow";

describe("seed.ts == backend-verified sign.mjs", () => {
  it("derives identical key hash and signature to the JS reference used by the Python tests", async () => {
    const cwd = resolve("../backend/tools/jscheck");
    const ref = JSON.parse(execFileSync("node", [resolve(cwd, "sign.mjs"), M, "Alias-X", "nonce-1"], { cwd }).toString());
    const { priv, pub } = await deriveRecoveryKey(M);
    expect(toHex(pub)).toBe(ref.public_key);
    expect(await pubKeyHash(pub)).toBe(ref.hash);
    expect(signRecovery(priv, "Alias-X", "nonce-1")).toBe(ref.signature);
  });
  it("validates mnemonics and normalises whitespace/case", async () => {
    expect(isValidMnemonic(M)).toBe(true);
    expect(isValidMnemonic("  " + M.toUpperCase().replace(/ /g, "   ") + " ")).toBe(true);
    expect(isValidMnemonic(M.replace("legal", "zebra"))).toBe(false);
    expect((await deriveRecoveryKey(M.toUpperCase())).pub).toEqual((await deriveRecoveryKey(M)).pub);
  });
  it("takes each word's number in place of the word, in Arabic digits too", async () => {
    const numbers = M.split(" ").map(wordNumber);
    expect(numbers.every((n) => /^\d{4}$/.test(n))).toBe(true);
    const arabic = numbers.join(" ").replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]);
    for (const phrase of [numbers.join(" "), arabic]) {
      expect(isValidMnemonic(phrase)).toBe(true);
      expect((await deriveRecoveryKey(phrase)).pub).toEqual((await deriveRecoveryKey(M)).pub);
    }
    expect(unknownWords("legal 9999 winnr")).toEqual(["9999", "winnr"]);
  });
  it("picks 3 distinct sorted word positions", () => {
    for (let i = 0; i < 50; i++) {
      const c = pickChallenge(12);
      expect(c).toHaveLength(3);
      expect(new Set(c).size).toBe(3);
      expect([...c].sort((a, b) => a - b)).toEqual(c);
      expect(c.every((x) => x >= 0 && x < 12)).toBe(true);
    }
  });
});
