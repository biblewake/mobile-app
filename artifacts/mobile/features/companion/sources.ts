/**
 * Where the companion feature gets its server data: A1's settlement client
 * (BW-G2-10, features/settlement), behind two small functions so tests and the
 * dev playground can swap in a fake.
 * - `settleAdventureStep`: `settle("adventure_step", body)`. The client builds the
 *   request, queues it durably and retries; the outcome is settled, rejected
 *   or pending (offline: it settles later).
 * - `loadHomeState`: `get_home_state()` (server clock included), mapped to the
 *   flight view; null when signed out or offline.
 */
import { fetchHomeState, newActivitySessionId, settle, type SettleBody, type SettleOutcome } from "@/features/settlement";
import { COMPANION_FUNCTIONS } from "@/lib/contracts/reward-settlement";
import type { CompanionRecord } from "@/lib/contracts/companion";
import { homeStateFromServer, type HomeState } from "@/lib/flight/homeFlight";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export type SettleAdventureStep = (body: SettleBody<"adventure_step">) => Promise<SettleOutcome>;
export type LoadHomeState = () => Promise<HomeState | null>;
/** The companion's name from `get_companion()`; undefined when it couldn't be read (signed out, offline). */
export type LoadCompanionName = () => Promise<string | null | undefined>;

const defaults: {
  settleAdventureStep: SettleAdventureStep;
  loadHomeState: LoadHomeState;
  loadCompanionName: LoadCompanionName;
} = {
  settleAdventureStep: (body) => settle("adventure_step", body),
  loadHomeState: async () => {
    const server = await fetchHomeState();
    return server ? homeStateFromServer(server) : null;
  },
  loadCompanionName: async () => {
    if (!isSupabaseConfigured) return undefined;
    try {
      const { data: session } = await supabase.auth.getSession();
      if (!session.session) return undefined;
      const { data, error } = await supabase.rpc(COMPANION_FUNCTIONS.getCompanion);
      if (error) return undefined;
      return (data as CompanionRecord | null)?.name ?? null;
    } catch {
      return undefined;
    }
  },
};
let current = { ...defaults };

export const settleAdventureStep: SettleAdventureStep = (body) => current.settleAdventureStep(body);
export const loadHomeState: LoadHomeState = () => current.loadHomeState();
export const loadCompanionName: LoadCompanionName = () => current.loadCompanionName();

/** Replace the data sources (the dev playground's fake); call with no argument to restore them. */
export function setCompanionSources(sources?: Partial<typeof defaults>): void {
  current = { ...defaults, ...sources };
}

export { newActivitySessionId };
