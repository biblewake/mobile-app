export const DEFAULT_MATH_DIFFICULTY = 2;

export const MATH_DIFFICULTY_LEVELS = [
  { value: 1, label: "Very easy" },
  { value: 2, label: "Easy" },
  { value: 3, label: "Medium" },
  { value: 4, label: "Hard" },
  { value: 5, label: "Very hard" },
  { value: 6, label: "Hell mode" },
] as const;

export type MathDifficulty = (typeof MATH_DIFFICULTY_LEVELS)[number]["value"];
export type MathOperation = "addition" | "multiplication";

export interface MathChallengeProblem {
  first: number;
  second: number;
  operation: MathOperation;
  symbol: "+" | "×";
  answer: number;
}

const ADDITION_MAX: Record<MathDifficulty, number> = {
  1: 5,
  2: 10,
  3: 20,
  4: 50,
  5: 100,
  6: 999,
};

const MULTIPLICATION_RANGE: Record<MathDifficulty, [number, number]> = {
  1: [1, 5],
  2: [2, 9],
  3: [3, 12],
  4: [5, 20],
  5: [10, 30],
  6: [10, 99],
};

export function clampMathDifficulty(value: number): MathDifficulty {
  if (!Number.isFinite(value)) return DEFAULT_MATH_DIFFICULTY;
  return Math.max(1, Math.min(6, Math.round(value))) as MathDifficulty;
}

export function getMathDifficultyLabel(value: number): string {
  return MATH_DIFFICULTY_LEVELS[clampMathDifficulty(value) - 1].label;
}

function randomInt(min: number, max: number, random: () => number): number {
  return min + Math.floor(random() * (max - min + 1));
}

export function generateMathChallengeProblem(
  difficulty: number,
  random: () => number = Math.random,
): MathChallengeProblem {
  const level = clampMathDifficulty(difficulty);
  const operation: MathOperation = random() < 0.5 ? "addition" : "multiplication";

  if (operation === "addition") {
    const max = ADDITION_MAX[level];
    const first = randomInt(0, max, random);
    const second = randomInt(0, max, random);
    return {
      first,
      second,
      operation,
      symbol: "+",
      answer: first + second,
    };
  }

  const [min, max] = MULTIPLICATION_RANGE[level];
  const first = randomInt(min, max, random);
  const second = randomInt(min, max, random);
  return {
    first,
    second,
    operation,
    symbol: "×",
    answer: first * second,
  };
}
