/**
 * Sends the learning feature's client analytics events (events contract). Today only
 * `content_bundle_rejected`; lesson, review and confession events come from settlement on the
 * server, never from here. Never sends content text or user ids.
 */
import { mpTrack } from "@/lib/mixpanel";
import type { ContentDiagnostic } from "@/lib/learn/bundle";
import { contentRejectedEvent, type ContentRejectedEvent } from "@/lib/learn/contentEvents";

/** The one transport line. A7 swaps it for the new event pipeline (BW-G2-09). */
function send(event: ContentRejectedEvent): void {
  mpTrack(event.name, event.properties);
}

/** A bundle the content store refused (the content schema's `content_invalid` diagnostic). */
export function trackContentRejected(diagnostic: ContentDiagnostic): void {
  send(contentRejectedEvent(diagnostic));
}
