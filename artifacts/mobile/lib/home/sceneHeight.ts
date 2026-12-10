/**
 * Home's scene slot (agreed with A4, BW-G2-06 notes 7b): 40% of the window,
 * clamped to 240–380 pt, so the scene stays the top of Home without pushing
 * the Next Step card off small screens. Pure; tested in sceneHeight.test.mjs.
 */
export const HOME_SCENE_SHARE = 0.4;
export const HOME_SCENE_MIN = 240;
export const HOME_SCENE_MAX = 380;

export function homeSceneHeight(windowHeight: number): number {
  return Math.round(Math.min(HOME_SCENE_MAX, Math.max(HOME_SCENE_MIN, windowHeight * HOME_SCENE_SHARE)));
}
