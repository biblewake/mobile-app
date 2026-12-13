import type { Exercise, LessonStage } from "./exercises.ts";

const STAGES: Record<LessonStage, number> = { discover: 1, learn: 2, reconstruct: 3, recall: 4 };

// The brief plan skips chunk reveal. Its arrange step teaches the phrases instead.
export function presentationStage(exercise: Exercise, brief: boolean): LessonStage {
  return brief && exercise.kind === "arrange_phrases" ? "learn" : exercise.stage;
}

export function lessonStageNumber(stage: LessonStage): number {
  return STAGES[stage];
}

export function blankFeedback(grade: { correct: boolean; blanks: readonly { close: boolean }[] }) {
  if (!grade.correct) return "retry";
  return grade.blanks.some(blank => blank.close) ? "close" : "success";
}
