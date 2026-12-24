// Sends one request, for its owner only (reward settlement contract, "Whose practice it is").
import type { SettlementRequest, SettlementResponse } from "../../lib/contracts/reward-settlement.ts";
import type { SettlementTransport } from "./queue.ts";

export interface TransportOptions {
  /** The session on this phone right now. */
  session(): Promise<{ userId: string; token: string } | null>;
  /** Calls the function with exactly this token, whoever is signed in by the time it leaves. */
  call(rpc: string, request: SettlementRequest, token: string): Promise<SettlementResponse>;
}

/** No session, or someone else's: answered as not_authenticated, so the request waits. */
export function createSettlementTransport({ session, call }: TransportOptions): SettlementTransport {
  return {
    async send(rpc, request, owner) {
      const open = await session();
      if (!open || open.userId !== owner) {
        return { status: "rejected", activitySessionId: request.activitySessionId, error: "not_authenticated", retryable: true };
      }
      return call(rpc, request, open.token);
    },
  };
}
