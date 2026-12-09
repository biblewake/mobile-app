/**
 * The dove's name check, on the companion contract's rules (`COMPANION_NAME`):
 * the same rules the server's CHECK applies, so a name the form accepts is
 * never rejected later. Pure, tested in companionName.test.mjs. BW-G2-07.
 */
import { COMPANION_NAME, type CompanionNameCheck } from "../contracts/companion.ts";

/** User-perceived characters. Where Intl.Segmenter is missing, code points (stricter, never looser). */
export function graphemeCount(text: string): number {
  const Segmenter = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: "grapheme" }) => { segment(s: string): Iterable<unknown> } }).Segmenter;
  if (Segmenter) {
    let n = 0;
    for (const _ of new Segmenter(undefined, { granularity: "grapheme" }).segment(text)) n += 1;
    return n;
  }
  return Array.from(text).length;
}

/** Normalizes and checks a name typed by the user. Whitespace runs become one space; ends are trimmed. */
export function checkCompanionName(raw: string): CompanionNameCheck {
  const name = raw.replace(COMPANION_NAME.whitespaceRun, " ").trim();
  if (graphemeCount(name) < COMPANION_NAME.minGraphemes) return { ok: false, error: "empty" };
  const codePoints = Array.from(name);
  if (graphemeCount(name) > COMPANION_NAME.maxGraphemes || codePoints.length > COMPANION_NAME.maxCodePoints) {
    return { ok: false, error: "too_long" };
  }
  if (!codePoints.every((c) => COMPANION_NAME.allowedCodePoint.test(c))) return { ok: false, error: "invalid_character" };
  if (!COMPANION_NAME.requiredCodePoint.test(name)) return { ok: false, error: "invalid_character" };
  return { ok: true, name };
}
