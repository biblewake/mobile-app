/**
 * The app's content store (BW-G2-08): lib/learn/contentStore.ts wired to AsyncStorage and the
 * content tables (migrations 012/013). Learning works offline from the shipped bundle and the
 * cache; a download only ever replaces them with a bundle that validates.
 *
 * Never on the alarm's path: a ringing alarm uses the native offline cache (native alarm contract),
 * not this store.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

import type { ContentBundle } from "@/lib/contracts/content-schema";
import type { ContentDiagnostic } from "@/lib/learn/bundle";
import { createContentStore, type UnitVersionRow } from "@/lib/learn/contentStore";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import unit01 from "@/fixtures/content/unit-01-gods-love.json";

import { trackContentRejected } from "./analytics";

/** A download that hasn't answered by then counts as offline; the cache stays. */
const FETCH_TIMEOUT_MS = 10_000;

async function fetchUnitVersions(pathways: readonly string[]): Promise<UnitVersionRow[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("content fetch timed out")), FETCH_TIMEOUT_MS);
  });
  try {
    const query = supabase
      .from("content_unit_versions")
      .select("pathway_slug, unit_slug, version, bundle")
      .in("pathway_slug", [...pathways]);
    const { data, error } = await Promise.race([query, timeout]);
    if (error) throw error;
    return (data ?? []) as UnitVersionRow[];
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * The content schema's `content_invalid` diagnostic: the `content_bundle_rejected` event, plus a
 * console line for development. Ids, versions and field names only, never content text.
 */
function reportDiagnostic(d: ContentDiagnostic) {
  trackContentRejected(d);
  console.warn("[BibleWake] content bundle rejected", {
    reason: d.reason,
    unitPath: d.unitPath,
    contentVersion: d.contentVersion,
    passagePath: d.passagePath,
    problemCount: d.problemCount,
    problems: d.problems,
  });
}

export const contentStore = createContentStore({
  shipped: [unit01 as unknown as ContentBundle],
  storage: {
    load: (key) => AsyncStorage.getItem(key),
    save: (key, value) => AsyncStorage.setItem(key, value),
  },
  fetch: isSupabaseConfigured ? fetchUnitVersions : null,
  report: reportDiagnostic,
});
