// iOS bridge for the NativeAlarmModule (BW-G2-02), on AlarmKit through the
// patched expo-alarm-kit (patches/expo-alarm-kit@0.1.11.patch). iOS 26+ only
// (D-016); below that the module uses the unavailable engine.
//
// AlarmKit rings, snoozes and stops on its own, including from the system UI
// with the app not running. It only reports WHICH alarm is alerting, so this
// layer derives the occurrence from the alarm's cached schedule (deterministic
// ids, contract §2) and keeps a small ring record in the App Group:
//   - a new "alerting" state starts a ring: occurrence = slotForRing(spec, now)
//   - "countdown" after "alerting" is a snooze (same occurrence id)
//   - the alarm leaving "alerting" without our stop() is a stop from the
//     system UI (reason "native-ui")
// Snooze and stop taps in the system UI are also recorded natively by the
// patch's intents (takeAlarmActions), so they are counted even if JS was dead.
//
// stop() reads only AlarmKit's alerting state: no cache, record or network.
// No React Native imports, so the Node tests drive this with a fake AlarmKit.
import { MAX_RING_SECONDS } from "../../lib/contracts/alarm.ts";
import { localParts, nextOccurrences, scheduledIso, slotForRing } from "./schedule.ts";
import { occurrenceIdFor } from "./occurrenceId.ts";
import type { AlarmBridge } from "./nativeAlarm.ts";
import type {
  AlarmCapabilities,
  AlarmOfflineCacheEntry,
  AlarmPermissionStatus,
  AlarmSpec,
  NativeAlarmEvent,
  OccurrenceId,
  PermissionState,
  RingingState,
  ScheduledOccurrence,
  ScheduleResult,
  SnoozeResult,
  StopReason,
  StopResult,
} from "../../lib/contracts/alarm.ts";

export type AlarmKitState = "scheduled" | "countdown" | "paused" | "alerting";

export interface AlarmKitAction {
  alarmId: string;
  action: "dismiss" | "snooze";
  atEpochSeconds: number;
}

/** The expo-alarm-kit native module. Optional members come from the BW-G2-02 patch. */
export interface AlarmKitNative {
  configure(appGroupIdentifier: string): boolean;
  requestAuthorization(): Promise<"authorized" | "denied" | "notDetermined">;
  scheduleAlarm(options: Record<string, unknown>): Promise<boolean>;
  scheduleRepeatingAlarm(options: Record<string, unknown>): Promise<boolean>;
  cancelAlarm(id: string): Promise<boolean>;
  getAllAlarms(): string[];
  getAuthorizationState?(): "authorized" | "denied" | "notDetermined";
  getAlarmStates?(): { id: string; state: AlarmKitState }[];
  stopAlarm?(id: string): Promise<boolean>;
  countdownAlarm?(id: string): Promise<boolean>;
  setStoreValue?(key: string, value: string): void;
  getStoreValue?(key: string): string | null;
  removeStoreValue?(key: string): void;
  getStoreKeys?(prefix: string): string[];
  takeAlarmActions?(): AlarmKitAction[];
  addListener?(event: "onAlarmUpdates", listener: (payload: { alarms: { id: string; state: AlarmKitState }[] }) => void): { remove(): void };
}

export interface IosBridgeDeps {
  osVersion: string;
  appGroup: string;
  timeZone(): string;
  now?(): number;
  /** Localized AlarmKit labels (alarm.notification.*). */
  strings(): { title: string; stop: string; snooze: string };
  /** A random UUIDv4, lowercase (test rings). */
  randomUuid(): string;
  microphonePermission?(): Promise<PermissionState>;
}

interface RingRecord {
  /** AlarmKit alarm id: the AlarmId for scheduled rings, the occurrence id for test rings. */
  akId: string;
  occurrenceId: OccurrenceId;
  scheduledForUtc: string;
  startedAt: number;
  snoozeCount: number;
  state: "ringing" | "snoozed";
  reringAt: number | null;
  kind: "scheduled" | "test";
}

