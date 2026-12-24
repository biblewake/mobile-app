# Progression and Me, 2026-12-14

Branch `codex/phase45-progression`. Daily Goals db0bf39 adds the /me/goals route, editor and Home link. Me uses the current profile, settled level, XP and streak, Journey and Release 1 destinations. Avoid P1 stats and awards. Navigation 2.2 reserves 2.1 for onboarding #120. Reconcile these version rows when bringing the drafts together.

Check on hardware with a saved session, signed out and offline. Test large text, screen reader labels, returning to Home after changing goals, profile switching, and checking that editing goals does not schedule or disable alarms. No schema or native changes. No tunnel is required for automated tests.

## Integration, 2026-12-15

PR #121 includes the three workstreams. Dove Profile and Journey replay use earned milestones only. Streak and Activity History refresh on return, foreground and settlement. Settings 76–91 uses the existing destinations and internal panels. Routine editing changes the chosen pillars on the device. There is one server flag per pillar, so the extra two- and three-session targets are omitted. Profile editing is accessible from Me and Settings.

Through 9b49593, the same add-alarm owner guard as #120 is included. A recovery snapshot without an owner is ignored until the next successful load. Native reconciliation still runs independently. Sign-out and deletion do not cancel device alarms. Review the independent alarm findings with the [device checklist](../../qa/PHASE_4_5_DEVICE_CHECKS.md), especially switching accounts during native edits. No live user operations were performed.

Before landing the other drafts, reconcile the #120 navigation version with 2.2.0 and preserve the internal onboarding pages. #116 replaces the old troubleshooting sheet with Alarm Help. Keep the Settings panels here and wire the new help route when that draft lands. Preserve all translation namespaces and the history refresh tests.
