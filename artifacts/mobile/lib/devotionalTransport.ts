import { parsePhotoVerification, type PhotoVerification, type VerificationDiagnostic, type VerificationStage } from "./devotionalVerification";

interface Dependencies {
  config: { url: string; anonKey: string } | null;
  getSession: () => Promise<{
    data: { session: { access_token: string; expires_at?: number } | null };
    error: unknown;
  }>;
  preparePhoto: (uri: string, signal: AbortSignal) => Promise<FormData>;
  fetcher: typeof fetch;
  report: (diagnostic: VerificationDiagnostic) => void;
  preflightMs?: number;
  requestMs?: number;
}

class Interrupted extends Error {
  constructor(readonly reason: "timeout" | "cancelled") { super(reason); }
}

// Race even APIs that ignore AbortSignal (notably getSession and native file
// metadata). Always observe late rejections and remove listeners/timers.
export function bounded<T>(work: () => Promise<T>, signal: AbortSignal, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (result: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      result();
    };
    const abort = () => finish(() => reject(new Interrupted("cancelled")));
    const timer = setTimeout(() => finish(() => reject(new Interrupted("timeout"))), ms);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) { abort(); return; }
    Promise.resolve().then(work).then(
      value => finish(() => resolve(value)),
      error => finish(() => reject(error)),
    );
  });
}

const gatewayCodes = new Set(["INVALID_JWT", "MISSING_AUTHORIZATION", "NOT_FOUND", "BOOT_ERROR", "WORKER_ERROR", "WORKER_LIMIT", "FUNCTION_NOT_FOUND", "401", "403", "404", "429", "500", "502", "503", "504"]);
const safeId = (value: string | null) => value && /^[a-zA-Z0-9_-]{1,100}$/.test(value) ? value : undefined;

export function createDevotionalTransport(deps: Dependencies) {
  return async (uri: string, signal?: AbortSignal): Promise<PhotoVerification> => {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.addEventListener("abort", cancel, { once: true });
    if (signal?.aborted) controller.abort();
    let stage: VerificationStage = "configuration";
    let metadata: Partial<VerificationDiagnostic> = {};
    const unavailable = (message: string, reason: VerificationDiagnostic["reason"] = "failed"): PhotoVerification => {
      const diagnostic: VerificationDiagnostic = { ...metadata, stage, reason };
      deps.report(diagnostic);
      return { status: "unavailable", message, diagnostic };
    };
    try {
      if (!deps.config) return unavailable("Photo verification isn't configured correctly in this build. Contact support or install an updated build.");
      metadata.target = new URL(deps.config.url).host;
      stage = "session";
      const { data: { session }, error } = await bounded(deps.getSession, controller.signal, deps.preflightMs ?? 10_000);
      if (error) return unavailable("Couldn't check your session. Retry verification; if it continues, sign in again.");
      if (!session?.access_token || (session.expires_at !== undefined && session.expires_at * 1000 <= Date.now())) {
        return unavailable("Your signed-in or guest session is missing or expired. Reconnect and sign in again before verifying a photo.");
      }
      stage = "file";
      const body = await bounded(() => deps.preparePhoto(uri, controller.signal), controller.signal, deps.preflightMs ?? 10_000);
      stage = "upload";
      // One budget includes upload AND reading the response body.
      const result = await bounded(async () => {
        const response = await deps.fetcher(`${deps.config!.url}/functions/v1/verify-devotional-photo`, {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}`, apikey: deps.config!.anonKey },
          body,
          signal: controller.signal,
        });
        stage = "response";
        metadata = {
          ...metadata, httpStatus: response.status,
          requestId: safeId(response.headers.get("sb-request-id") ?? response.headers.get("x-request-id")),
          executionId: safeId(response.headers.get("x-deno-execution-id")),
        };
        const data = await response.json().catch(() => null);
        // A timed-out/aborted body must not emit a late report or acceptance.
        if (controller.signal.aborted) throw new Interrupted("cancelled");
        const rawCode = typeof data?.code === "string" || typeof data?.code === "number" ? String(data.code) : "";
        const code = gatewayCodes.has(rawCode) ? rawCode : undefined;
        if (code) metadata.gatewayCode = code;
        if (!response.ok) {
          stage = code || !data?.status ? "gateway" : "server";
          if (data?.status === "unauthorized") {
            stage = "session";
            return unavailable("Your session was rejected. Reconnect and sign in again before verifying a photo.");
          }
          if (response.status === 401 || response.status === 403) {
            return unavailable("The verification gateway rejected your session. Retry; if it continues, contact support with the diagnostic details.");
          }
          if (data?.status === "invalid") {
            return unavailable("The service couldn't read this photo. Retake it in good lighting.");
          }
          if (response.status === 429) return unavailable("Too many attempts. Wait a minute and retry verification.");
          return unavailable(`The verification service is unavailable (HTTP ${response.status}). Retry verification; if it continues, contact support.`);
        }
        const parsed = parsePhotoVerification(data, true);
        if (parsed.status === "unavailable") return unavailable(parsed.message);
        deps.report({ ...metadata, stage: "server" });
        return parsed;
      }, controller.signal, deps.requestMs ?? 45_000);
      return result;
    } catch (error) {
      if (error instanceof Interrupted) {
        return unavailable(error.reason === "timeout"
          ? `Photo verification timed out during ${stage === "session" ? "the session check" : stage === "file" ? "photo preparation" : "upload or response"}. Retry verification.`
          : "Photo verification was cancelled. Retry verification.", error.reason);
      }
      const message = stage === "session"
        ? "Couldn't check your session. Retry verification; if it continues, sign in again."
        : stage === "file" ? "Couldn't read the saved photo. Retake it and try again."
        : "Couldn't upload the photo or receive a response. Check your connection and retry verification.";
      return unavailable(message);
    } finally {
      controller.abort();
      signal?.removeEventListener("abort", cancel);
    }
  };
}
