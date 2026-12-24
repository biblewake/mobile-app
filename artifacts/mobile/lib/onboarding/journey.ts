import { ONBOARDING_PAGES } from "../contracts/navigation.ts";
import { resumeIntro, type IntroState } from "./intro.ts";

/** Page 1 is the whole intro (V2: `intro.step` says which screen). Practice starts here. */
export const PRACTICE_PAGE = 10;

export interface Journey {
  page: number;
  history: number[];
  skipped: number[];
  /** Where the person is in the intro, and their answers (device only, D-032). */
  intro: IntroState;
  /** An in-flight save must be reconciled with the alarm store after a restart. */
  savingAlarm?: boolean;
  registrationId?: string;
  registrationOwner?: string;
  preparedFor?: string;
  alarmId?: string;
}

const legacy: Record<string, number> = {
  "onboarding.welcome": 1,
  "onboarding.pillars": 2,
  "onboarding.meetCompanion": 7,
  "onboarding.nameCompanion": 8,
  "onboarding.yourName": 9,
  "onboarding.firstLesson": 10,
  "onboarding.firstConfession": 13,
  "onboarding.results": 15,
  "onboarding.introFlight": 18,
  "onboarding.alarm": 19,
  "onboarding.alarmPermission": 23,
  "onboarding.notifications": 26,
};
const valid = (page: unknown): page is number =>
  typeof page === "number" && Number.isInteger(page) && page >= 1 && page <= ONBOARDING_PAGES.length;
const pages = (input: unknown) => (Array.isArray(input) ? [...new Set(input.filter(valid))] : []);
const slug = (s: unknown) => (typeof s === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(s) ? s : undefined);

/** Persist only bounded choices. No credentials, raw form input, or media. */
export function resumeJourney(raw: unknown, last: string | null = null): Journey {
  const value = (raw && typeof raw === "object" ? raw : {}) as Partial<Journey>;
  const preparedFor = slug(value.preparedFor);
  let page = valid(value.page) ? value.page : last && Object.hasOwn(legacy, last) ? legacy[last] : 1;
  if (page >= 28 && !preparedFor) page = 27;
  // Pages 2 to 9 were the old questions and the Ark story. Someone who stopped there has met the app,
  // so they go on at the first question. Anyone further along stays where they were.
  const oldIntro = page > 1 && page < PRACTICE_PAGE;
  if (oldIntro) page = 1;
  return {
    page,
    history: [...new Set(pages(value.history).map((p) => (p < PRACTICE_PAGE ? 1 : p)))].filter((p) => p < page),
    skipped: pages(value.skipped),
    // Beyond the intro, Back from practice returns to its last screen.
    intro: resumeIntro(value.intro, oldIntro ? "routine" : page > 1 ? "rhythm" : "welcome"),
    registrationId: slug(value.registrationId),
    registrationOwner: slug(value.registrationOwner),
    savingAlarm: value.savingAlarm === true,
    preparedFor,
    alarmId: slug(value.alarmId),
  };
}

export function advance(state: Journey, next: number, skip = false): Journey {
  if (!valid(next) || next === state.page) return state;
  if (next < state.page) {
    return { ...state, page: next, history: state.history.filter((n) => n < next) };
  }
  const skipped = state.skipped.filter((p) => p !== state.page);
  if (skip) skipped.push(state.page);
  // The first lesson and confession have already been submitted by their summaries.
  // Back cannot submit either activity a second time.
  const boundary = next === 12 || next === 15 || next === 28;
  return { ...state, page: next, skipped, history: boundary ? [] : [...state.history, state.page] };
}

export function previous(state: Journey): Journey {
  const to = state.history.at(-1);
  if (!to || state.page >= 28) return state;
  return { ...state, page: to, history: state.history.slice(0, -1) };
}

export function reminderAction(platform: string, permission: string, canAsk: boolean) {
  if (platform === "web") return "unsupported";
  if (permission === "granted" || permission === "limited") return "enabled";
  if (!canAsk || (platform === "android" && permission === "denied")) return "settings";
  return "request";
}

export function alarmAction(
  state: Pick<Journey, "savingAlarm" | "alarmId">,
  selected: boolean,
  returning: boolean,
) {
  if (returning || !selected || state.alarmId) return "skip";
  return state.savingAlarm ? "reconcile" : "add";
}
export function verifiedGuest(
  user: { id: string; email_confirmed_at?: string; email?: string; is_anonymous?: boolean } | null,
  owner: string | null,
  email: string,
) {
  return (
    !!user &&
    user.id === owner &&
    !!user.email_confirmed_at &&
    !user.is_anonymous &&
    user.email?.toLowerCase() === email.toLowerCase()
  );
}

/** Never infer ownership from a matching time or passage. The plan still checks native state. */
export function recoverRegistration(state: Journey, owner: string) {
  return state.savingAlarm && state.registrationOwner === owner ? state.registrationId : undefined;
}

/** Keep a failed attempt bound to its owner until explicitly starting over. */
export function differentOwner(state: Journey, owner: string | null) {
  if (state.page >= 28) return state.preparedFor !== owner;
  return (
    state.page === 27 && !!(state.savingAlarm || state.registrationOwner) && state.registrationOwner !== owner
  );
}
