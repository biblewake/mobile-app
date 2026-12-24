import type React from "react";

import type { ContentBundle } from "@/lib/contracts/content-schema";
import type { Exercise, PassageMaterial } from "@/lib/learn/exercises";
import type { ExerciseOutcome } from "@/lib/learn/session";
import type { WordResult } from "@/lib/learn/recital";

/** What every exercise screen gets from the lesson flow. */
export interface StepProps<E extends Exercise = Exercise> {
  exercise: E;
  material: PassageMaterial;
  bundle: ContentBundle;
  /** The lesson chrome (close ✕ and progress), drawn at the top of the screen. */
  header: React.ReactNode;
  /** The reference in the user's language ("John 3:16"). */
  reference: string;
  /** Hints used on this exercise so far. */
  hints: number;
  onHint: () => void;
  /** Finishes the exercise; the flow moves to the next one. */
  onDone: (outcome: ExerciseOutcome, words?: readonly WordResult[]) => void;
}
