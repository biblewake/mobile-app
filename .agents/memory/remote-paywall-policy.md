---
name: Remote paywall policy
description: User's intent for RevenueCat-managed hard-paywall design and future edits.
---

Use the user's RevenueCat-designed paywall for the hard gate, rather than
recreating its design in Bible Wake's own components. Future published design
edits should be controlled in RevenueCat without an app-code change.

**Why:** The user designed their own RevenueCat paywall and explicitly asked to
replace the custom hard paywall with it and retain dynamic RevenueCat control.

**How to apply:** Keep RevenueCat as the source of paywall layout, copy, and
packages. Do not revive the old custom subscription selector when updating the
hard gate or adding subscription options.

Settings upgrades during free access should prepare billing only for that
explicit action, without turning on the normal background subscription checks.
Keep a verified purchase/restore result scoped to the current account.

**Why:** Enabling the normal billing effects immediately after a purchase can
invalidate or replace its authoritative receipt with an earlier subscription
response. It also defeats the user's no-background-checks free-access policy.

**How to apply:** Preserve the explicit upgrade path separately from automatic
expired-access checks, including when handling cancellation or updating paid
status in Settings.
