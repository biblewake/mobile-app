// In-memory fake of NativeAlarmModule (lib/contracts/alarm.ts), BW-G1-05.
//
// It follows docs/contracts/native-alarm.md so that:
//   - alarm.test.mjs can assert the contract invariants against it, and
//   - G2 screens can be tested against it before the native code changes.
// Fake-only controls live under `fake.*` (clock, time zone, reboot, damage).
// Node only (uses node:crypto); never import it from app code.
import { Buffer } from "node:buffer";
import { createHash, randomUUID } from "node:crypto";
import {
  DEFAULT_SNOOZE_MAX_COUNT,
  MAX_RING_SECONDS,
  MISSED_RING_GRACE_MINUTES,
  OFFLINE_CACHE_SCHEMA_VERSION,
  TERMINAL_OCCURRENCE_STATES,
} from "./alarm.ts";
import { ALARM_OCCURRENCE_NAMESPACE, alarmOccurrenceName } from "./ids.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

// ── Occurrence ids (docs/contracts/ids.md) ──────────────────────────────────

export function occurrenceIdFor(alarmId, scheduledForUtc) {
  const ns = Buffer.from(ALARM_OCCURRENCE_NAMESPACE.replace(/-/g, ""), "hex");
  const hash = createHash("sha1")
    .update(ns)
    .update(alarmOccurrenceName(alarmId, scheduledForUtc), "utf8")
    .digest();
  const b = hash.subarray(0, 16);
  b[6] = (b[6] & 0x0f) | 0x50; // version 5
  b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ── Wall-clock ↔ UTC in an IANA zone ────────────────────────────────────────

const ISO_WEEKDAY = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

export function localParts(ms, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
    })
      .formatToParts(new Date(ms))
      .map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
    weekday: ISO_WEEKDAY[parts.weekday],
  };
}

function offsetAt(ms, timeZone) {
  const p = localParts(ms, timeZone);
  const [y, mo, d] = p.date.split("-").map(Number);
  const [h, mi] = p.time.split(":").map(Number);
  return Date.UTC(y, mo - 1, d, h, mi) - Math.floor(ms / MINUTE) * MINUTE;
}

/**
 * UTC instant for a wall-clock time in a zone. DST rules (contract §Time):
 * a time in the spring-forward gap moves forward by the gap length
 * (02:30 → 03:30); a time that occurs twice rings at the earlier instant.
 */
export function wallClockToUtc(date, time, timeZone) {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const before = offsetAt(guess - DAY, timeZone);
  const after = offsetAt(guess + DAY, timeZone);
  const valid = [...new Set([before, after])]
    .map((offset) => guess - offset)
    .filter((t) => {
      const p = localParts(t, timeZone);
      return p.date === date && p.time === time;
    })
    .sort((a, b) => a - b);
  if (valid.length > 0) return valid[0];
  return guess - before; // gap: pre-transition offset = shifted forward by the gap
}

function iso(ms) {
  return new Date(ms).toISOString();
}

/** ScheduledForUtc: minute precision, "YYYY-MM-DDTHH:MM:00Z". */
function scheduledIso(ms) {
  return new Date(ms).toISOString().slice(0, 16) + ":00Z";
}

function addDays(date, days) {
  const [y, mo, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, d + days)).toISOString().slice(0, 10);
}

// ── Platform profiles ───────────────────────────────────────────────────────

export const PROFILES = {
  android: {
    platform: "android",
    osVersion: "15",
    engine: "android-alarm-manager",
    ringsInSilentMode: true,
    ringsThroughFocus: true,
    loopsUntilStopped: true,
    nativeStopControl: true,
    snooze: true,
    maxRingSeconds: null,
  },
  "ios-26": {
    platform: "ios",
    osVersion: "26.1",
    engine: "ios-alarmkit",
    ringsInSilentMode: true,
    ringsThroughFocus: true,
    loopsUntilStopped: true,
    nativeStopControl: true,
    snooze: true,
    maxRingSeconds: null,
  },
  "ios-18": {
    platform: "ios",
    osVersion: "18.6",
    engine: "ios-local-notification",
    ringsInSilentMode: false,
    ringsThroughFocus: false,
    loopsUntilStopped: false,
    nativeStopControl: true,
    snooze: false,
    maxRingSeconds: 30,
  },
};

const RING_SOURCE = {
  "android-alarm-manager": "android-alarm-service",
  "ios-alarmkit": "ios-alarmkit",
  "ios-local-notification": "ios-local-notification",
};

// ── The fake ────────────────────────────────────────────────────────────────

