import { Platform } from "react-native";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { parsePhotoVerification, type PhotoVerification } from "@/lib/devotionalVerification";

export async function verifyDevotionalPhoto(uri: string, signal?: AbortSignal): Promise<PhotoVerification> {
  if (!isSupabaseConfigured) return { status: "unavailable", message: "Photo verification is not configured yet." };
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { status: "unavailable", message: "A signed-in or guest session is needed. Please sign in again." };
  const photo = new FormData();
  if (Platform.OS === "web") {
    const blob = await (await fetch(uri, { signal })).blob();
    photo.append("photo", blob, blob.type === "image/png" ? "bible.png" : "bible.jpg");
  } else {
    photo.append("photo", { uri, name: "bible.jpg", type: "image/jpeg" } as unknown as Blob);
  }
  // This follows the project's existing Supabase Edge Function transport, not
  // the separate development Express API.
  const response = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/verify-devotional-photo`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "",
    },
    body: photo,
    signal,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok && data?.status === "unauthorized") {
    return { status: "unavailable", message: "Your session expired. Please sign in again before verifying a photo." };
  }
  if (!response.ok && ["invalid", "unavailable"].includes(data?.status) && typeof data?.message === "string") {
    return { status: "unavailable", message: data.message };
  }
  return parsePhotoVerification(data, response.ok);
}
