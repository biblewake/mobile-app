/**
 * The art registry (D-040). Screens ask for artwork by its production key, never by file.
 *
 * A key either has a still (`still`: an id in assets/illustrations/manifest.json) or waits for its
 * final drawing and borrows another key's still (`standIn`). When the drawing arrives, only this
 * table changes. A motion file can be added to a key the same way; the still always remains, for
 * reduced motion, for loading and for any failure.
 *
 * Pure and dependency-free, so node --test covers it.
 */
export const ART_KEYS = [
  // Mascot poses
  "M01-neutral", "M03-wave", "M04-listening", "M05-ponder", "M06-reading", "M07-correct", "M08-try-again",
  "M09-sleepy", "M10-clock", "M12-triumph", "M14-lantern", "M15-relaxed", "M16-welcome-back", "M17-discovery",
  "M20-pair", "M21-flock", "M23-quiet",
  // Places
  "E01-dawn", "E02-day", "E03-afternoon", "E04-evening", "E06-tree", "E07-branch", "E08-grove", "E12-open-bible",
  // Rewards
  "C06-flame", "C09-mastery", "C11-pathway", "C15-shared-win",
] as const;
export type ArtKey = (typeof ART_KEYS)[number];

export type ArtEntry = { still: string } | { standIn: ArtKey };

export const ART: Readonly<Record<ArtKey, ArtEntry>> = {
  // Only the waving V3 dove is drawn so far. The older white poses are a different bird, so none stands in.
  "M01-neutral": { standIn: "M03-wave" },
  "M03-wave": { still: "dove-v3-wave" },
  "M04-listening": { standIn: "M03-wave" },
  "M05-ponder": { standIn: "M03-wave" },
  "M06-reading": { standIn: "M03-wave" },
  "M07-correct": { standIn: "M03-wave" },
  "M08-try-again": { standIn: "M03-wave" },
  "M09-sleepy": { standIn: "M03-wave" },
  "M10-clock": { standIn: "M03-wave" },
  "M12-triumph": { standIn: "M03-wave" },
  "M14-lantern": { standIn: "M03-wave" },
  "M15-relaxed": { standIn: "M03-wave" },
  "M16-welcome-back": { standIn: "M03-wave" },
  "M17-discovery": { standIn: "M03-wave" },
  "M20-pair": { standIn: "M03-wave" },
  "M21-flock": { standIn: "M03-wave" },
  "M23-quiet": { standIn: "M03-wave" },
  "E01-dawn": { still: "forest-dawn" },
  "E02-day": { still: "forest-day" },
  "E03-afternoon": { still: "forest-golden" },
  "E04-evening": { still: "forest-twilight" },
  "E06-tree": { still: "scripture-tree" },
  "E07-branch": { still: "scripture-branch" },
  "E08-grove": { still: "golden-grove" },
  "E12-open-bible": { still: "open-bible" },
  "C06-flame": { still: "streak-flame" },
  "C09-mastery": { still: "mastery-book" },
  "C11-pathway": { still: "golden-olive-tree" },
  "C15-shared-win": { still: "twin-stars" },
};

/** The still to draw for a key, following stand-ins. */
export function stillFor(key: ArtKey): string {
  const seen = new Set<ArtKey>();
  let at = key;
  for (;;) {
    const entry = ART[at];
    if ("still" in entry) return entry.still;
    if (seen.has(at)) throw new Error(`Art stand-ins loop at ${at}`);
    seen.add(at);
    at = entry.standIn;
  }
}

/** Keys still waiting for their own drawing. */
export function missingArt(): ArtKey[] {
  return ART_KEYS.filter((key) => "standIn" in ART[key]);
}
