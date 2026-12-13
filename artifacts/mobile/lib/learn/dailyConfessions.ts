/** Daily rotation and resume rules. Progress only comes from settled rows. */
export function dailySet<T>(items: readonly T[], localDate: string): T[] {
  if (!items.length) return [];
  // Consecutive local dates advance one passage, across DST and year boundaries.
  const day = Math.floor(Date.parse(localDate + "T00:00:00Z") / 86400000);
  const offset = ((day % items.length) + items.length) % items.length;
  return Array.from({ length: Math.min(3, items.length) }, (_, i) => items[(offset + i) % items.length]);
}

interface CompletedRow {
  local_date: string;
  passage_path: string | null;
}

/** Repeating a passage on the same day counts once. Silent and read modes count too. */
export function settledConfessions(rows: readonly CompletedRow[], today: string) {
  const days = new Set<string>();
  const paths = new Set<string>();
  for (const row of rows) {
    if (!row.passage_path || row.local_date > today) continue;
    days.add(row.local_date + ":" + row.passage_path);
    if (row.local_date === today) paths.add(row.passage_path);
  }
  return { weekly: days.size, paths };
}

/** Resume the remaining items in order, or practise all of them again. */
export function dailyPlan<T extends { path: string }>(items: readonly T[], settled: ReadonlySet<string> | null) {
  const remaining = items.filter(p => !settled?.has(p.path));
  return {
    done: settled ? items.length - remaining.length : null,
    session: remaining.length ? remaining : items,
    complete: items.length > 0 && remaining.length === 0,
  };
}

/** An internal session link may only extend the named passage with distinct items from its own bundle. */
export function sessionItems<T extends { slug: string }>(first: T, bundle: readonly T[], extra?: string): T[] {
  if (!extra || typeof extra !== "string") return [first];
  const slugs = [first.slug, ...extra.split(",")];
  if (slugs.length > 3 || new Set(slugs).size !== slugs.length) return [first];
  const items = slugs.map(slug => bundle.find(p => p.slug === slug));
  return items.every((p): p is T => !!p) ? items : [first];
}
