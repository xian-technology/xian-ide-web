import { useCallback, useLayoutEffect } from "react";

import { useMediaQuery } from "./useMediaQuery";
import { useStoredState } from "./useStoredState";

export type Theme = "light" | "dark";

function chosenTheme(stored: unknown): Theme | null {
  return stored === "light" || stored === "dark" ? stored : null;
}

/** The chosen theme, otherwise the one the system prefers. */
export function useTheme() {
  const [chosen, setChosen] = useStoredState("xian-ide-theme", chosenTheme);
  const prefersLight = useMediaQuery("(prefers-color-scheme: light)");
  const theme: Theme = chosen ?? (prefersLight ? "light" : "dark");

  useLayoutEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);

  const toggleTheme = useCallback(() => setChosen(theme === "dark" ? "light" : "dark"), [setChosen, theme]);
  return { theme, toggleTheme };
}
