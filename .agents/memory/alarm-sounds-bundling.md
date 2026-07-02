---
name: Alarm sounds Xcode bundling
description: Why withAlarmSounds.js uses raw AST injection instead of node-xcode helpers, and what format AlertSound.named() expects.
---

# Alarm sounds Xcode bundling

## The rule
`withAlarmSounds.js` must use **direct AST injection** into `xcodeProject.hash.project.objects` — never use node-xcode helper functions like `addResourceFile()`, `addToPbxGroup()`, or `pbxGroupSection()`.

**Why:** node-xcode (the xcode@3 version Expo ships) has multiple fatal bugs in the Expo project context:
- `addResourceFile()` crashes on paths containing a directory separator (correctForPath slash bug)
- It crashes reading `.path` on null when the legacy "Resources" group doesn't exist (modern Expo projects don't generate one)
- `pbxGroupSection()` is undefined in this version

The old loop-based dedup approach also had an iteration bug that caused `toy_soldier.mp3` to be injected 5+ times while all other 35 files were skipped entirely.

**How to apply:**
- Use `crypto.randomBytes(12).toString("hex").toUpperCase()` for UUIDs
- Copy files **flat** to `ios/` root (no subdirectory) — AlarmKit's `AlertSound.named()` lookup requires files at the bundle root
- Write directly to `PBXFileReference`, `PBXBuildFile`, `PBXResourcesBuildPhase.files`, and `PBXGroup.children` in the raw objects hash

## Sound name format
`soundNameFromSoundId()` in `alarmKitScheduler.ts` returns the filename **with `.mp3` extension** (e.g. `"chirps.mp3"`). This is the correct format — confirmed working.

Sound IDs follow `"<category>_<stem>"` pattern. The function strips only the first underscore prefix, so `"energetic_pop_it_up"` → `"pop_it_up.mp3"`. All stems are unique across categories so flattening is safe.
