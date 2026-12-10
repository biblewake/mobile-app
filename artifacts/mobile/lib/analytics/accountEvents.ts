/**
 * Pure helpers for two client events (events contract, BW-G2-09):
 * - `permission_result` (`permission`, `result`, `context`): what a permission request answered.
 * - `sign_up_completed` (`method`): an account was created, never a returning sign-in.
 * The senders are features/onboarding (track() from features/analytics). No ids, no names.
 * Tested in accountEvents.test.mjs.
 */
import type { EventProperties } from "../contracts/events.ts";

export type PermissionResult = EventProperties<"permission_result">["result"];
export type PermissionKind = EventProperties<"permission_result">["permission"];
export type SignUpMethod = EventProperties<"sign_up_completed">["method"];

/** expo-notifications' IosAuthorizationStatus values (PROVISIONAL = 3, EPHEMERAL = 4). */
const IOS_PROVISIONAL = 3;
const IOS_EPHEMERAL = 4;

/**
 * An expo-notifications permission response as the event's `result`. iOS provisional and
 * ephemeral grants are `limited`; "undetermined" (the prompt never answered) is `not_asked`.
 * Anything unreadable is `not_asked`, never a guess of granted.
 */
export function notificationPermissionResult(response: unknown): PermissionResult {
  if (!response || typeof response !== "object") return "not_asked";
  const r = response as { status?: unknown; granted?: unknown; ios?: { status?: unknown } | null };
  const iosStatus = r.ios?.status;
  if (iosStatus === IOS_PROVISIONAL || iosStatus === IOS_EPHEMERAL) return "limited";
  if (r.status === "granted" || r.granted === true) return "granted";
  if (r.status === "denied") return "denied";
  return "not_asked";
}

/** An AlarmKit authorization status (or "unavailable": the user was never asked) as `result`. */
export function alarmKitPermissionResult(status: unknown): PermissionResult {
  if (status === "authorized") return "granted";
  if (status === "denied") return "denied";
  return "not_asked";
}

/**
 * Whether a just-signed-in user's account was created by this sign-in, not a returning one.
 * Supabase sets `last_sign_in_at` on every sign-in; for a new account it matches `created_at`.
 * Unknown or unparseable times count as returning, so a sign-up is never over-counted.
 */
export function isNewlyCreatedAccount(
  user: { created_at?: string | null; last_sign_in_at?: string | null } | null | undefined,
  toleranceMs = 60_000,
): boolean {
  if (!user?.created_at || !user.last_sign_in_at) return false;
  const created = Date.parse(user.created_at);
  const signedIn = Date.parse(user.last_sign_in_at);
  if (!Number.isFinite(created) || !Number.isFinite(signedIn)) return false;
  return Math.abs(signedIn - created) <= toleranceMs;
}
