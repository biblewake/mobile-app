/**
 * Where branch labels sit on the Scripture tree (Figma Memorize A04, art `E06-tree`). Positions are
 * fractions of the artwork, so they hold at any size and crop; the labels themselves are real
 * buttons (features/memorize/ScriptureTree.tsx), never hit areas on the picture.
 *
 * The spots are filled in branch order. Branches past the last spot are in the list, which always
 * shows all of them.
 */
export interface Point {
  x: number;
  y: number;
}

/** The artwork's own size: only its proportions matter. */
export const TREE_ART = { width: 1024, height: 1280 } as const;

export const TREE_SPOTS: readonly Point[] = [
  { x: 0.24, y: 0.54 }, // lower left branch
  { x: 0.24, y: 0.31 }, // upper left
  { x: 0.78, y: 0.41 }, // upper right
  { x: 0.78, y: 0.65 }, // lower right
  { x: 0.52, y: 0.15 }, // crown
  { x: 0.5, y: 0.84 }, // roots
];

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Size {
  left: number;
  top: number;
}

/** The artwork scaled to cover `area`, centred: what `contentFit="cover"` draws. */
export function coverRect(area: Size, art: Size = TREE_ART): Rect {
  const scale = Math.max(area.width / art.width, area.height / art.height);
  const width = art.width * scale;
  const height = art.height * scale;
  return { left: (area.width - width) / 2, top: (area.height - height) / 2, width, height };
}

/** Top-left of a label of `size` centred on its spot, kept inside the visible area. */
export function placeLabel(spot: Point, size: Size, area: Size, margin = 8): { left: number; top: number } {
  const art = coverRect(area);
  const clamp = (value: number, max: number) => Math.max(margin, Math.min(value, Math.max(margin, max - margin)));
  return {
    left: clamp(art.left + spot.x * art.width - size.width / 2, area.width - size.width),
    top: clamp(art.top + spot.y * art.height - size.height / 2, area.height - size.height),
  };
}
