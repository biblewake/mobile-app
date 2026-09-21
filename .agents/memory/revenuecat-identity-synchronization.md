---
name: RevenueCat identity synchronization
description: Rules for preventing subscription entitlement leakage when Supabase accounts change on one device.
---

On Android, RevenueCat identity must follow the resolved Supabase session before subscription access is evaluated. Native `logIn` and `logOut` operations must be serialized because they cannot be cancelled; stale React effects alone do not prevent an older native call from finishing last. iOS intentionally retains its established RevenueCat behavior.

**Why:** RevenueCat persists an app user on the device. An unscoped CustomerInfo cache or overlapping identity operations can let a new account temporarily inherit the prior account's entitlement. Treating any logout error as "already anonymous" can also relabel identified CustomerInfo as anonymous.

**How to apply:** Apply the account-scoped cache, identity verification, and serialized identity/purchase/restore operations only when `Platform.OS === "android"`. Gate Android access synchronously on the active identity matching the desired account. Do not route iOS through this protection unless explicitly requested.