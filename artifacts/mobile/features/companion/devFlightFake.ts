/**
 * Development only: an in-memory stand-in for the server's flight rules, so
 * the dev screen can run the whole flight loop before A1's `get_home_state()`
 * and `settle_adventure_step` are deployed. It follows the flight contract's
 * order of rules (§5.3–5.4) at toy timings; it is never used in release builds.
 */
import type { FlightKind, FlightNotEligibleReason, FlightRun } from "@/lib/contracts/flight";
import type { SettleOutcome } from "@/features/settlement";
import type { SettledResponse } from "@/lib/contracts/reward-settlement";
import type { HomeState } from "@/lib/flight/homeFlight";

import type { LoadHomeState, SettleAdventureStep } from "./sources";

export interface DevFlightFake {
  loadHomeState: LoadHomeState;
  settleAdventureStep: SettleAdventureStep;
  /** Readiness from a Scripture activity (+20, capped at 60). */
  addEnergy(amount?: number): void;
  /** Forget today's flight so another can start. */
  newDay(): void;
  reset(): void;
}

export function createDevFlightFake({ standardMinutes = 1 } = {}): DevFlightFake {
  let energy = 0;
  let introClaimed = false;
  let flownToday = false;
  let run: FlightRun | null = null;
  const cap = 60;

  const home = (): HomeState => {
    const now = new Date().toISOString();
    const active = run && run.claimedAtUtc === null ? run : null;
    let nextStart: HomeState["nextStart"];
    if (active) nextStart = { ok: false, reason: "active_flight" };
    else if (!introClaimed) nextStart = { ok: true, kind: "intro" };
    else if (flownToday) nextStart = { ok: false, reason: "flown_today" };
    else if (energy < cap) nextStart = { ok: false, reason: "energy_low" };
    else nextStart = { ok: true, kind: "standard" };
    return { serverNowUtc: now, energy, energyCap: cap, activeRun: active, nextStart };
  };

  const settleAdventureStep: SettleAdventureStep = async (body): Promise<SettleOutcome> => {
    await new Promise((r) => setTimeout(r, 400));
    const now = new Date();
    const rejected = (reason: FlightNotEligibleReason): SettleOutcome => ({
      status: "rejected",
      response: { status: "rejected", activitySessionId: body.activitySessionId, error: "not_eligible", retryable: false, notEligibleReason: reason },
    });
    const h = home();
    if (body.step === "start") {
      if (!h.nextStart.ok) return rejected(h.nextStart.reason);
      const kind: FlightKind = h.nextStart.kind;
      const minutes = kind === "intro" ? 0 : standardMinutes;
      if (kind === "standard") {
        energy -= cap;
        flownToday = true;
      }
      run = {
        adventureRunId: body.adventureRunId,
        kind,
        flightClass: kind === "intro" ? "intro" : "early",
        regionKey: "ark",
        narrativeVersion: 1,
        templateId: kind === "intro" ? "ark.intro" : "ark.morning-gulls",
        templateVersion: 1,
        startedAtUtc: now.toISOString(),
        returnsAtUtc: new Date(now.getTime() + minutes * 60_000).toISOString(),
        localDate: now.toISOString().slice(0, 10),
        claimedAtUtc: null,
      } as FlightRun;
    } else {
      if (!run || run.adventureRunId !== body.adventureRunId) return rejected("unknown_run");
      if (run.claimedAtUtc) return rejected("already_claimed");
      if (Date.parse(run.returnsAtUtc) > now.getTime()) return rejected("not_returned_yet");
      run = { ...run, claimedAtUtc: now.toISOString() };
      if (run.kind === "intro") introClaimed = true;
    }
    const response: SettledResponse = {
      status: "settled",
      activitySessionId: body.activitySessionId,
      replayed: false,
      localDate: now.toISOString().slice(0, 10),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      rewarded: false,
      notRewardedReason: null,
      award: [],
      milestones: body.step === "claim" && run.kind === "intro" ? [{ kind: "story_milestone", value: "intro_claimed" }] : [],
      balances: { xpTotal: 0, level: 1, energy, energyCap: cap },
      streak: {} as never,
      companion: { activeDaysTotal: 0, growthStage: 0 },
      settledAtUtc: now.toISOString(),
      adventure: {
        run,
        storyMilestones: body.step === "claim" && run.kind === "intro" ? ["intro_claimed"] : [],
        unlockedRegions: [],
      },
      serverNowUtc: now.toISOString(),
    } as SettledResponse;
    return { status: "settled", response, firstDelivery: true };
  };

  return {
    loadHomeState: async () => home(),
    settleAdventureStep,
    addEnergy(amount = 20) {
      energy = Math.min(cap, energy + amount);
    },
    newDay() {
      flownToday = false;
    },
    reset() {
      energy = 0;
      introClaimed = false;
      flownToday = false;
      run = null;
    },
  };
}
