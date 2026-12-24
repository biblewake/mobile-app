/** The content contract's normalization steps, in order (docs/contracts/content-schema.md). */
export function normalizeText(text) {
  return text
    .replace(/[‘’ʼ]/g, "'")
    .toLowerCase()
    .replace(/["“”]|(^|\s)'|'(?=\s|$)/g, "$1")
    .replace(/[.,;:!?()—–]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
