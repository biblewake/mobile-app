/**
 * Keeping a guest's progress when they add an account (onboarding P14). Pure; tested in
 * accountLink.test.mjs. The Supabase calls are in features/onboarding/account/session.ts.
 *
 * Linking adds a login to the guest, so the user id stays the same: lessons, streak and alarms need
 * no moving. It must never turn into a change of account by accident, so the linked session is only
 * adopted after checking that it still belongs to the same user.
 */
export type LinkResult =
  /** The guest now has this login. */
  | "linked"
  /** This login already belongs to another account. Nothing changed. */
  | "exists"
  /** The server doesn't allow linking (Manual Linking is off). Nothing changed. */
  | "refused"
  /** The login or code wasn't accepted, or the server couldn't be reached. Nothing changed. */
  | "failed";

export interface AuthProblem {
  code?: string;
  status?: number;
}

const EXISTS = new Set(["identity_already_exists", "email_exists", "user_already_exists"]);

export function linkProblem(error: AuthProblem): Exclude<LinkResult, "linked"> {
  if (error.code && EXISTS.has(error.code)) return "exists";
  return error.code === "manual_linking_disabled" ? "refused" : "failed";
}

export interface LinkSteps {
  /** The session on this phone, or null. */
  current(): Promise<{ id: string; anonymous: boolean } | null>;
  /** Asks the server to link, without touching the session on this phone. */
  link(): Promise<{ userId: string | null; error: AuthProblem | null }>;
  /** Brings the phone's own session up to date. */
  adopt(): Promise<void>;
}

export async function linkGuest(steps: LinkSteps): Promise<LinkResult> {
  const guest = await steps.current();
  if (!guest?.anonymous) return "failed";
  const { userId, error } = await steps.link();
  if (error) return linkProblem(error);
  // A server that signed in instead of linking: its session was never adopted, so nothing changed.
  if (userId !== guest.id) return "refused";
  // Linked either way; a failed refresh catches up by itself.
  await steps.adopt().catch(() => {});
  return "linked";
}

/**
 * Before a guest opens another account. Nobody can sign in as that guest again, so practice still
 * waiting would never be counted: a guest leaves only once all of it is sent, and not knowing counts as
 * waiting. With nobody signed in there is nobody to send it for: practice without an owner goes to the
 * account being opened, like the alarms, and an earlier person's stays theirs.
 */
export async function beforeSwitch<T>(leaving: boolean, allSent: () => Promise<boolean>, go: () => Promise<T>): Promise<T | "queued"> {
  if (leaving && !(await allSent().catch(() => false))) return "queued";
  return go();
}

/** Six digits, whatever was typed or pasted. */
export function codeDigits(text: string): string {
  return text.replace(/\D/g, "").slice(0, 6);
}
export const CODE_LENGTH = 6;
/** Supabase sends at most one code a minute to an address. */
export const RESEND_SECONDS = 60;

export const validEmail = (text: string): boolean => /^\S+@\S+\.\S+$/.test(text.trim());

export type CodeProblem = "code" | "wait" | "noAccount" | "exists" | "refused" | "generic";
/** What to say when sending or checking an email code didn't work. */
export function codeProblem(error: AuthProblem): CodeProblem {
  switch (error.code) {
    case "otp_expired":
    case "invalid_credentials":
      return "code";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "wait";
    // Signing in with an address nobody uses, while new sign-ups by code are not asked for.
    case "otp_disabled":
    case "signup_disabled":
    case "user_not_found":
      return "noAccount";
    case "email_exists":
      return "exists";
    case "manual_linking_disabled":
      return "refused";
    default:
      return "generic";
  }
}
