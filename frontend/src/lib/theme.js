import { useSyncExternalStore } from "react";

const listeners = new Set();
const read = () => document.documentElement.dataset.theme || "light";

export function toggleTheme() {
  const next = read() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem("sentra-theme", next);
  } catch {
    // Storage can be blocked. The choice then lasts until the page closes.
  }
  listeners.forEach((notify) => notify());
}

export const useTheme = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, read);
