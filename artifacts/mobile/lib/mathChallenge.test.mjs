import test from "node:test";
import assert from "node:assert/strict";
import {
  clampMathDifficulty,
  generateMathChallengeProblem,
  getMathDifficultyLabel,
} from "./mathChallenge.ts";

test("difficulty values are clamped and labeled", () => {
  assert.equal(clampMathDifficulty(0), 1);
  assert.equal(clampMathDifficulty(7), 6);
  assert.equal(clampMathDifficulty(Number.NaN), 2);
  assert.equal(getMathDifficultyLabel(2), "Easy");
});

test("generated addition problems use addition and return the correct answer", () => {
  const values = [0.1, 0.2, 0.7];
  const problem = generateMathChallengeProblem(2, () => values.shift() ?? 0);
  assert.equal(problem.operation, "addition");
  assert.equal(problem.symbol, "+");
  assert.equal(problem.answer, problem.first + problem.second);
});

test("generated multiplication problems use multiplication and return the correct answer", () => {
  const values = [0.9, 0, 0.999];
  const problem = generateMathChallengeProblem(3, () => values.shift() ?? 0);
  assert.equal(problem.operation, "multiplication");
  assert.equal(problem.symbol, "×");
  assert.equal(problem.answer, problem.first * problem.second);
  assert.ok(problem.first >= 3 && problem.first <= 12);
  assert.ok(problem.second >= 3 && problem.second <= 12);
});

test("Hard mode supports larger addition and multiplication results", () => {
  const additionValues = [0.1, 0.999, 0.999];
  const addition = generateMathChallengeProblem(6, () => additionValues.shift() ?? 0);
  assert.equal(addition.operation, "addition");
  assert.ok(addition.answer <= 1998);

  const multiplicationValues = [0.9, 0.999, 0.999];
  const multiplication = generateMathChallengeProblem(6, () => multiplicationValues.shift() ?? 0);
  assert.equal(multiplication.operation, "multiplication");
  assert.ok(multiplication.answer <= 9801);
});
