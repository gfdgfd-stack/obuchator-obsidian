import type { App, Component } from "obsidian";

export type ScreenId = "home" | "vault" | "quiz" | "review" | "chat" | "progress";

export interface ObuchatorSettings {
  serverUrl: string;
  syncVaultOnOpen: boolean;
  autoScan: boolean;
}

export interface BridgeResponse {
  ok?: boolean;
  error?: string;
  scan?: {
    scanned: number;
    created: number;
    edited: number;
    removed: number;
  };
}

export interface Note {
  id: string;
  source: string;
  sourceLabel: string;
  path: string;
  folder: string;
  title: string;
  content: string;
  charCount: number;
  imagePaths: string[];
  firstSeenAt: number;
  mtime: number;
}

export interface DashboardData {
  notesCount: number;
  foldersCount: number;
  activity: Array<{
    id: string;
    noteId: string;
    notePath: string;
    folder: string;
    kind: "created" | "edited";
    at: number;
  }>;
  suggestions: Array<{ folder: string; noteCount: number }>;
  mistakeCount: number;
  review: ReviewSummary;
  controlDue: boolean;
  smartControlAvailable?: boolean;
  goal: {
    day: number;
    requiredMinutes: number;
    studiedMinutesToday: number;
  };
  streak?: number;
  last7Days?: Array<{ dateKey: string; minutes: number }>;
}

export interface QuizQuestion {
  id: string;
  noteId: string;
  noteTitle: string;
  noteSource: string;
  notePath?: string;
  question: string;
  options: string[];
  correctIndex: number;
  correctIndices?: number[];
  sourceQuote: string;
  explanation: string;
  kind?: "core" | "transfer" | "extension";
  sourceStart?: number;
  sourceEnd?: number;
  questionType?: QuestionType;
  interactionSpec?: {
    orderingChoices?: string[];
    matchingLeft?: string[];
    matchingChoices?: string[];
  };
}

export type QuestionType =
  | "single_choice"
  | "multiple_choice"
  | "ordering"
  | "matching"
  | "short_text"
  | "numeric"
  | "math_expression"
  | "code_output";

export interface ErrorRepair {
  mismatch: string;
  rule: string;
  nextCue: string;
}

export interface QuizSet {
  id: string;
  title: string;
  kind: "topic" | "control" | "smart" | "diagnostic" | "practice";
  noteIds: string[];
  createdAt: number;
  questions: QuizQuestion[];
}

export interface QuizAnswer {
  questionId: string;
  selectedIndex: number;
  selectedIndices?: number[];
  response?: unknown;
  correct: boolean;
  confidence?: number;
  errorRepair?: ErrorRepair;
}

export interface QuizAttempt {
  id: string;
  quizSetId: string;
  startedAt: number;
  completedAt: number | null;
  answers: QuizAnswer[];
  score: number;
}

export interface ReviewSummary {
  scheduled: number;
  dueNow: number;
  dueToday: number;
  reviewedToday: number;
}

export interface RatingPreview {
  dueAt: number;
  label: string;
}

interface ReviewSchedule {
  itemId: string;
  dueAt: number;
  reps: number;
  lapses: number;
  retrievability: number;
  ratingPreviews: Record<"again" | "hard" | "good" | "easy", RatingPreview>;
}

export interface QuizReviewItem extends Omit<QuizQuestion, "kind">, ReviewSchedule {
  kind: "quiz";
  noteFolder: string;
}

export interface PracticeReviewItem extends ReviewSchedule {
  kind: "practice";
  id: string;
  source: string;
  notebookPath: string;
  relativePath: string;
  folder: string;
  ordinal: number;
  number: number;
  title: string;
  prompt: string;
  starterCode: string;
}

export interface MathReviewItem extends ReviewSchedule {
  kind: "math";
  id: string;
  noteId: string;
  noteTitle: string;
  noteSource: string;
  prompt: string;
  answer: string;
  createdAt: number;
}

export type ReviewItem = QuizReviewItem | PracticeReviewItem | MathReviewItem;

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
}

export interface ConceptMastery {
  id: string;
  noteId: string;
  noteTitle: string;
  noteSource: string;
  folder: string;
  label: string;
  evidenceQuote: string;
  score: number;
  status: "untested" | "learning" | "weak" | "mastered" | "leech" | "stale";
  questionCount: number;
  reviewedQuestionCount: number;
  lapses: number;
  retrievability: number;
  updatedAt: number;
}

export interface StudyCampaign {
  id: string;
  title: string;
  source: string;
  folder: string;
  targetDate: string;
  targetMastery: number;
  enabled: boolean;
  conceptCount: number;
  currentMastery: number;
  dailyMinutes: number;
  daysRemaining: number;
}

export interface ScreenHost {
  app: App;
  component: Component;
  navigate(screen: ScreenId): Promise<void>;
  refresh(): Promise<void>;
  openNote(path: string, quote?: string, start?: number, end?: number): Promise<void>;
  syncVault(showNotice: boolean): Promise<BridgeResponse>;
}
