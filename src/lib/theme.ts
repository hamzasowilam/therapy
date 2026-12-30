import { create } from "zustand";

type Theme = "light" | "dark";
const KEY = "sakina.theme";
const system = (): Theme => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
const apply = (theme: Theme) => {
  document.documentElement.dataset.theme = theme;
};

export const useTheme = create<{ theme: Theme; toggle: () => void }>((set, get) => {
  const theme = (localStorage.getItem(KEY) as Theme | null) ?? system();
  apply(theme);
  return {
    theme,
    toggle: () => {
      const next = get().theme === "dark" ? "light" : "dark";
      localStorage.setItem(KEY, next);
      apply(next);
      set({ theme: next });
    },
  };
});