export function createFakeNativeAlarm({
  now = Date.UTC(2026, 11, 7, 12, 0),
  timeZone = "America/New_York",
  profile = "android",
  permissions = {},
} = {}) {
  const caps = { ...PROFILES[profile] };
  let clock = now;
  let zone = timeZone;
  const specs = new Map(); // alarmId -> spec (native definition)
  const cache = new Map(); // alarmId -> AlarmOfflineCacheEntry
  const occurrences = new Map(); // occurrenceId -> occurrence
  const listeners = new Set();
  const events = [];
  let ringing = null; // { occurrenceId, startedAt }

  const perms = {
    scheduleAlarms: "granted",
    notifications: "granted",
    fullScreenIntent: caps.platform === "android" ? "granted" : "not-applicable",
    ignoreBatteryOptimizations: caps.platform === "android" ? "granted" : "not-applicable",
    microphone: "granted",
    ...permissions,
  };

  function emit(event) {
    events.push(event);
    for (const l of listeners) l(event);
  }

  function isTerminal(occ) {
    return TERMINAL_OCCURRENCE_STATES.includes(occ.state);
  }

  function makeOccurrence(spec, date) {
    const at = wallClockToUtc(date, spec.schedule.localTime, zone);
    const local = localParts(at, zone);
    const scheduledForUtc = scheduledIso(at);
    return {
      occurrenceId: occurrenceIdFor(spec.alarmId, scheduledForUtc),
      alarmId: spec.alarmId,
      scheduledForUtc,
      scheduledLocal: { date: local.date, time: local.time, timeZone: zone },
      state: "pending",
      snoozeCount: 0,
      reringAtUtc: null,
      kind: "scheduled",
    };
  }

  /** Next occurrence of each schedule slot strictly after `after`. */
  function nextOccurrences(spec, after) {
    if (!spec.enabled) return [];
    const s = spec.schedule;
    if (s.kind === "once") {
      const occ = makeOccurrence(spec, s.localDate);
      return Date.parse(occ.scheduledForUtc) > after ? [occ] : [];
    }
    const today = localParts(after, zone);
    return s.weekdays.map((weekday) => {
      for (let i = 0; i <= 7; i++) {
        const date = addDays(today.date, i);
        if (((today.weekday - 1 + i) % 7) + 1 !== weekday) continue;
        const occ = makeOccurrence(spec, date);
        if (Date.parse(occ.scheduledForUtc) > after) return occ;
      }
      return makeOccurrence(spec, addDays(today.date, 7 + ((weekday - today.weekday + 7) % 7)));
    });
  }

  function dropPending(alarmId) {
    for (const [id, occ] of occurrences) {
      if (occ.alarmId === alarmId && occ.state === "pending") occurrences.delete(id);
    }
  }

  function planNext(alarmId, after) {
    const spec = specs.get(alarmId);
    if (!spec) return;
    for (const occ of nextOccurrences(spec, after)) {
      if (!occurrences.has(occ.occurrenceId)) occurrences.set(occ.occurrenceId, occ);
    }
  }

  function ringingState() {
    if (!ringing) return null;
    const occ = occurrences.get(ringing.occurrenceId);
    const alarmId = occ && specs.has(occ.alarmId) ? occ.alarmId : null;
    const entry = occ?.testEntry ?? (occ ? cache.get(occ.alarmId) ?? null : null);
    return {
      occurrenceId: ringing.occurrenceId,
      alarmId,
      startedAtUtc: iso(ringing.startedAt),
      snoozeCount: occ?.snoozeCount ?? 0,
      source: RING_SOURCE[caps.engine],
      cached: entry,
      kind: occ?.kind ?? "scheduled",
    };
  }

  function startRinging(occ, at) {
    occ.state = "ringing";
    occ.reringAtUtc = null;
    ringing = { occurrenceId: occ.occurrenceId, startedAt: at };
    emit({ type: "ringing", ringing: ringingState() });
  }

  function finish(occ, state, at, reason) {
    if (isTerminal(occ)) return false;
    occ.state = state;
    occ.reringAtUtc = null;
    if (state === "stopped") emit({ type: "stopped", occurrenceId: occ.occurrenceId, reason, atUtc: iso(at) });
    if (state === "missed") emit({ type: "missed", occurrenceId: occ.occurrenceId, scheduledForUtc: occ.scheduledForUtc });
    if (occ.kind === "scheduled") planNext(occ.alarmId, Math.max(at, Date.parse(occ.scheduledForUtc)));
    return true;
  }

  function silence(reason, at = clock) {
    if (!ringing) return { wasRinging: false, occurrenceId: null };
    const occ = occurrences.get(ringing.occurrenceId);
    const occurrenceId = ringing.occurrenceId;
    ringing = null;
    if (occ) finish(occ, "stopped", at, reason);
    else emit({ type: "stopped", occurrenceId, reason, atUtc: iso(at) });
    return { wasRinging: true, occurrenceId };
  }

  function dueAt(occ) {
    if (occ.state === "pending") return Date.parse(occ.scheduledForUtc);
    if (occ.state === "snoozed") return Date.parse(occ.reringAtUtc);
    return Infinity;
  }

  /**
   * Process everything due up to `target`, in time order. One ring at a time:
   * an occurrence that comes due while another rings waits, and rings once the
   * first one is silenced if it is still within MISSED_RING_GRACE_MINUTES;
   * otherwise it is missed.
   */
  function runUntil(target) {
    let cursor = clock;
    for (;;) {
      if (ringing) {
        const timeoutAt = ringing.startedAt + (caps.maxRingSeconds ?? MAX_RING_SECONDS) * 1000;
        if (timeoutAt > target) break;
        silence("timeout", timeoutAt);
        cursor = Math.max(cursor, timeoutAt);
        continue;
      }
      let next = null;
      for (const occ of occurrences.values()) {
        if (dueAt(occ) !== Infinity && (!next || dueAt(occ) < dueAt(next))) next = occ;
      }
      if (!next) break;
      const due = dueAt(next);
      const at = Math.max(due, cursor);
      if (at > target) break;
      cursor = at;
      if (at - due > MISSED_RING_GRACE_MINUTES * MINUTE) finish(next, "missed", at);
      else startRinging(next, at);
    }
    clock = Math.max(clock, target);
  }

  function reconcileAll(trigger) {
    let missed = 0;
    for (const occ of [...occurrences.values()]) {
      const due = dueAt(occ);
      if (due !== Infinity && clock - due > MISSED_RING_GRACE_MINUTES * MINUTE) {
        finish(occ, "missed", clock);
        missed++;
      }
    }
    for (const alarmId of specs.keys()) {
      if (trigger === "timezone-changed" || trigger === "time-set") {
        // Not-yet-due occurrences are recomputed for the new clock or zone.
        // They never rang, so their old ids are simply dropped.
        for (const [id, occ] of occurrences) {
          if (occ.alarmId === alarmId && occ.state === "pending" && dueAt(occ) > clock) occurrences.delete(id);
        }
      }
      planNext(alarmId, clock);
    }
    const rescheduled = [...occurrences.values()].filter((o) => o.state === "pending").length;
    const ringsBefore = events.filter((e) => e.type === "ringing").length;
    runUntil(clock);
    const rungLate = events.filter((e) => e.type === "ringing").length - ringsBefore;
    const summary = { trigger, rescheduled, missed, rungLate };
    emit({ type: "reconciled", summary });
    return summary;
  }

  /** @type {import("./alarm.ts").NativeAlarmModule} */
  const module = {
    async getCapabilities() {
      return { ...caps };
    },
    async getPermissionStatus() {
      const canRing = caps.engine !== "unavailable" && perms.scheduleAlarms === "granted" &&
        (caps.platform === "ios" || perms.notifications === "granted");
      return { engine: caps.engine, ...perms, canRing };
    },
    async requestPermission(kind) {
      const key = {
        "schedule-alarms": "scheduleAlarms",
        notifications: "notifications",
        "full-screen-intent": "fullScreenIntent",
        "ignore-battery-optimizations": "ignoreBatteryOptimizations",
      }[kind];
      return perms[key];
    },
    async schedule(spec) {
      if (caps.engine === "unavailable") return { status: "rejected", reason: "engine-unavailable" };
      if (perms.scheduleAlarms !== "granted") return { status: "rejected", reason: "permission-denied" };
      const s = spec.schedule;
      if (s.kind === "weekly" && s.weekdays.length === 0) return { status: "rejected", reason: "invalid-spec" };
      specs.set(spec.alarmId, spec);
      cache.set(spec.alarmId, { schemaVersion: OFFLINE_CACHE_SCHEMA_VERSION, spec, writtenAtUtc: iso(clock) });
      dropPending(spec.alarmId);
      if (!spec.enabled) return { status: "disabled" };
      if (s.kind === "once" && nextOccurrences(spec, clock).length === 0) {
        return { status: "rejected", reason: "invalid-spec" };
      }
      planNext(spec.alarmId, clock);
      const list = [...occurrences.values()].filter((o) => o.alarmId === spec.alarmId && o.state === "pending");
      return { status: "scheduled", occurrences: list.map((o) => ({ ...o })) };
    },
    async cancel(alarmId) {
      const r = ringingState();
      if (r && occurrences.get(r.occurrenceId)?.alarmId === alarmId) silence("alarm-cancelled");
      for (const [id, occ] of occurrences) {
        if (occ.alarmId !== alarmId) continue;
        if (!isTerminal(occ)) occ.state = "cancelled";
        occurrences.delete(id);
      }
      specs.delete(alarmId);
      cache.delete(alarmId);
    },
    async cancelAll(reason) {
      silence(reason === "signed-out" ? "signed-out" : "alarm-cancelled");
      specs.clear();
      cache.clear();
      occurrences.clear();
    },
    async list() {
      return [...occurrences.values()]
        .filter((o) => !isTerminal(o))
        .sort((a, b) => dueAt(a) - dueAt(b))
        .map(({ testEntry, ...o }) => o);
    },
    async getRinging() {
      return ringingState();
    },
    async snooze() {
      const r = ringingState();
      if (!r) return { snoozed: false, reason: "nothing-ringing" };
      if (!caps.snooze) return { snoozed: false, reason: "unsupported" };
      const occ = occurrences.get(r.occurrenceId);
      const spec = occ && specs.get(occ.alarmId);
      if (!spec || !spec.snooze.allowed) return { snoozed: false, reason: "not-allowed" };
      const max = spec.snooze.maxCount ?? DEFAULT_SNOOZE_MAX_COUNT;
      if (occ.snoozeCount >= max) return { snoozed: false, reason: "limit-reached" };
      ringing = null;
      occ.state = "snoozed";
      occ.snoozeCount += 1;
      occ.reringAtUtc = iso(clock + spec.snooze.minutes * MINUTE);
      emit({ type: "snoozed", occurrenceId: occ.occurrenceId, reringAtUtc: occ.reringAtUtc, snoozeCount: occ.snoozeCount });
      return { snoozed: true, occurrenceId: occ.occurrenceId, reringAtUtc: occ.reringAtUtc, snoozeCount: occ.snoozeCount };
    },
    async stop(request) {
      // Deliberately reads nothing but native ringing state (contract §Stop).
      return silence(request?.reason ?? "slide");
    },
    async reconcile(trigger) {
      return reconcileAll(trigger);
    },
    async ringTest(spec) {
      // A real alarm that is already ringing wins; the test ring is not started.
      if (ringing) return ringingState();
      const occ = {
        occurrenceId: randomUUID(),
        alarmId: spec.alarmId,
        scheduledForUtc: scheduledIso(clock),
        scheduledLocal: { ...localParts(clock, zone), timeZone: zone },
        state: "pending",
        snoozeCount: 0,
        reringAtUtc: null,
        kind: "test",
        testEntry: { schemaVersion: OFFLINE_CACHE_SCHEMA_VERSION, spec, writtenAtUtc: iso(clock) },
      };
      delete occ.scheduledLocal.weekday;
      occurrences.set(occ.occurrenceId, occ);
      startRinging(occ, clock);
      return ringingState();
    },
    addListener(listener) {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    },
  };

  const fake = {
    events,
    now: () => clock,
    timeZone: () => zone,
    /** Let time pass; due alarms ring, snoozes re-ring, rings time out. */
    advanceTo(ms) {
      runUntil(ms);
    },
    advanceBy(ms) {
      runUntil(clock + ms);
    },
    /** Device time zone change (travel). Native receives TIMEZONE_CHANGED. */
    changeTimeZone(next) {
      zone = next;
      return reconcileAll("timezone-changed");
    },
    /** Manual clock change. Native receives TIME_SET. */
    setClock(ms) {
      clock = ms;
      return reconcileAll("time-set");
    },
    /** Power off at `offAt`, boot at `onAt`. Anything ringing dies with the device. */
    reboot(offAt, onAt) {
      runUntil(offAt);
      if (ringing) silence("timeout", offAt);
      clock = onAt;
      return reconcileAll("boot");
    },
    setPermission(key, value) {
      perms[key] = value;
    },
    /** Damage for robustness tests. */
    deleteCacheEntry(alarmId) {
      cache.delete(alarmId);
    },
    forgetDefinition(alarmId) {
      specs.delete(alarmId);
    },
    occurrence(id) {
      const o = occurrences.get(id);
      return o ? { ...o } : null;
    },
  };

  return { module, fake };
}
