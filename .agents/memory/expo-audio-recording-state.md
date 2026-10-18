---
name: Expo Audio recording confirmation
description: Distinguish SDK 57 internal recording status from the actual iOS microphone recording flag.
---

Do not treat a resolved recording-start call or `getStatus().isRecording` alone as proof that audio capture started. Confirm the recorder's native `isRecording` property before presenting an active recording UI.

**Why:** The installed SDK 57 iOS implementation updates its internal state after calling AVAudioRecorder's record method without checking its Boolean return value. Its status dictionary uses that internal state, whereas the native property reads AVAudioRecorder's actual recording flag. This is a verification caveat, not proof of the original reported device failure.

**How to apply:** Retain real startup-stage errors, confirm native activity, bound retries, and distinguish microphone failures from failed verse accuracy. Alarm playback must be paused before configuring the recording session, including when pending playback initialization or alarm hydration updates are involved.
