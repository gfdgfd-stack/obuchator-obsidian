import { describe, expect, it } from "vitest";
import {
  initialQuestionResponse,
  initialReviewResponse,
  isQuestionResponseComplete,
  isReviewResponseComplete,
} from "./assessment";
import type { MathReviewItem, QuizQuestion } from "./types";

const baseQuestion: QuizQuestion = {
  id: "q-1",
  noteId: "n-1",
  noteTitle: "Заметка",
  noteSource: "Vault",
  question: "Вопрос?",
  options: ["A", "B"],
  correctIndex: 0,
  sourceQuote: "Источник",
  explanation: "Объяснение",
};

describe("assessment responses", () => {
  it("initializes single and multiple choice responses", () => {
    expect(initialQuestionResponse(baseQuestion)).toBeNull();
    expect(initialQuestionResponse({ ...baseQuestion, questionType: "multiple_choice" })).toEqual([]);
  });

  it("initializes ordering from the server interaction spec", () => {
    const question = {
      ...baseQuestion,
      questionType: "ordering" as const,
      interactionSpec: { orderingChoices: ["third", "first", "second"] },
    };
    expect(initialQuestionResponse(question)).toEqual(["third", "first", "second"]);
    expect(isQuestionResponseComplete(question, ["first", "second", "third"])).toBe(true);
  });

  it("requires every matching row to have a value", () => {
    const question = {
      ...baseQuestion,
      questionType: "matching" as const,
      interactionSpec: { matchingLeft: ["A", "B"], matchingChoices: ["1", "2"] },
    };
    expect(isQuestionResponseComplete(question, { A: "1" })).toBe(false);
    expect(isQuestionResponseComplete(question, { A: "1", B: "2" })).toBe(true);
  });

  it("uses a text response for math review", () => {
    const item: MathReviewItem = {
      kind: "math",
      itemId: "math-1",
      id: "math-1",
      noteId: "note-1",
      noteTitle: "Производная",
      noteSource: "Математика",
      prompt: "Найди производную",
      answer: "2x",
      createdAt: 1,
      dueAt: 1,
      reps: 0,
      lapses: 0,
      retrievability: 0,
      ratingPreviews: {
        again: { dueAt: 2, label: "10 мин" },
        hard: { dueAt: 3, label: "15 мин" },
        good: { dueAt: 4, label: "2 дн" },
        easy: { dueAt: 5, label: "8 дн" },
      },
    };
    expect(initialReviewResponse(item)).toBe("");
    expect(isReviewResponseComplete(item, "  ")).toBe(false);
    expect(isReviewResponseComplete(item, "2x")).toBe(true);
  });
});
