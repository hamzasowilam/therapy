const TITLES = /^(?:dr|prof|mr|mrs|ms|د|أ|ا)\.?$/i;

/** Two letters to stand for a name or an alias: "Dr. Nour Hassan" is NH, "calm-river-4821" is CR. */
export function initials(name: string): string {
  const words = name.split(/[\s._-]+/).filter((w) => /\p{L}/u.test(w) && !TITLES.test(w));
  return words
    .slice(0, 2)
    .map((w) => w.match(/\p{L}/u)![0].toUpperCase())
    .join("\u200c"); // keeps Arabic letters from joining into something that reads as a word
}

/** The same person always gets the same tone, on every page. */
export const tone = (seed: string): number => {
  const hash = [...seed].reduce((n, c) => Math.imul(n ^ c.codePointAt(0)!, 16777619) >>> 0, 2166136261);
  return (hash >>> 8) % 4;
};
