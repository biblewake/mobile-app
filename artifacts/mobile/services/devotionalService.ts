import { Platform } from "react-native";
import { fetch as expoFetch } from "expo/fetch";
import { File as ExpoFile } from "expo-file-system";
import * as FileSystem from "expo-file-system/legacy";
import { supabase, supabaseConfig } from "@/lib/supabase";
import { createDevotionalTransport } from "@/lib/devotionalTransport";

export const verifyDevotionalPhoto = createDevotionalTransport({
  config: supabaseConfig,
  getSession: () => supabase.auth.getSession(),
  fetcher: (...args) => Platform.OS === "web" ? fetch(...args) : expoFetch(...args),
  // Only allowlisted stage/status/opaque IDs/target are reported. Never include
  // caught exceptions, headers, tokens, photo content, or local file paths.
  report: diagnostic => console.info("[Devotional verification]", diagnostic),
  preparePhoto: async (uri, signal) => {
    const form = new FormData();
    if (Platform.OS === "web") {
      const response = await fetch(uri, { signal });
      if (!response.ok) throw new Error("local_photo_unavailable");
      const blob = await response.blob();
      if (!blob.size || blob.size > 4 * 1024 * 1024) throw new Error("invalid_photo_size");
      form.append("photo", blob, blob.type === "image/png" ? "bible.png" : "bible.jpg");
    } else {
      if (!uri.startsWith("file://")) throw new Error("invalid_local_photo");
      const info = await FileSystem.getInfoAsync(uri);
      if (!info.exists || info.isDirectory || !info.size || info.size > 4 * 1024 * 1024) {
        throw new Error("local_photo_unavailable");
      }
      // Expo File + expo/fetch are needed for SDK 57 native multipart uploads.
      // Let fetch set the multipart boundary; do not set Content-Type manually.
      form.append("photo", new ExpoFile(uri), "bible.jpg");
    }
    return form;
  },
});
