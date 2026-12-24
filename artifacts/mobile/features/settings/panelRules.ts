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

export function canDelete(owner: string, sessionUser: string | undefined, idle: boolean) {
  return idle && !!owner && owner === sessionUser;
}
