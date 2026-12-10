/**
 * The device's content store (BW-G2-08): the units the app can teach, offline first.
 *
 * Order of truth for each unit:
 * 1. the bundle shipped with the app (always there, so Learn works on first open with no network)
 * 2. the cached bundle from the last download, if it validates and isn't older than the shipped one
 * 3. a fresh download from content_unit_versions (RLS shows published versions, and drafts while the
 *    content_preview flag is on); a valid one replaces what's shown and is cached
 *
 * A rejected bundle never replaces a good one (content schema contract). Pure apart from the
 * injected storage, fetcher and reporter, so the tests run it in Node; features/learn/contentStore.ts
 * wires AsyncStorage and Supabase.
 */
import type { ContentBundle } from "../contracts/content-schema.ts";
import { chooseBundle, latestPerUnit, validateBundle, type ContentDiagnostic } from "./bundle.ts";

export const CONTENT_CACHE_PREFIX = "bw.content.v1.";
export const CONTENT_CACHE_INDEX = `${CONTENT_CACHE_PREFIX}index`;

export interface ContentStorage {
  load(key: string): Promise<string | null>;
  save(key: string, value: string): Promise<void>;
}

/** One visible row of content_unit_versions. */
export interface UnitVersionRow {
  pathway_slug: string;
  unit_slug: string;
  version: number;
  bundle: unknown;
}

/** Fetches the visible unit versions of these pathways. Throws when offline or on any error. */
export type ContentFetcher = (pathways: readonly string[]) => Promise<UnitVersionRow[]>;

export type RefreshResult = "updated" | "unchanged" | "offline";

export interface ContentStore {
  /** The bundle for a unit path ("rooted-in-the-word/unit-01"), or undefined when unknown. */
  get(unitPath: string): ContentBundle | undefined;
  /** Every unit, in pathway then unit order. */
  list(): ContentBundle[];
  /** Changes on every update; for useSyncExternalStore. */
  version(): number;
  subscribe(listener: () => void): () => void;
  /** Loads the cache. Safe to call more than once. */
  hydrate(): Promise<void>;
  /** Downloads and applies the latest visible versions. */
  refresh(): Promise<RefreshResult>;
  /** hydrate() then refresh(), once per store; later calls return the same promise. */
  ensureLoaded(): Promise<RefreshResult>;
}

export interface ContentStoreOptions {
  shipped: readonly ContentBundle[];
  storage: ContentStorage;
  fetch: ContentFetcher | null;
  report?: (diagnostic: ContentDiagnostic) => void;
}

const order = (a: ContentBundle, b: ContentBundle) =>
  a.pathway.position - b.pathway.position || a.unit.position - b.unit.position || a.unit.path.localeCompare(b.unit.path);

export function createContentStore(options: ContentStoreOptions): ContentStore {
  const units = new Map<string, ContentBundle>();
  for (const b of options.shipped) units.set(b.unit.path, b);
  const shippedVersion = new Map<string, number>(options.shipped.map((b) => [b.unit.path, b.unit.contentVersion]));
  const listeners = new Set<() => void>();
  let changeCount = 0;
  let hydrated: Promise<void> | null = null;
  let loaded: Promise<RefreshResult> | null = null;

  const notify = () => {
    changeCount += 1;
    for (const l of listeners) l();
  };
  const report = (d: ContentDiagnostic | null) => {
    if (d && options.report) options.report(d);
  };

  async function cachedPaths(): Promise<string[]> {
    try {
      const raw = await options.storage.load(CONTENT_CACHE_INDEX);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((p): p is string => typeof p === "string") : [];
    } catch {
      return [];
    }
  }

  async function persist(bundle: ContentBundle): Promise<void> {
    try {
      await options.storage.save(CONTENT_CACHE_PREFIX + bundle.unit.path, JSON.stringify(bundle));
      const paths = new Set(await cachedPaths());
      if (!paths.has(bundle.unit.path)) {
        paths.add(bundle.unit.path);
        await options.storage.save(CONTENT_CACHE_INDEX, JSON.stringify([...paths].sort()));
      }
    } catch {
      // A full or failing disk only costs the cache; what's shown stays.
    }
  }

  async function doHydrate(): Promise<void> {
    let changed = false;
    const paths = new Set([...units.keys(), ...(await cachedPaths())]);
    for (const path of paths) {
      let parsed: unknown = null;
      try {
        const raw = await options.storage.load(CONTENT_CACHE_PREFIX + path);
        parsed = raw ? JSON.parse(raw) : null;
      } catch {
        parsed = null;
      }
      if (parsed === null) continue;
      const current = units.get(path) ?? null;
      const problems = validateBundle(parsed);
      const cached = parsed as ContentBundle;
      if (problems.length > 0 || cached.unit?.path !== path) continue; // a bad cache entry is ignored
      // An app update can ship a newer version than an old cache.
      if (current && cached.unit.contentVersion < (shippedVersion.get(path) ?? 0)) continue;
      const choice = chooseBundle(current, cached);
      if (choice.bundle && choice.bundle !== current) {
        units.set(path, choice.bundle);
        changed = true;
      }
    }
    if (changed) notify();
  }

  async function refresh(): Promise<RefreshResult> {
    if (!options.fetch) return "offline";
    const pathways = [...new Set([...units.values()].map((b) => b.pathway.slug))].sort();
    let rows: UnitVersionRow[];
    try {
      rows = await options.fetch(pathways);
    } catch {
      return "offline";
    }
    let changed = false;
    for (const row of latestPerUnit(rows)) {
      const path = `${row.pathway_slug}/${row.unit_slug}`;
      const current = units.get(path) ?? null;
      const choice = chooseBundle(current, row.bundle);
      report(choice.diagnostic);
      if (choice.bundle && choice.store) {
        units.set(path, choice.bundle);
        changed = true;
        await persist(choice.bundle);
      }
    }
    if (changed) notify();
    return changed ? "updated" : "unchanged";
  }

  function hydrate(): Promise<void> {
    hydrated ??= doHydrate();
    return hydrated;
  }

  return {
    get: (path) => units.get(path),
    list: () => [...units.values()].sort(order),
    version: () => changeCount,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    hydrate,
    refresh,
    ensureLoaded() {
      loaded ??= hydrate().then(refresh);
      return loaded;
    },
  };
}
