"use client";

import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";
type Theme = "light" | "dark";
const DashboardThemeContext = createContext<{ theme: Theme; toggleTheme: () => void }>({ theme: "light", toggleTheme: () => undefined });
let memoryTheme: Theme | null = null;
function getTheme(): Theme {
  if (memoryTheme) return memoryTheme;
  try { return window.localStorage.getItem("shopkit-theme") === "dark" ? "dark" : "light"; } catch { return "light"; }
}
function subscribe(listener: () => void) {
  const storage = () => { memoryTheme = null; listener(); };
  window.addEventListener("shopkit-theme-change", listener); window.addEventListener("storage", storage);
  return () => { window.removeEventListener("shopkit-theme-change", listener); window.removeEventListener("storage", storage); };
}
export function DashboardThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore<Theme>(subscribe, getTheme, () => "light");
  useEffect(() => { document.documentElement.dataset.shopkitTheme = theme; }, [theme]);
  const toggleTheme = () => {
    memoryTheme = getTheme() === "light" ? "dark" : "light";
    try { window.localStorage.setItem("shopkit-theme", memoryTheme); } catch { /* In-memory theme still works when storage is blocked. */ }
    window.dispatchEvent(new Event("shopkit-theme-change"));
  };
  return <DashboardThemeContext.Provider value={{ theme, toggleTheme }}><div className={`dashboard-theme dashboard-theme-${theme}`} data-theme-ready="true">{children}</div></DashboardThemeContext.Provider>;
}
export function useDashboardTheme() { return useContext(DashboardThemeContext); }