/** App Group keys (UserDefaults suite shared with AlarmKit's intents). */
export const IOS_STORE_KEYS = {
  /** AlarmOfflineCacheEntry per AlarmId (contract §5). */
  cache: "bw.alarm.cache.",
  /** Cache entry for a test ring, per test occurrence id. */
  test: "bw.alarm.test.",
  /** The ring in progress (RingRecord). */
  ring: "bw.alarm.ring",
  /** Recent occurrence ids that already have a terminal outcome. */
  finished: "bw.alarm.finished",
  /** Device time zone at the last schedule or reconcile. */
  zone: "bw.alarm.zone",
} as const;
const KEY = IOS_STORE_KEYS;
const FINISHED_MEMORY = 32;

/** Whether expo-alarm-kit carries the BW-G2-02 patch. */
export function isPatchedAlarmKit(ak: AlarmKitNative | null | undefined): ak is Required<AlarmKitNative> {
  return !!ak && typeof ak.getAlarmStates === "function" && typeof ak.stopAlarm === "function" && typeof ak.setStoreValue === "function";
}

/** AlarmKit weekdays: 1 = Sunday … 7 = Saturday. Contract: ISO, 1 = Monday … 7 = Sunday. */
export function alarmKitWeekday(iso: number): number {
  return iso === 7 ? 1 : iso + 1;
}

/** AlarmKit sound name: the bundled file, as plugins/withAlarmSounds.js flattens it ("bright_chirps" -> "chirps.mp3"). */
export function alarmKitSoundName(soundId: string): string {
  const separator = soundId.indexOf("_");
  return `${separator >= 0 ? soundId.slice(separator + 1) : soundId}.mp3`;
}

