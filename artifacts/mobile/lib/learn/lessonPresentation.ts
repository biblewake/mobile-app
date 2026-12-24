export function blankFeedback(grade: { correct: boolean; blanks: readonly { close: boolean }[] }) {
  if (!grade.correct) return "retry";
  return grade.blanks.some(blank => blank.close) ? "close" : "success";
}
