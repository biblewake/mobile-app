export type PhotoVerification =
  | { status: "accepted"; message: string }
  | { status: "rejected"; message: string }
  | { status: "unavailable"; message: string };

export function parsePhotoVerification(value: unknown, ok = true): PhotoVerification {
  if (value && typeof value === "object") {
    const data = value as Record<string, unknown>;
    if (ok && (data.status === "accepted" || data.status === "rejected") && typeof data.message === "string") {
      return { status: data.status, message: data.message };
    }
  }
  return { status: "unavailable", message: "Couldn't verify the photo. Check your connection and try again." };
}
