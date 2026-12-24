/** Today's suggested session, shared by the Confess tab and the `/confession/today` link. */
import { useCurrentBundle } from "@/features/learn/content";
import { confessHome } from "@/lib/learn/confessionDay";
import { availableThemes } from "@/lib/learn/confessionThemes";
import { dailySet } from "@/lib/learn/dailyConfessions";

import { useConfessDay } from "./confessDay";
import { useConfessFocus } from "./focus";
import { useConfessionItems } from "./library";

export function useTodaySession() {
  const bundle = useCurrentBundle();
  const all = useConfessionItems();
  const day = useConfessDay();
  const focus = useConfessFocus();
  const themes = availableThemes(all);
  const current = focus.on(day.date);
  const focused = themes.find((g) => g.theme === current);
  /** A focus chosen today that starts tomorrow. */
  const planned = focus.planned !== current ? themes.find((g) => g.theme === focus.planned) : undefined;
  const items = dailySet(focused?.items ?? all.filter((i) => i.bundle === bundle), day.date);
  return {
    ...day,
    ...confessHome(items, day.confirmed, day.waiting),
    /** Size of the session, and how many of it wait to sync. */
    count: items.length,
    loading: day.status === "loading" || !focus.loaded,
    bundle, themes, focused, planned,
  };
}
