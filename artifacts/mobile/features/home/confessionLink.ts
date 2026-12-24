/** Where Home's "Start confession" goes: today's guided session, picking up where it was left. */
import { useConfessDay } from "@/features/confess/confessDay";
import { orderedPassages } from "@/features/learn/content";
import { hrefForScreen } from "@/features/shell/deepLinks";
import type { ContentBundle } from "@/lib/contracts/content-schema";
import { confessHome } from "@/lib/learn/confessionDay";
import { dailySet } from "@/lib/learn/dailyConfessions";

/** The same session the Confess tab starts. The tab itself while today's confessions aren't known. */
export function useConfessionHref(bundle: ContentBundle): string {
  const { status, date, confirmed, waiting } = useConfessDay();
  const items = dailySet(orderedPassages(bundle).filter((p) => p.confession), date);
  const { session, before } = confessHome(items, confirmed, waiting);
  const [first, ...rest] = session;
  if (!first || status === "loading" || status === "unavailable") return hrefForScreen("tabs.confess", {});
  // Built by hand, as the Confess tab does: URLSearchParams isn't complete in every React Native runtime.
  const query = ([["more", rest], ["before", before]] as const)
    .filter(([, list]) => list.length)
    .map(([name, list]) => `${name}=${encodeURIComponent(list.map((p) => p.slug).join(","))}`);
  return hrefForScreen("activity.confession", { confession: first.slug }) + (query.length ? `?${query.join("&")}` : "");
}
