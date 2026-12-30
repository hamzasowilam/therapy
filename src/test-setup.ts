// Some tests ask for a page of their own (`@vitest-environment jsdom`). The rest run in plain Node, with the few
// browser globals that modules touch when they load or after a test has ended.
const storage = () => {
  const memory = new Map<string, string>();
  return {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => void memory.set(k, v),
    removeItem: (k: string) => void memory.delete(k),
  };
};
if (typeof document === "undefined")
  Object.assign(globalThis, {
    localStorage: storage(),
    sessionStorage: storage(),
    document: { documentElement: { lang: "", dir: "" } },
  });
