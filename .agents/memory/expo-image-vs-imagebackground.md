---
name: expo-image vs RN ImageBackground for remote-URL backgrounds
description: RN's ImageBackground/experimental_backgroundImage don't reliably cover a container with a remote-URL photo on Fabric; use expo-image instead.
---

RN's built-in `ImageBackground` (and the `experimental_backgroundImage` style, which only accepts CSS gradients, not URIs) can render a remote-URL photo tiny and mispositioned inside a container on the New Architecture (Fabric) instead of covering it.

**Fix:** give the container `position: "relative"` + `overflow: "hidden"`, then render `expo-image`'s `<Image>` as the first child with `StyleSheet.absoluteFillObject` and `contentFit="cover"`, with real content as later siblings. Effectively makes the container "carry its own background" without RN's sizing quirks.

**Why:** hit this in Bible Wake's VerseCard — verse background photo (fetched via URL) was rendering small/misplaced. A prior fix attempt didn't resolve it; switching to expo-image did.

**How to apply:** any time a container needs a full-bleed background image from a remote URL in this Expo/New-Architecture app, prefer the expo-image absoluteFill pattern over `ImageBackground`.
