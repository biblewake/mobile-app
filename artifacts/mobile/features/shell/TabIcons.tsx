/**
 * The tab bar icons, from the founder's Figma file (Home V2 `29:89`: Icon /
 * home, book, mic, alarm, user). The paths are copied exactly from Figma's
 * 24 × 24 line icons (stroke 1.9, round caps and joins); only the stroke
 * colour changes with the tab state.
 */
import React from "react";
import Svg, { Path } from "react-native-svg";

export type TabIconName = "home" | "book" | "mic" | "alarm" | "flock";

const PATHS: Record<TabIconName, readonly string[]> = {
  home: [
    "M3 10L12 3L21 10V20C21 20.2652 20.8946 20.5196 20.7071 20.7071C20.5196 20.8946 20.2652 21 20 21H15V14H9V21H4C3.73478 21 3.48043 20.8946 3.29289 20.7071C3.10536 20.5196 3 20.2652 3 20V10Z",
  ],
  book: [
    "M12 7V21M12 21C12.2268 20.1199 12.7464 19.3433 13.4735 18.798C14.2006 18.2527 15.0916 17.9713 16 18H21V5C21 4.46957 20.7893 3.96086 20.4142 3.58579C20.0391 3.21071 19.5304 3 19 3H16C14.9391 3 13.9217 3.42143 13.1716 4.17157C12.4214 4.92172 12 5.93913 12 7C12 5.93913 11.5786 4.92172 10.8284 4.17157C10.0783 3.42143 9.06087 3 8 3H5C4.46957 3 3.96086 3.21071 3.58579 3.58579C3.21071 3.96086 3 4.46957 3 5V18H8C8.90837 17.9713 9.79944 18.2527 10.5265 18.798C11.2536 19.3433 11.7732 20.1199 12 21Z",
  ],
  mic: [
    "M12 2C13.6569 2 15 3.34315 15 5V11C15 12.6569 13.6569 14 12 14C10.3431 14 9 12.6569 9 11V5C9 3.34315 10.3431 2 12 2Z",
    "M5 10V12C5 13.8565 5.7375 15.637 7.05025 16.9497C8.36301 18.2625 10.1435 19 12 19M12 19C13.8565 19 15.637 18.2625 16.9497 16.9497C18.2625 15.637 19 13.8565 19 12V10M12 19V22M12 22H8M12 22H16",
  ],
  alarm: [
    "M20 13C20 17.4183 16.4183 21 12 21C7.58172 21 4 17.4183 4 13C4 8.58172 7.58172 5 12 5C16.4183 5 20 8.58172 20 13Z",
    "M12 9V13L15 15M4 3L2 5M20 3L22 5M6 19L4 22M18 19L20 22",
  ],
  // Two people side by side (Figma "Icon / Flock").
  flock: [
    "M11.5 9A3 3 0 1 1 5.5 9A3 3 0 1 1 11.5 9Z",
    "M2 19V17.5A4 4 0 0 1 6 13.5H11A4 4 0 0 1 15 17.5V19",
    "M14.5 6.2A3 3 0 1 1 14.5 11.8M17.5 13.7A4 4 0 0 1 22 17.5V19",
  ],
};

export function TabIcon({ name, color, size = 24 }: { name: TabIconName; color: string; size?: number }) {
  return (
    // Decorative: the tab button carries the label (react-native-svg passes a11y props to the DOM on web).
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {PATHS[name].map((d) => (
        <Path key={d} d={d} stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  );
}
