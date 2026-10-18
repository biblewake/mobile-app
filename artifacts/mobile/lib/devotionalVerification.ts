export type VerificationStage = "configuration" | "session" | "file" | "upload" | "response" | "gateway" | "server";
export interface VerificationDiagnostic {
  stage: VerificationStage;
  reason?: "timeout" | "cancelled" | "failed";
  httpStatus?: number;
  gatewayCode?: string;
  requestId?: string;
  executionId?: string;
  target?: string;
}
export type PhotoVerification =
  | { status: "accepted"; message: string }
  | { status: "rejected"; message: string }
  | { status: "unavailable"; message: string; diagnostic?: VerificationDiagnostic };

export function parsePhotoVerification(value: unknown, ok = true): PhotoVerification {
  if (value && typeof value === "object") {
    const data = value as Record<string, unknown>;
    if (ok && (data.status === "accepted" || data.status === "rejected") && typeof data.message === "string") {
      return { status: data.status, message: data.message };
    }
  }
  return { status: "unavailable", message: "The verification service returned an unexpected response. Retry verification; if it continues, contact support." };
}
