import type { QuestionType, QuizQuestion, ReviewItem } from "./types";

type AssessmentQuestion = Omit<QuizQuestion, "kind">;

export function questionType(question: AssessmentQuestion): QuestionType {
  return question.questionType ?? "single_choice";
}

export function initialQuestionResponse(question: AssessmentQuestion): unknown {
  const type = questionType(question);
  if (type === "multiple_choice") return [];
  if (type === "ordering") return [...(question.interactionSpec?.orderingChoices ?? question.options)];
  if (type === "matching") return {};
  return type === "single_choice" ? null : "";
}

export function isQuestionResponseComplete(question: AssessmentQuestion, response: unknown): boolean {
  const type = questionType(question);
  if (type === "single_choice") return Number.isInteger(response);
  if (type === "multiple_choice") return Array.isArray(response) && response.length > 0;
  if (type === "ordering") {
    const expectedLength = question.interactionSpec?.orderingChoices?.length ?? question.options.length;
    return Array.isArray(response) && expectedLength > 0 && response.length === expectedLength;
  }
  if (type === "matching") {
    if (!response || typeof response !== "object" || Array.isArray(response)) return false;
    const matches = response as Record<string, unknown>;
    const left = question.interactionSpec?.matchingLeft ?? [];
    return left.length > 0 && left.every((key) => typeof matches[key] === "string" && Boolean(matches[key]));
  }
  return typeof response === "string" && Boolean(response.trim());
}

export function initialReviewResponse(item: ReviewItem): unknown {
  if (item.kind === "quiz") return initialQuestionResponse(item);
  if (item.kind === "practice") return item.starterCode;
  return "";
}

export function isReviewResponseComplete(item: ReviewItem, response: unknown): boolean {
  return item.kind === "quiz"
    ? isQuestionResponseComplete(item, response)
    : typeof response === "string" && Boolean(response.trim());
}
