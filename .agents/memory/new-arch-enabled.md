---
name: New Architecture
description: Preserve New Architecture when resolving native-module compatibility problems.
---

Keep New Architecture enabled; do not disable it as a shortcut for native-module problems. SDK 57 makes it mandatory, so the obsolete app-config flag should remain absent.

**Why:** Bible Wake has a history of launch failures around native module initialization. Lazy native initialization and module-specific investigation are important safeguards; changing architecture is not a substitute for finding the incompatible module.

**How to apply:** Investigate the failing native module and preserve existing lazy loading and fatal-handler isolation. Do not restore the removed flag merely because an older note describes it as permanent.
