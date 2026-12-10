/**
 * The content cache's analytics event (BW-G2-08): `content_bundle_rejected`, the content schema
 * contract's `content_invalid` diagnostic (events contract 1.3.0). Identifiers and a reason code
 * only, never content text (rule 7). Pure builder; the sender is features/learn/analytics.ts.
 */
import type { EventProperties } from "../contracts/events.ts";
import type { ContentDiagnostic } from "./bundle.ts";

export interface ContentRejectedEvent {
  name: "content_bundle_rejected";
  properties: EventProperties<"content_bundle_rejected">;
}

export function contentRejectedEvent(d: ContentDiagnostic): ContentRejectedEvent {
  return {
    name: "content_bundle_rejected",
    properties: {
      unit_path: d.unitPath,
      content_version: d.contentVersion,
      edition: d.edition,
      passage_path: d.passagePath,
      reason: d.reason,
    },
  };
}
