/** Permission is controlled by the OS. Don't offer a prompt the device cannot show. */
export function notificationState(permission: { granted: boolean; canAskAgain: boolean } | null) {
  return {
    label: !permission ? "unknown" as const : permission.granted ? "on" as const : "off" as const,
    canRequest: !!permission && !permission.granted && permission.canAskAgain,
  };
}

/** A draft only. No automatic diagnostics, identity, attachments or submission. */
export function reportDraft(subject: string, report: string): string | null {
  if (!report.trim()) return null;
  try {
    return "mailto:support@trybiblewake.com?subject=" + encodeURIComponent(subject) +
      "&body=" + encodeURIComponent(report.trim());
  } catch {
    // A truncated UTF-16 input should leave the editor intact.
    return null;
  }
}

/**
 * What Settings offers about the account: a guest can save their progress, someone signed out can
 * sign in. `savedId` is a guest who has just linked a login, while the session may still say guest.
 */
export function accountOffer({ loading, user, savedId }: {
  loading: boolean; user: { id: string; is_anonymous?: boolean } | null; savedId: string | null;
}): "save" | "signIn" | null {
  if (loading) return null;
  if (!user) return "signIn";
  return user.is_anonymous && user.id !== savedId ? "save" : null;
}

export function canDelete(owner: string, sessionUser: string | undefined, idle: boolean) {
  return idle && !!owner && owner === sessionUser;
}