export function createIosBridge(ak: Required<AlarmKitNative>, deps: IosBridgeDeps): AlarmBridge {
  const now = () => deps.now?.() ?? Date.now();
  let configured = false;
  let deliver: ((event: NativeAlarmEvent) => void) | null = null;

  function ensureConfigured(): boolean {
    if (!configured) {
      try {
        configured = ak.configure(deps.appGroup);
      } catch {
        configured = false;
      }
    }
    return configured;
  }

  // ── App Group store ──────────────────────────────────────────────────────

  function read<T>(key: string): T | null {
    try {
      const raw = ak.getStoreValue(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }
  function write(key: string, value: unknown) {
    ak.setStoreValue(key, JSON.stringify(value));
  }
  const entryFor = (akId: string) => read<AlarmOfflineCacheEntry>(KEY.cache + akId);
  const testEntryFor = (akId: string) => read<AlarmOfflineCacheEntry>(KEY.test + akId);
  const readRing = () => read<RingRecord>(KEY.ring);
  const writeRing = (record: RingRecord | null) => (record ? write(KEY.ring, record) : ak.removeStoreValue(KEY.ring));

  function cachedEntries(): AlarmOfflineCacheEntry[] {
    const out: AlarmOfflineCacheEntry[] = [];
    for (const key of ak.getStoreKeys(KEY.cache)) {
      const entry = read<AlarmOfflineCacheEntry>(key);
      if (entry?.spec) out.push(entry);
    }
    return out;
  }

  function alarmStates(): { id: string; state: AlarmKitState }[] {
    try {
      return ak.getAlarmStates();
    } catch {
      return [];
    }
  }

  function stillHeld(akId: string): boolean {
    try {
      return ak.getAlarmStates().some((s) => s.id === akId);
    } catch {
      return true; // Unknown is not "gone".
    }
  }

  /** Occurrences already given a terminal outcome, so a late system-UI record never counts twice. */
  function markFinished(occurrenceId: string): boolean {
    const finished = read<string[]>(KEY.finished) ?? [];
    if (finished.includes(occurrenceId)) return false;
    finished.push(occurrenceId);
    write(KEY.finished, finished.slice(-FINISHED_MEMORY));
    return true;
  }

  function emit(event: NativeAlarmEvent) {
    deliver?.(event);
  }

  // ── ring records ─────────────────────────────────────────────────────────

  function newRecord(akId: string, at: number): RingRecord {
    const test = testEntryFor(akId);
    if (test) {
      return { akId, occurrenceId: akId as OccurrenceId, scheduledForUtc: scheduledIso(at), startedAt: at, snoozeCount: 0, state: "ringing", reringAt: null, kind: "test" };
    }
    const entry = entryFor(akId);
    const slot = entry ? slotForRing(entry.spec, at, deps.timeZone()) : null;
    const scheduledForUtc = slot?.scheduledForUtc ?? scheduledIso(at);
    return {
      akId,
      occurrenceId: slot?.occurrenceId ?? occurrenceIdFor(akId, scheduledForUtc),
      scheduledForUtc,
      startedAt: at,
      snoozeCount: 0,
      state: "ringing",
      reringAt: null,
      kind: "scheduled",
    };
  }

  function ringingState(record: RingRecord): RingingState {
    const entry = record.kind === "test" ? testEntryFor(record.akId) : entryFor(record.akId);
    const alarmId = record.kind === "test" ? (entry?.spec.alarmId ?? null) : entry ? record.akId : null;
    return {
      occurrenceId: record.occurrenceId,
      alarmId,
      startedAtUtc: new Date(record.startedAt).toISOString(),
      snoozeCount: record.snoozeCount,
      source: "ios-alarmkit",
      cached: entry,
      kind: record.kind,
    } as RingingState;
  }

  function snoozeMinutes(record: RingRecord): number {
    const entry = record.kind === "test" ? testEntryFor(record.akId) : entryFor(record.akId);
    return entry?.spec.snooze.minutes ?? 9;
  }

  function finish(record: RingRecord, reason: StopReason, at = now()) {
    writeRing(null);
    if (record.kind === "test") ak.removeStoreValue(KEY.test + record.akId);
    if (markFinished(record.occurrenceId)) {
      emit({ type: "stopped", occurrenceId: record.occurrenceId, reason, atUtc: new Date(at).toISOString() });
    }
  }

  function markSnoozed(record: RingRecord, at = now()): RingRecord {
    const next: RingRecord = { ...record, state: "snoozed", snoozeCount: record.snoozeCount + 1, reringAt: at + snoozeMinutes(record) * 60_000 };
    writeRing(next);
    emit({ type: "snoozed", occurrenceId: next.occurrenceId, reringAtUtc: new Date(next.reringAt!).toISOString(), snoozeCount: next.snoozeCount });
    return next;
  }

  /** Snooze and stop taps the patch's intents recorded, possibly while JS was dead. */
  function applyRecordedActions() {
    let actions: AlarmKitAction[] = [];
    try {
      actions = ak.takeAlarmActions();
    } catch {
      return;
    }
    for (const action of actions.sort((a, b) => a.atEpochSeconds - b.atEpochSeconds)) {
      const at = action.atEpochSeconds * 1000;
      let record = readRing();
      if (!record || record.akId !== action.alarmId) record = newRecord(action.alarmId, at);
      if (action.action === "snooze") {
        if (record.state === "ringing") markSnoozed(record, at);
      } else {
        finish(record, "native-ui", at);
      }
    }
  }

  /** Brings the ring record in line with AlarmKit's states. */
  function sync(states = alarmStates()): RingRecord | null {
    let record = readRing();
    if (record) {
      const state = states.find((s) => s.id === record!.akId)?.state;
      if (record.state === "ringing") {
        if (state === "countdown") record = markSnoozed(record);
        else if (state !== "alerting") {
          finish(record, "native-ui");
          record = null;
        } else if (now() - record.startedAt >= MAX_RING_SECONDS * 1000) {
          // Ringing always ends (contract §4.5); enforced while the app runs.
          void ak.stopAlarm(record.akId).catch(() => false);
          finish(record, "timeout");
          // `states` predates the stop; don't read the same alert as a new ring.
          return null;
        }
      } else if (state === "alerting") {
        record = { ...record, state: "ringing", reringAt: null };
        writeRing(record);
        emit({ type: "ringing", ringing: ringingState(record) });
      } else if (state !== "countdown" && state !== "paused") {
        // The snooze countdown was ended from the system UI.
        finish(record, "native-ui");
        record = null;
      }
    }
    if (!record || record.state !== "ringing") {
      const alerting = states.find((s) => s.state === "alerting" && s.id !== record?.akId);
      if (alerting && !record) {
        record = newRecord(alerting.id, now());
        writeRing(record);
        emit({ type: "ringing", ringing: ringingState(record) });
      }
    }
    return record;
  }

  // ── scheduling ───────────────────────────────────────────────────────────

  async function armAlarmKit(spec: AlarmSpec): Promise<boolean> {
    const labels = deps.strings();
    const common = {
      id: spec.alarmId,
      title: labels.title,
      soundName: alarmKitSoundName(spec.soundId),
      stopButtonLabel: labels.stop,
      snoozeButtonLabel: labels.snooze,
      snoozeEnabled: spec.snooze.allowed,
      snoozeDuration: Math.round(spec.snooze.minutes * 60),
      launchAppOnDismiss: true,
      doSnoozeIntent: true,
      launchAppOnSnooze: false,
      dismissPayload: spec.alarmId,
      snoozePayload: spec.alarmId,
    };
    if (spec.schedule.kind === "weekly") {
      const [hour, minute] = spec.schedule.localTime.split(":").map(Number);
      return ak.scheduleRepeatingAlarm({ ...common, hour, minute, weekdays: spec.schedule.weekdays.map(alarmKitWeekday) });
    }
    const [next] = nextOccurrences(spec, now(), deps.timeZone());
    if (!next) return false;
    return ak.scheduleAlarm({ ...common, epochSeconds: Math.floor(Date.parse(next.scheduledForUtc) / 1000) });
  }

  function planned(entry: AlarmOfflineCacheEntry): ScheduledOccurrence[] {
    return nextOccurrences(entry.spec, now(), deps.timeZone());
  }

  function permission(): PermissionState {
    try {
      const state = ak.getAuthorizationState();
      return state === "authorized" ? "granted" : state === "denied" ? "denied" : "not-determined";
    } catch {
      return "not-determined";
    }
  }

  async function stopWith(reason: StopReason): Promise<StopResult> {
    const states = alarmStates();
    const alerting = states.find((s) => s.state === "alerting");
    const record = readRing();
    if (!alerting) {
      if (record?.state === "ringing") {
        finish(record, reason);
        return { wasRinging: true, occurrenceId: record.occurrenceId };
      }
      return { wasRinging: false, occurrenceId: null };
    }
    // False means AlarmKit refused. Never report silence then: the caller re-reads the native state.
    if ((await ak.stopAlarm(alerting.id)) === false) throw new Error("AlarmKit did not stop the alarm");
    const ringing = record && record.akId === alerting.id && record.state === "ringing" ? record : newRecord(alerting.id, now());
    finish(ringing, reason);
    return { wasRinging: true, occurrenceId: ringing.occurrenceId };
  }

  const capabilities: AlarmCapabilities = {
    platform: "ios",
    osVersion: deps.osVersion,
    engine: "ios-alarmkit",
    ringsInSilentMode: true,
    ringsThroughFocus: true,
    loopsUntilStopped: true,
    nativeStopControl: true,
    snooze: true,
    maxRingSeconds: null,
  };

  return {
    getCapabilities: async () => ({ ...capabilities }),

    async getPermissionStatus(): Promise<AlarmPermissionStatus> {
      const scheduleAlarms = permission();
      return {
        engine: "ios-alarmkit",
        scheduleAlarms,
        notifications: "not-applicable",
        fullScreenIntent: "not-applicable",
        ignoreBatteryOptimizations: "not-applicable",
        microphone: deps.microphonePermission ? await deps.microphonePermission().catch((): PermissionState => "not-determined") : "not-determined",
        canRing: scheduleAlarms === "granted",
      };
    },

    async requestPermission(kind) {
      if (kind !== "schedule-alarms") return "not-applicable";
      try {
        const status = await ak.requestAuthorization();
        return status === "authorized" ? "granted" : status === "denied" ? "denied" : "not-determined";
      } catch {
        return "denied";
      }
    },

    async schedule(spec): Promise<ScheduleResult> {
      if (!ensureConfigured()) return { status: "rejected", reason: "engine-unavailable" };
      if (permission() !== "granted") return { status: "rejected", reason: "permission-denied" };
      const previous = entryFor(spec.alarmId);
      const occurrences = nextOccurrences(spec, now(), deps.timeZone());
      // The same definition AlarmKit already holds: leave it alone, so a
      // re-schedule on app foreground never cancels an alert or a snooze.
      const unchanged = previous !== null && JSON.stringify(previous.spec) === JSON.stringify(spec);
      if (unchanged && spec.enabled && alarmStates().some((s) => s.id === spec.alarmId)) {
        return { status: "scheduled", occurrences };
      }
      write(KEY.cache + spec.alarmId, { schemaVersion: 1, spec, writtenAtUtc: new Date(now()).toISOString() });
      await ak.cancelAlarm(spec.alarmId).catch(() => false);
      if (!spec.enabled) return { status: "disabled" };
      if (occurrences.length === 0) return { status: "rejected", reason: "invalid-spec" };
      if (!(await armAlarmKit(spec))) return { status: "rejected", reason: "permission-denied" };
      write(KEY.zone, deps.timeZone());
      return { status: "scheduled", occurrences };
    },

    async cancel(alarmId) {
      const record = readRing();
      if (record?.akId === alarmId) {
        if (record.state === "ringing") await stopWith("alarm-cancelled");
        else writeRing(null);
      }
      // False also means "no such alarm", so ask AlarmKit whether it still holds it. If it does, keep
      // the cache (the alarm stays listed) and say so: the caller must not call it deleted.
      const cancelled = await ak.cancelAlarm(alarmId).catch(() => false);
      if (!cancelled && stillHeld(alarmId)) throw new Error("AlarmKit did not cancel the alarm");
      ak.removeStoreValue(KEY.cache + alarmId);
    },

    async cancelAll(reason) {
      await stopWith(reason === "signed-out" ? "signed-out" : "alarm-cancelled");
      writeRing(null);
      const ids = new Set([...cachedEntries().map((e) => e.spec.alarmId), ...ak.getAllAlarms(), ...alarmStates().map((s) => s.id)]);
      let held = 0;
      for (const id of ids) {
        const cancelled = await ak.cancelAlarm(id).catch(() => false);
        if (!cancelled && stillHeld(id)) held++;
        else ak.removeStoreValue(KEY.cache + id);
      }
      if (held) throw new Error(`AlarmKit did not cancel ${held} alarms`);
    },

    async list() {
      const live = new Set(alarmStates().map((s) => s.id));
      const record = sync();
      const out: ScheduledOccurrence[] = [];
      for (const entry of cachedEntries()) {
        if (!live.has(entry.spec.alarmId)) continue;
        out.push(...planned(entry).filter((o) => o.occurrenceId !== record?.occurrenceId));
      }
      if (record && record.kind === "scheduled") {
        const tz = deps.timeZone();
        const local = localParts(Date.parse(record.scheduledForUtc), tz);
        out.push({
          occurrenceId: record.occurrenceId,
          alarmId: record.akId,
          scheduledForUtc: record.scheduledForUtc as ScheduledOccurrence["scheduledForUtc"],
          scheduledLocal: { date: local.date, time: local.time, timeZone: tz },
          state: record.state,
          snoozeCount: record.snoozeCount,
          reringAtUtc: record.reringAt ? new Date(record.reringAt).toISOString() : null,
          kind: "scheduled",
        } as ScheduledOccurrence);
      }
      return out.sort((a, b) => Date.parse(a.reringAtUtc ?? a.scheduledForUtc) - Date.parse(b.reringAtUtc ?? b.scheduledForUtc));
    },

    async getRinging() {
      const record = sync();
      return record && record.state === "ringing" ? ringingState(record) : null;
    },

    async snooze(): Promise<SnoozeResult> {
      const record = sync();
      if (!record || record.state !== "ringing") return { snoozed: false, reason: "nothing-ringing" };
      const entry = record.kind === "test" ? testEntryFor(record.akId) : entryFor(record.akId);
      if (!entry || !entry.spec.snooze.allowed) return { snoozed: false, reason: "not-allowed" };
      if (record.snoozeCount >= entry.spec.snooze.maxCount) return { snoozed: false, reason: "limit-reached" };
      if (!(await ak.countdownAlarm(record.akId))) return { snoozed: false, reason: "unsupported" };
      const next = markSnoozed(record);
      return { snoozed: true, occurrenceId: next.occurrenceId, reringAtUtc: new Date(next.reringAt!).toISOString(), snoozeCount: next.snoozeCount };
    },

    stop: (request) => stopWith(request.reason),

    async reconcile(trigger) {
      ensureConfigured();
      applyRecordedActions();
      sync();
      // AlarmKit keeps alarms across reboots; re-arm any it lost, and move
      // one-time alarms (fixed instants) when the time zone changed.
      const zone = deps.timeZone();
      const zoneMoved = read<string>(KEY.zone) !== null && read<string>(KEY.zone) !== zone;
      const live = new Set(alarmStates().map((s) => s.id));
      let rescheduled = 0;
      for (const entry of cachedEntries()) {
        if (!entry.spec.enabled) continue;
        const lost = !live.has(entry.spec.alarmId);
        const moved = zoneMoved && entry.spec.schedule.kind === "once";
        if ((lost || moved) && permission() === "granted" && planned(entry).length > 0) {
          if (moved) await ak.cancelAlarm(entry.spec.alarmId).catch(() => false);
          await armAlarmKit(entry.spec).catch(() => false);
        }
        rescheduled += planned(entry).length;
      }
      write(KEY.zone, zone);
      const summary = { trigger, rescheduled, missed: 0, rungLate: 0 };
      emit({ type: "reconciled", summary });
      return summary;
    },

    async ringTest(spec) {
      const current = sync();
      if (current?.state === "ringing") return ringingState(current);
      // AlarmKit has no "ring now": a one-off alarm a few seconds ahead, UUIDv4 test occurrence.
      const id = deps.randomUuid();
      write(KEY.test + id, { schemaVersion: 1, spec, writtenAtUtc: new Date(now()).toISOString() });
      const at = now() + 5_000;
      const labels = deps.strings();
      const ok = await ak.scheduleAlarm({
        id,
        epochSeconds: Math.ceil(at / 1000),
        title: labels.title,
        soundName: alarmKitSoundName(spec.soundId),
        stopButtonLabel: labels.stop,
        snoozeButtonLabel: labels.snooze,
        snoozeEnabled: spec.snooze.allowed,
        snoozeDuration: Math.round(spec.snooze.minutes * 60),
        launchAppOnDismiss: true,
        doSnoozeIntent: true,
        launchAppOnSnooze: false,
        dismissPayload: spec.alarmId,
        snoozePayload: spec.alarmId,
      });
      if (!ok) {
        ak.removeStoreValue(KEY.test + id);
        throw new Error("AlarmKit refused the test alarm");
      }
      return {
        occurrenceId: id,
        alarmId: spec.alarmId,
        startedAtUtc: new Date(at).toISOString(),
        snoozeCount: 0,
        source: "ios-alarmkit",
        cached: { schemaVersion: 1, spec, writtenAtUtc: new Date(now()).toISOString() },
        kind: "test",
      } as RingingState;
    },

    subscribe(onEvent) {
      deliver = onEvent;
      const subscription = ak.addListener("onAlarmUpdates", ({ alarms }) => {
        try {
          sync(alarms);
        } catch (error) {
          console.warn("[alarm] AlarmKit update failed", error);
        }
      });
      return () => {
        subscription.remove();
        deliver = null;
      };
    },
  };
}
