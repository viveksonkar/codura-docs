/**
 * Console appearance (ADR-0027): light / dark / match-device plus a colour theme. A personal
 * preference kept on this device only; it never reaches the API and never affects what Visitors see
 * (each Assistant has its own accent colour). The palettes live in styles.css.
 */
import { useSyncExternalStore } from "react";

export const MODES = ["light", "dark", "auto"] as const;
export const COLOURS = ["teal", "blue", "plum", "graphite"] as const;
export type Mode = (typeof MODES)[number];
export type Colour = (typeof COLOURS)[number];
export interface Theme { mode: Mode; colour: Colour }

export const DEFAULT_THEME: Theme = { mode: "auto", colour: "teal" };
const KEY = "codura.theme";

/** Anything unreadable or unknown falls back to the default, field by field. */
export function parseTheme(raw: string | null): Theme {
  let v: Partial<Theme> | null = null;
  try {
    v = raw ? (JSON.parse(raw) as Partial<Theme> | null) : null;
  } catch {
    /* not JSON */
  }
  return {
    mode: MODES.find((m) => m === v?.mode) ?? DEFAULT_THEME.mode,
    colour: COLOURS.find((c) => c === v?.colour) ?? DEFAULT_THEME.colour,
  };
}

let current: Theme = DEFAULT_THEME;
const listeners = new Set<() => void>();

function apply(t: Theme): void {
  current = t;
  document.documentElement.dataset.mode = t.mode;
  document.documentElement.dataset.colour = t.colour;
  listeners.forEach((fn) => fn());
}

function stored(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // storage blocked: the default theme still works
  }
}

/** Call once before the first render. Other open tabs follow a change. */
export function initTheme(): void {
  apply(parseTheme(stored()));
  window.addEventListener("storage", (e) => {
    if (e.key === KEY || e.key === null) apply(parseTheme(stored()));
  });
}

export function setTheme(next: Partial<Theme>): void {
  apply({ ...current, ...next });
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* kept for this page view only */
  }
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, () => current);
}
