/**
 * When each word of a Declare verse fades in, at a calm read-aloud pace (about 130 words a minute),
 * with a short breath after punctuation. Only a guide: the words are always readable, and nothing
 * about the recital or its scoring waits for it.
 */
export const WORD_MS = 460;
export const WORD_FADE_MS = 420;
const COMMA_PAUSE_MS = 220;
const STOP_PAUSE_MS = 420;

export interface RevealedWord {
  word: string;
  /** Milliseconds after the reading starts. */
  startMs: number;
}

export function wordReveal(text: string): { words: RevealedWord[]; totalMs: number } {
  let at = 0;
  const words = text.trim().split(/\s+/).filter(Boolean).map((word) => {
    const startMs = at;
    // Closing quotes and brackets may follow the punctuation.
    const bare = word.replace(/["'\u201d\u2019)\]]+$/, "");
    at += WORD_MS + (/[.!?]$/.test(bare) ? STOP_PAUSE_MS : /[,;:\u2014]$/.test(bare) ? COMMA_PAUSE_MS : 0);
    return { word, startMs };
  });
  return { words, totalMs: words.length ? words[words.length - 1].startMs + WORD_FADE_MS : 0 };
}
