---
name: Native upload diagnostics
description: Interpret SDK 57 upload failures without confusing transport errors with Supabase authentication or AI rejection.
---

Keep native multipart uploads on the paired Expo File and Expo fetch APIs rather than mixing Blob-style bodies with React Native URI-object file parts.

**Why:** The user confirmed transcription worked after this upload change. Photo uploads showed a similar pre-response failure, but that similarity alone does not prove the same underlying cause.

**How to apply:** Preserve the API pairing for new native uploads. An upload-stage failure without an HTTP response does not establish that Supabase rejected a JWT or that the handler never ran; require a response status, gateway logs, or a device trace before making either claim.
