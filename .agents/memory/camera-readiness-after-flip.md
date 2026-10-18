---
name: Camera readiness after flipping
description: SDK 57 iOS camera mount readiness is not a repeated camera-switch completion event.
---

Do not clear application camera readiness on a facing change and depend solely on another mount-readiness callback from the same native view.

**Why:** The installed SDK 57 iOS camera implementation guards readiness dispatch with a per-view initial-session flag. Switching devices on an already-mounted camera does not reset that flag, so capture can remain disabled indefinitely even while the preview works.

**How to apply:** Model actual camera-instance or switch readiness explicitly. If remounting to obtain a new readiness event, distinguish instances so stale callbacks cannot enable capture for a newer camera, and preserve temporary-photo/request cleanup.
