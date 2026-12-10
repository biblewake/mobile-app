/**
 * The Journey as a pathway (D-020: "the Journey is a pathway, like
 * Duolingo's", not a world map). Pure, tested in pathway.test.mjs. BW-G2-07.
 *
 * Regions come from the flight contract (`REGION_KEYS`, `REGIONS`), in story
 * order, read bottom to top: the Ark, the First Shore, the Olive Grove, then
 * the open horizon with no label and no date (DESIGN_DIRECTION §4.10). Which
 * regions are open is the server's answer (`HomeState.story.unlockedRegions`);
 * before it arrives, only the regions open from the start are.
 */
import { REGION_KEYS, REGIONS, type RegionKey, type StoryMilestone } from "../contracts/flight.ts";

export type JourneyNodeState = "here" | "visited" | "locked";

export interface JourneyNode {
  region: RegionKey;
  state: JourneyNodeState;
  /** i18n key of the region's name (flight contract). */
  titleKey: string;
  /** What opens a locked region: one plain line, never a date or a padlock count. */
  unlockedBy: StoryMilestone | null;
}

/**
 * The pathway's regions in story order. The dove is "here" in the furthest
 * open region; earlier open regions are "visited"; the rest are "locked".
 * Region order wins: a region is never shown open past a locked one.
 */
export function journeyNodes(unlockedRegions: readonly RegionKey[] | null | undefined): JourneyNode[] {
  const open = new Set<RegionKey>(
    unlockedRegions ?? REGION_KEYS.filter((r) => REGIONS[r].unlockedBy === null),
  );
  let lastOpen = -1;
  for (let i = 0; i < REGION_KEYS.length; i += 1) {
    if (open.has(REGION_KEYS[i])) lastOpen = i;
    else break;
  }
  return REGION_KEYS.map((region, i) => ({
    region,
    state: i === lastOpen ? "here" : i < lastOpen ? "visited" : "locked",
    titleKey: REGIONS[region].titleKey,
    unlockedBy: REGIONS[region].unlockedBy,
  }));
}
