/**
 * Which passages of a unit the user has finished, for the Learn path.
 *
 * Progress is settled on the server (reward settlement contract); the client
 * module that reads it is BW-G2-10, and lessons arrive with A2's engine
 * (BW-G2-05, G2-08). Until then nothing can be finished, so every unit starts
 * at its first passage. Never a made-up number (design principle 5).
 */
const NOTHING_FINISHED: ReadonlySet<string> = new Set();

/** Slugs of the finished passages in the unit at `unitPath` ("rooted-in-the-word/unit-01"). */
export function useLearnProgress(_unitPath: string): ReadonlySet<string> {
  return NOTHING_FINISHED;
}
