/**
 * Confession themes, the daily focus and searching saved confessions (Confess V3, A04, 5D, 5E). Pure.
 *
 * A confession names its themes in an optional `confession.themes` list in the content bundle
 * (proposed content schema addition). Bundles without it are valid and simply have no themes.
 */
import type { ContentBundle, Passage } from "../contracts/content-schema.ts";

/** The one list of themes, in display order. Labels are `confessV3.theme.<slug>`. */
export const CONFESSION_THEMES = ["peace-and-trust", "identity-in-christ", "faith-and-courage", "prayer-and-hope", "gratitude"] as const;
export type ConfessionTheme = (typeof CONFESSION_THEMES)[number];

/** A theme is offered only when it can fill a session. */
export const THEME_MINIMUM = 3;

export function isTheme(value: unknown): value is ConfessionTheme {
  return (CONFESSION_THEMES as readonly unknown[]).includes(value);
}

/** A confession with the bundle that holds its verse text and content version. */
export interface ConfessionItem {
  slug: string;
  path: string;
  bundle: ContentBundle;
  passage: Passage;
  themes: ConfessionTheme[];
}

/** Every confession on the device, in teaching order. Links use the slug, so a repeated one keeps its first. */
export function confessionItems(bundles: readonly ContentBundle[]): ConfessionItem[] {
  const items = new Map<string, ConfessionItem>();
  for (const bundle of bundles) {
    for (const slug of bundle.unit.passages) {
      const passage = bundle.passages.find((p) => p.slug === slug);
      if (!passage?.confession || items.has(slug)) continue;
      const themes = (passage.confession as { themes?: unknown }).themes;
      items.set(slug, { slug, path: passage.path, bundle, passage, themes: Array.isArray(themes) ? themes.filter(isTheme) : [] });
    }
  }
  return [...items.values()];
}

export interface ThemeGroup {
  theme: ConfessionTheme;
  items: ConfessionItem[];
}

/** The themes with enough confessions, in display order. */
export function availableThemes(items: readonly ConfessionItem[]): ThemeGroup[] {
  return CONFESSION_THEMES
    .map((theme) => ({ theme, items: items.filter((i) => i.themes.includes(theme)) }))
    .filter((group) => group.items.length >= THEME_MINIMUM);
}

/** The chosen daily focus. `theme` applies from the local date `from`; `previous` until then. */
export interface Focus {
  theme: ConfessionTheme | null;
  from: string;
  previous: ConfessionTheme | null;
}

export function parseFocus(raw: string | null): Focus | null {
  if (!raw) return null;
  try {
    const f = JSON.parse(raw) as Partial<Focus> | null;
    if (!f || typeof f.from !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(f.from)) return null;
    return { theme: isTheme(f.theme) ? f.theme : null, from: f.from, previous: isTheme(f.previous) ? f.previous : null };
  } catch {
    return null;
  }
}

export function focusOn(focus: Focus | null, date: string): ConfessionTheme | null {
  if (!focus) return null;
  return date >= focus.from ? focus.theme : focus.previous;
}

/** Applies at once, or from tomorrow when today's session has begun: a started set never changes. */
export function chooseFocus(focus: Focus | null, theme: ConfessionTheme | null, date: string, started: boolean): Focus {
  const today = focusOn(focus, date);
  if (!started) return { theme, from: date, previous: today };
  const [y, m, d] = date.split("-").map(Number);
  const tomorrow = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  return { theme, from: tomorrow, previous: today };
}

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** Case and accents don't matter; every word of the query must appear somewhere in the item's words. */
export function searchByWords<T>(rows: readonly T[], query: string, wordsOf: (row: T) => readonly string[]): T[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [...rows];
  return rows.filter((row) => {
    const text = plain(wordsOf(row).join(" "));
    return words.every((w) => text.includes(w));
  });
}
