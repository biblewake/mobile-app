// Voice recordings never stay on the device (rule 7, QA-08).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { deleteRecording, isLocalRecordingUri, isVoiceRecordingName, purgeLeftoverRecordings, RECORDING_FOLDERS } from "./voiceRecordings.ts";

function fakeFs(files, { cacheDirectory = "file:///data/cache/" } = {}) {
  const store = new Set(files);
  const removed = [];
  return {
    store,
    removed,
    fs: {
      cacheDirectory,
      async list(dir) {
        const names = [...store].filter((f) => f.startsWith(dir)).map((f) => f.slice(dir.length)).filter((n) => !n.includes("/"));
        if (names.length === 0 && ![...store].some((f) => f.startsWith(dir))) throw new Error("no such directory");
        return names;
      },
      async remove(uri) {
        if (uri.includes("locked")) throw new Error("busy");
        store.delete(uri);
        removed.push(uri);
      },
    },
  };
}

test("recordings are recognised by extension; only local file URIs are ever deleted", () => {
  for (const name of ["recording-1.m4a", "A.CAF", "x.aac", "y.3gp", "z.webm"]) assert.equal(isVoiceRecordingName(name), true, name);
  for (const name of ["photo.jpg", "dove.riv", "data.json", "m4a"]) assert.equal(isVoiceRecordingName(name), false, name);
  assert.equal(isLocalRecordingUri("file:///cache/ExpoAudio/r.m4a"), true);
  assert.equal(isLocalRecordingUri("https://example.com/r.m4a"), false);
  assert.equal(isLocalRecordingUri("file:///cache/photo.jpg"), false);
  assert.equal(isLocalRecordingUri(null), false);
});

test("deleting one recording never throws, and ignores anything that isn't one", async () => {
  const { fs: f, removed } = fakeFs(["file:///data/cache/ExpoAudio/a.m4a", "file:///data/cache/ExpoAudio/locked.m4a"]);
  assert.equal(await deleteRecording(f, "file:///data/cache/ExpoAudio/a.m4a"), true);
  assert.equal(await deleteRecording(f, "file:///data/cache/ExpoAudio/locked.m4a"), false);
  assert.equal(await deleteRecording(f, "https://x/a.m4a"), false);
  assert.equal(await deleteRecording(f, undefined), false);
  assert.deepEqual(removed, ["file:///data/cache/ExpoAudio/a.m4a"]);
});

test("app start removes leftover recordings from the recorder's folders only", async () => {
  const { fs: f, store } = fakeFs([
    "file:///data/cache/ExpoAudio/r1.m4a",
    "file:///data/cache/ExpoAudio/notes.txt",
    "file:///data/cache/Audio/r2.m4a",
    "file:///data/cache/Audio/r3.3gp",
    "file:///data/cache/other/keep.m4a",
    "file:///data/cache/ImagePicker/photo.jpg",
  ]);
  assert.deepEqual([...RECORDING_FOLDERS], ["ExpoAudio", "Audio"]);
  assert.equal(await purgeLeftoverRecordings(f), 3);
  assert.deepEqual([...store].sort(), [
    "file:///data/cache/ExpoAudio/notes.txt",
    "file:///data/cache/ImagePicker/photo.jpg",
    "file:///data/cache/other/keep.m4a",
  ]);
  assert.equal(await purgeLeftoverRecordings({ ...f, cacheDirectory: null }), 0, "web: nothing to do");
  assert.equal(await purgeLeftoverRecordings(fakeFs([]).fs), 0, "no folders yet");
});

test("the recorder deletes its file once transcribed, on reset, unmount and a new recording; the app purges at start", () => {
  const hook = fs.readFileSync(new URL("../hooks/useVoiceRecorder.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const success = hook.slice(hook.indexOf("const transcript = await Promise.race"), hook.indexOf("return transcript;"));
  assert.match(success, /void deleteVoiceRecording\(uri\);/, "deleted once transcribed");
  assert.equal((hook.match(/discardRecording\(\);/g) ?? []).length, 2, "reset and unmount");
  assert.match(hook, /\/\/ A new recording replaces the last one, which is deleted\.\n\s+void deleteVoiceRecording\(uriRef\.current\);/);
  // A failed transcription keeps the file so it can be retried; nothing deletes it in the catch.
  const failure = hook.slice(hook.indexOf("} catch (error) {\n        if (isCancelled()) return null;\n        const failure"), hook.indexOf("onFailureRef.current?.(failure.kind);"));
  assert.doesNotMatch(failure, /deleteVoiceRecording/);
  const layout = fs.readFileSync(new URL("../app/_layout.tsx", import.meta.url), "utf8");
  assert.match(layout, /void purgeLeftoverVoiceRecordings\(\);/);
});
