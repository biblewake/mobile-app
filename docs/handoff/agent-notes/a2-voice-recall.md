# A2 voice recall, 2026-12-13

Branch `codex/g35-voice-recall`, based on bebc926. Page 17 uses the existing recorder,
transcription service, scoring engine and typed fallback policy. Finish checks the response
immediately. A recording discarded for help never goes to the scorer. No browser previews.

Keep `ExerciseStep` keyed by session and exercise. Review can continue passing its own header
and hint callback. A hint remains counted even after the text is hidden again. First-letter
practice remains practice. Results can use the optional second argument of `onDone`, a list
of expected WEB words with indices and marks. Keep that list in memory, out of settlement.

Next verify on hardware with permission denied and then restored, backgrounding, a network
failure, empty audio twice, first-letter help and the typed keyboard. Device metering and
microphone behavior remain unverified. The new tests cover elapsed time, bounded real levels
and expected-word metadata. The existing recital tests cover scoring and fallback decisions.

Guest recital follow-up, 2026-12-14. Display all forced typing reasons from the shared input plan so session problems have their own explanation. Verify the early guest session on a fresh device together with codex/guest-recital.
