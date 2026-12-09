/**
 * expo-router's hook for every URL the OS hands the app (navigation contract
 * §3.5). Alarm links (the legacy `biblewake://alarm-ringing?…` from installed
 * Android builds, and the contract's `biblewake://alarm/ringing?…`) open the
 * ringing screen above any gate; other links go through `parseDeepLink`, and
 * anything invalid opens Home. See lib/incomingLink.ts.
 */
import { legacyRingingLink } from "@/lib/incomingLink";
import { routeIncomingUrl } from "@/features/shell/deepLinks";

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    return routeIncomingUrl(path);
  } catch {
    // A link must never stop the app from opening (it rings alarms). If
    // anything above failed, an alarm link still goes to the ringing screen.
    try {
      const legacy = legacyRingingLink(path);
      if (legacy) return legacy.href;
    } catch {
      // fall through to Home
    }
    return "/";
  }
}
