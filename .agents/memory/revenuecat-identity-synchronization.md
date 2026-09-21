---
name: RevenueCat identity synchronization
description: Rules for preventing subscription entitlement leakage when Supabase accounts change on one device.
---

RevenueCat identity must follow the resolved Supabase session before subscription access is evaluated. Native `logIn` and `logOut` operations must be serialized because they cannot be cancelled; stale React effects alone do not prevent an older native call from finishing last.

**Why:** RevenueCat persists an app user on the device. An unscoped CustomerInfo cache or overlapping identity operations can let a new account temporarily inherit the prior account's entitlement. Treating any logout error as "already anonymous" can also relabel identified CustomerInfo as anonymous.

**How to apply:** Clear account-scoped subscription state during a session transition; serialize identity, purchase, and restore native operations together; verify the SDK identity before publishing identity-keyed CustomerInfo. Gate access synchronously on the active identity matching the desired account. A sync failure must keep account access blocked until a verified retry succeeds.