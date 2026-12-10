// Minimal USFM reader for the eBible.org `engwebp` source files (D-008).
//
// It extracts the text of each verse exactly as the source has it: word-level markup
// (\w … |strong="…"\w*), character styles (\wj … \wj*) and paragraph / poetry markers are
// removed, footnotes (\f … \f*) and cross references (\x … \x*) are dropped, headings and
// book metadata are skipped. Nothing else is touched: quotes, apostrophes, dashes and
// capitalisation ("the LORD") stay as in the source. Runs of ASCII whitespace become one
// space, because line breaks in USFM are layout, not text.
//
// Any marker the reader doesn't know makes it throw, so a new source release can't change
// the seeded text silently.

/** Character styles whose text is kept (the markers themselves are removed). */
const KEPT_CHARACTER_STYLES = ["wj", "qs", "bk", "add", "nd", "tl", "sc", "em", "it", "bd", "bdit", "no", "k"];

/** Line markers that start or continue a paragraph; their text is verse text. */
const PARAGRAPH_MARKERS = /^(p|m|mi|nb|b|pc|pi\d?|li\d?|q\d?|qc|qr|qm\d?|pmo|pm|pmc|pmr)$/;

/** Line markers whose whole line is not verse text (metadata, titles, headings). */
const SKIPPED_LINE_MARKERS = /^(id|ide|h|toc\d|toca\d|mt\d?|mte\d?|ms\d?|mr|s\d?|sr|r|d|sp|cl|cp|rem|sts|usfm|ip|ipr|ili\d?|is\d?|imt\d?|io\d?|iot)$/;

/**
 * Parses one USFM book file.
 * @param {string} source the file's text
 * @returns {{ book: string, verses: Map<string, string> }} verses keyed "C:V"
 */
export function parseUsfmBook(source) {
  let text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");

  // Notes are not verse text. They never nest in this source.
  text = text.replace(/\\f\s[\s\S]*?\\f\*/g, "").replace(/\\x\s[\s\S]*?\\x\*/g, "");
  if (/\\(f|x|fe)[\s*]/.test(text)) throw new Error("unclosed note in USFM source");

  // Word-level markup: \w word|attributes\w* and the nested \+w form keep only the word.
  text = text.replace(/\\(\+?)w\s([^\\|]*?)(?:\|[^\\]*?)?\\\1w\*/g, "$2");

  // Kept character styles: drop the opening marker (with its one delimiting space) and the closer.
  const styles = KEPT_CHARACTER_STYLES.join("|");
  text = text.replace(new RegExp(`\\\\\\+?(?:${styles})\\*`, "g"), "");
  text = text.replace(new RegExp(`\\\\\\+?(?:${styles}) `, "g"), "");

  let book = null;
  let chapter = 0;
  let verseKey = null;
  const parts = new Map();

  const appendText = (content) => {
    // Inline verse markers can appear anywhere in a paragraph's text.
    const pieces = content.split(/\\v\s+(\d+)\s?/);
    for (let i = 0; i < pieces.length; i += 1) {
      if (i % 2 === 1) {
        if (chapter === 0) throw new Error(`verse ${pieces[i]} before any chapter`);
        verseKey = `${chapter}:${Number(pieces[i])}`;
        if (parts.has(verseKey)) throw new Error(`duplicate verse ${book} ${verseKey}`);
        parts.set(verseKey, []);
        continue;
      }
      const piece = pieces[i];
      if (piece.trim() === "") continue;
      const stray = piece.match(/\\[^\s]+/);
      if (stray) throw new Error(`unknown USFM marker ${stray[0]} in ${book} ${verseKey ?? chapter}`);
      if (verseKey === null) throw new Error(`text outside a verse in ${book} ${chapter}: ${piece.trim().slice(0, 40)}`);
      parts.get(verseKey).push(piece);
    }
  };

  for (const line of text.split("\n")) {
    const match = line.match(/^\\(\S+)(?:\s(.*))?$/);
    if (!match) {
      if (line.trim() !== "") appendText(line);
      continue;
    }
    const [, marker, rest = ""] = match;
    if (marker === "id") {
      book = rest.trim().split(/\s+/)[0];
      continue;
    }
    if (marker === "c") {
      chapter = Number(rest.trim());
      if (!Number.isInteger(chapter) || chapter < 1) throw new Error(`bad chapter marker: ${line}`);
      verseKey = null;
      continue;
    }
    if (marker === "v") {
      appendText(line);
      continue;
    }
    if (SKIPPED_LINE_MARKERS.test(marker)) {
      // Headings sit between verses; a heading inside a verse would end the verse's text.
      continue;
    }
    if (PARAGRAPH_MARKERS.test(marker)) {
      appendText(rest);
      continue;
    }
    throw new Error(`unknown USFM line marker \\${marker} in ${book} ${chapter}`);
  }

  if (!book) throw new Error("USFM source has no \\id line");
  const verses = new Map();
  for (const [key, pieces] of parts) {
    const verseText = pieces.join(" ").replace(/[ \t\n]+/g, " ").trim();
    // A verse the edition leaves to a footnote (Luke 17:36, Acts 15:34) has no text and no row.
    if (verseText !== "") verses.set(key, verseText);
  }
  return { book, verses };
}

/**
 * Expands a passage reference into its verse keys, using the parsed book for chapter ends.
 * @param {{ book: string, chapter: number, verse: number, endChapter?: number, endVerse?: number }} ref
 * @param {Map<string, string>} bookVerses verses of ref.book keyed "C:V"
 * @returns {{ chapter: number, verse: number }[]}
 */
export function expandRef(ref, bookVerses) {
  const endChapter = ref.endChapter ?? ref.chapter;
  const endVerse = ref.endVerse ?? ref.verse;
  const out = [];
  for (let c = ref.chapter; c <= endChapter; c += 1) {
    for (let v = c === ref.chapter ? ref.verse : 1; ; v += 1) {
      if (c === endChapter && v > endVerse) break;
      if (!bookVerses.has(`${c}:${v}`)) {
        if (c < endChapter) break; // end of an inner chapter
        throw new Error(`${ref.book} ${c}:${v} is not in the source`);
      }
      out.push({ chapter: c, verse: v });
    }
  }
  return out;
}
