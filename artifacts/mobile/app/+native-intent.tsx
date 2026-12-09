/**
 * expo-router's hook for every URL the OS hands the app (navigation contract
 * §3.5). Links are parsed by the contract's `parseDeepLink`; anything invalid
 * opens Home, never an error screen. See features/shell/deepLinks.ts.
 */
import { routeIncomingUrl } from "@/features/shell/deepLinks";

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    return routeIncomingUrl(path);
  } catch {
    // A link must never stop the app from opening (it rings alarms).
    return "/";
  }
}
