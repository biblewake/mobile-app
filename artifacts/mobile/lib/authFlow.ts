export function createGoogleOAuthOptions(redirectTo: string) {
  return {
    redirectTo,
    skipBrowserRedirect: true,
    queryParams: {
      prompt: "select_account",
    },
  } as const;
}

interface ContinuationRef {
  current: boolean;
}

interface AccountSession {
  user?: {
    is_anonymous?: boolean;
  };
}

export type AccountSignInMethod = "google" | "apple" | "anonymous" | null;

/**
 * Claims the account-screen transition exactly once. Anonymous Supabase
 * sessions only advance when they were created by the guest-login action.
 */
export function claimAccountContinuation(
  continuedRef: ContinuationRef,
  session: AccountSession | null,
  attemptedMethod: AccountSignInMethod,
): boolean {
  if (!session || continuedRef.current) return false;
  if (session.user?.is_anonymous === true && attemptedMethod !== "anonymous") {
    return false;
  }
  continuedRef.current = true;
  return true;
}