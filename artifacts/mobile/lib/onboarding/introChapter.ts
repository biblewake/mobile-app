/** Local wording preferences only. They never determine goals or learning steps. */
export type IntroAnswers = { reason?: string; obstacles?: string[]; familiarity?: string };

export const questions = {
  2: { field: "reason", choices: ["wake", "memorize", "confess", "consistent"] },
  3: { field: "obstacles", choices: ["snooze", "phone", "forget", "none"] },
  4: { field: "familiarity", choices: ["new", "few", "regular"] },
} as const;

export function toggleObstacle(selected: readonly string[], choice: string) {
  if (selected.includes(choice)) return selected.filter((item) => item !== choice);
  if (choice === "none") return ["none"];
  return [...selected.filter((item) => item !== "none"), choice];
}

function known<T extends string>(choices: readonly T[], value?: string) {
  return choices.find((key) => key === value);
}

/** Use only known keys from restored drafts, with generic copy after a skip. */
export function replyKey(page: number, answers: IntroAnswers) {
  const reason = known(questions[2].choices, answers.reason);
  const obstacle = known(questions[3].choices, answers.obstacles?.[0]);
  const familiarity = known(questions[4].choices, answers.familiarity);
  switch (page) {
    case 2: return "reasonTalk";
    case 3: return reason ? `reasonReply.${reason}` as const : "obstaclesTalk";
    case 4: return obstacle ? `obstacleReply.${obstacle}` as const : "familiarityTalk";
    case 5: return familiarity ? `editionReply.${familiarity}` as const : "editionTalk";
    case 6: return "arkTalk";
    case 8: return "nameTalk";
    default: return "rhythmTalk";
  }
}

