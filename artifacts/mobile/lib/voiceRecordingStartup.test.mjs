import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { startVoiceRecording, safeRecordingError } from "./voiceRecordingStartup.ts";

function startup(overrides = {}) {
  const events = [];
  const failures = [];
  const options = {
    pauseAlarm: async () => { events.push("pause"); },
    requestPermission: async () => { events.push("permission"); return { granted: true }; },
    configureAudio: async () => { events.push("configure"); },
    prepare: async () => { events.push("prepare"); },
    record: () => { events.push("record"); },
    isRecording: () => true,
    cleanup: async () => { events.push("cleanup"); },
    isCancelled: () => false,
    sleep: async () => {},
    onFailure: (stage, detail, attempt) => failures.push({ stage, detail, attempt }),
    ...overrides,
  };
  return { options, events, failures };
}

test("microphone setup waits for alarm pause before permission, session, and recording", async () => {
  let releasePause;
  const paused = new Promise((resolve) => { releasePause = resolve; });
  const { options, events } = startup({ pauseAlarm: () => paused });
  const result = startVoiceRecording(options);
  await Promise.resolve();
  assert.deepEqual(events, []);
  releasePause();
  assert.deepEqual(await result, { ok: true });
  assert.deepEqual(events, ["permission", "configure", "prepare", "record"]);
});

test("a recoverable native preparation failure is cleaned up and retried once", async () => {
  let attempts = 0;
  const { options, events, failures } = startup({
    prepare: async () => { if (++attempts === 1) throw new Error("AVAudioSession busy"); },
  });
  assert.equal((await startVoiceRecording(options)).ok, true);
  assert.equal(attempts, 2);
  assert.equal(events.filter((event) => event === "cleanup").length, 1);
  assert.equal(failures[0].stage, "prepare");
  assert.match(failures[0].detail, /AVAudioSession busy/);
});

test("resolved native start without confirmed recording never reports success", async () => {
  const { options, failures, events } = startup({ isRecording: () => false });
  const result = await startVoiceRecording(options);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "native");
  assert.equal(failures.length, 2);
  assert.ok(failures.every((failure) => failure.stage === "record"));
  assert.equal(events.filter((event) => event === "record").length, 2);
  assert.equal(events.filter((event) => event === "cleanup").length, 2);
});

test("denied microphone permission has an actionable error and is not retried automatically", async () => {
  const { options, failures, events } = startup({ requestPermission: async () => ({ granted: false }) });
  const result = await startVoiceRecording(options);
  assert.equal(result.reason, "permission");
  assert.match(result.message, /Settings/);
  assert.equal(failures.length, 1);
  assert.deepEqual(events, ["pause"]);
});

test("alarm-pause failure never enables the recording session", async () => {
  const { options, failures, events } = startup({ pauseAlarm: async () => { throw new Error("pause failed"); } });
  const result = await startVoiceRecording(options);
  assert.equal(result.ok, false);
  assert.deepEqual(events, []);
  assert.deepEqual(failures.map((failure) => failure.stage), ["alarm-pause", "alarm-pause"]);
});

test("unmount during prepare cleans up without recording or retrying", async () => {
  let cancelled = false;
  const { options, events, failures } = startup({
    prepare: async () => { cancelled = true; },
    isCancelled: () => cancelled,
  });
  const result = await startVoiceRecording(options);
  assert.equal(result.reason, "cancelled");
  assert.ok(events.includes("cleanup"));
  assert.ok(!events.includes("record"));
  assert.equal(failures.length, 0);
});

test("startup diagnostics redact recording URLs and credentials", () => {
  const detail = safeRecordingError(new Error("failed file:///private/record.m4a https://example.invalid?token=private Bearer abc.def api_key=hidden"));
  assert.doesNotMatch(detail, /private|abc\.def|hidden/);
  assert.match(detail, /redacted/);
});

test("both verse modes use the same automatic recording handoff; checks still run first", () => {
  const flow = readFileSync(new URL("../components/recital/RecitalFlow.tsx", import.meta.url), "utf8");
  const screen = readFileSync(new URL("../components/recital/ReciteFromMemory.tsx", import.meta.url), "utf8");
  const ringing = readFileSync(new URL("../app/alarm/ringing.tsx", import.meta.url), "utf8");
  assert.match(flow, /onBeforeRecording=\{onBeforeRecording \?\? onAlarmStop\}/);
  assert.match(flow, /verseMode=\{effectiveVerseMode\}/);
  assert.match(screen, /beforeStart: onBeforeRecording/);
  assert.match(screen, /setTimeout\(\(\) => \{ void start\(\); \}, 400\)/);
  assert.match(screen, /clearTimeout\(timer\)/);
  assert.doesNotMatch(screen, /startedRef|keepAlarmRinging|try again";/);
  assert.match(screen, /transcript !== null/);
  assert.match(screen, /disabled=\{!isRecording\}/);
  const ready = readFileSync(new URL("../components/recital/ReciteVisible.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(screen + ready, /CameraView|useCameraPermissions|Alert\.alert/);
  assert.doesNotMatch(ready, /requestRecordingPermissions|useVoiceRecorder/);
  assert.match(ready, /onPress=\{onContinue\} hitSlop=\{16\} testID="recital-mic"/);
  assert.match(screen, /isDeclare \? <RevealedVerse text=\{text\} reading=\{isRecording\} showAll=\{failed\}/);
  // D-046: no typing or leaving button while reciting, but always a way out once it can't go on.
  assert.doesNotMatch(ready, /typeInstead/);
  assert.match(screen, /\{wayOut && onTypeInstead &&/);
  assert.match(screen, /\{wayOut && onLeave &&/);
  assert.match(screen, /const wayOut = failed \|\| slow;/);
  assert.match(flow, /onLeave=\{onDismiss\}/);
  assert.match(flow, /\(step === "reciteTyped" \|\| step === "tryAgain"\) && \(/);
  assert.match(flow, /variant="ghost" size="md" label=\{t\("wakeFlow.leave"\)\} onPress=\{onDismiss\}/);
  assert.match(flow, /!isTest && occurrence\?\.kind === "scheduled" && outcome/);
  assert.match(screen, /<ScrollView/);
  assert.match(ringing, /await playbackTaskRef\.current/);
  assert.match(ringing, /onComplete=\{\(\) => setPhase\("recital"\)\}/);
  assert.match(ringing, /onAlarmStop=\{stopAlarm\}/);
  assert.match(ringing, /onBeforeRecording=\{\(\) => stopAlarm\(true\)\}/);
});
