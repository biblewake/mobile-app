// Alarm occurrence ids in JS (BW-G2-02).
//
// A scheduled occurrence id is
//   uuidv5(ALARM_OCCURRENCE_NAMESPACE, lower(alarmId) + "|" + scheduledForUtc)
// (docs/contracts/ids.md, docs/contracts/native-alarm.md §2). Android (Kotlin)
// and iOS derive the same ids on their own; all three run
// ALARM_OCCURRENCE_TEST_VECTORS from ids.ts as a unit test.
//
// SHA-1 is implemented here in plain TypeScript so ids stay synchronous and
// need no native module: the id is computed when an occurrence is planned or
// delivered, never on the stop path (contract §2).
import {
  ALARM_OCCURRENCE_NAMESPACE,
  alarmOccurrenceName,
} from "../../lib/contracts/ids.ts";
import type { AlarmOccurrenceId, ScheduledForUtc } from "../../lib/contracts/ids.ts";

function utf8(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const low = text.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
        i++;
      }
    }
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  }
  return out;
}

function rotl(x: number, n: number): number {
  return (x << n) | (x >>> (32 - n));
}

/** SHA-1 digest (20 bytes) of a byte array. FIPS 180-4. */
export function sha1(bytes: readonly number[]): Uint8Array {
  const bitLength = bytes.length * 8;
  const padded = [...bytes, 0x80];
  while (padded.length % 64 !== 56) padded.push(0);
  // Message length in bits as a 64-bit big-endian integer.
  const high = Math.floor(bitLength / 0x100000000);
  for (const word of [high, bitLength >>> 0]) {
    padded.push((word >>> 24) & 255, (word >>> 16) & 255, (word >>> 8) & 255, word & 255);
  }
  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const w = new Array<number>(80);
  for (let block = 0; block < padded.length; block += 64) {
    for (let t = 0; t < 16; t++) {
      const i = block + t * 4;
      w[t] = (padded[i] << 24) | (padded[i + 1] << 16) | (padded[i + 2] << 8) | padded[i + 3];
    }
    for (let t = 16; t < 80; t++) w[t] = rotl(w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16], 1);
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    for (let t = 0; t < 80; t++) {
      let f: number;
      let k: number;
      if (t < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (t < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (t < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const temp = (rotl(a, 5) + f + e + k + w[t]) | 0;
      e = d;
      d = c;
      c = rotl(b, 30);
      b = a;
      a = temp;
    }
    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
  }
  const out = new Uint8Array(20);
  [h0, h1, h2, h3, h4].forEach((h, i) => {
    out[i * 4] = (h >>> 24) & 255;
    out[i * 4 + 1] = (h >>> 16) & 255;
    out[i * 4 + 2] = (h >>> 8) & 255;
    out[i * 4 + 3] = h & 255;
  });
  return out;
}

function uuidBytes(uuid: string): number[] {
  const hex = uuid.replace(/-/g, "");
  const out: number[] = [];
  for (let i = 0; i < 32; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
  return out;
}

function formatUuid(bytes: ArrayLike<number>): string {
  let hex = "";
  for (let i = 0; i < 16; i++) hex += bytes[i].toString(16).padStart(2, "0");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** RFC 9562 version 5 UUID (SHA-1, name-based), lowercase. */
export function uuidv5(namespace: string, name: string): string {
  const hash = sha1([...uuidBytes(namespace), ...utf8(name)]);
  hash[6] = (hash[6] & 0x0f) | 0x50; // version 5
  hash[8] = (hash[8] & 0x3f) | 0x80; // RFC 9562 variant
  return formatUuid(hash);
}

/** The deterministic id of a scheduled occurrence. Same on JS, Android, iOS and the server. */
export function occurrenceIdFor(
  alarmId: string,
  scheduledForUtc: ScheduledForUtc | string,
): AlarmOccurrenceId {
  return uuidv5(ALARM_OCCURRENCE_NAMESPACE, alarmOccurrenceName(alarmId, scheduledForUtc)) as AlarmOccurrenceId;
}

/**
 * RFC 9562 version 4 UUID for a test ring, from 16 random bytes supplied by
 * the caller (expo-crypto in the app, node:crypto in tests).
 */
export function uuidv4FromBytes(random: ArrayLike<number>): AlarmOccurrenceId {
  const bytes = Array.from({ length: 16 }, (_, i) => random[i] & 255);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return formatUuid(bytes) as AlarmOccurrenceId;
}
