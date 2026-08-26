import { requestUrl, type RequestUrlParam } from "obsidian";
import { createBridgeUrl, createEndpointUrl } from "../url";
import type {
  BridgeResponse,
  ChatMessage,
  ConceptMastery,
  DashboardData,
  ErrorRepair,
  Note,
  QuizAnswer,
  QuizAttempt,
  QuizQuestion,
  QuizSet,
  ReviewItem,
  ReviewSummary,
  StudyCampaign,
} from "./types";

const BRIDGE_HEADER = "x-obuchator-plugin";
const BRIDGE_HEADER_VALUE = "obsidian";

interface RequestOptions {
  method?: "GET" | "POST" | "DELETE" | "PATCH";
  body?: unknown;
}

function errorFromResponse(json: unknown, status: number): Error {
  if (json && typeof json === "object" && "error" in json) {
    const error = (json as { error?: unknown }).error;
    if (typeof error === "string" && error.trim()) return new Error(error);
  }
  return new Error(`Obuchator ответил с кодом ${status}.`);
}

export class ObuchatorClient {
  constructor(private readonly serverUrl: () => string) {}

  async checkConnection(): Promise<void> {
    await this.requestAbsolute<BridgeResponse>(createBridgeUrl(this.serverUrl()));
  }

  async connectVault(vaultPath: string, scan: boolean): Promise<BridgeResponse> {
    return this.requestAbsolute<BridgeResponse>(createBridgeUrl(this.serverUrl()), {
      method: "POST",
      body: { action: scan ? "scan" : "connect", vaultPath },
    });
  }

  dashboard(): Promise<DashboardData> {
    return this.request("api/dashboard");
  }

  notes(): Promise<{ notes: Note[] }> {
    return this.request("api/vault/notes");
  }

  scan(): Promise<unknown> {
    return this.request("api/vault/scan", { method: "POST" });
  }

  quizSets(): Promise<{ sets: QuizSet[]; attemptsBySet: Record<string, QuizAttempt[]> }> {
    return this.request("api/quiz/sets");
  }

  generateQuiz(noteIds: string[], mode: "topic" | "control" | "smart"): Promise<{ set: QuizSet }> {
    const body = mode === "topic" ? { noteIds, mode } : { mode };
    return this.request("api/quiz/generate", { method: "POST", body });
  }

  checkQuizAnswer(quizSetId: string, questionId: string, response: unknown): Promise<{
    correct: boolean;
    correctIndex: number;
    correction?: unknown;
  }> {
    return this.request("api/quiz/check", {
      method: "POST",
      body: { quizSetId, questionId, response },
    });
  }

  saveQuizAttempt(quizSetId: string, answers: QuizAnswer[], startedAt: number): Promise<{ attempt: QuizAttempt }> {
    return this.request("api/quiz/attempt", {
      method: "POST",
      body: { quizSetId, answers, startedAt },
    });
  }

  mistakes(): Promise<{ questions: QuizQuestion[] }> {
    return this.request("api/quiz/mistakes");
  }

  review(): Promise<{ items: ReviewItem[]; summary: ReviewSummary }> {
    return this.request("api/review?limit=50");
  }

  checkReviewAnswer(item: ReviewItem, response: unknown): Promise<{
    correct: boolean;
    correctIndex?: number;
    correction?: unknown;
    verdict?: "correct" | "partial" | "incorrect";
    feedback?: string;
  }> {
    return this.request("api/review", {
      method: "POST",
      body: { questionId: item.id, kind: item.kind, response },
    });
  }

  rateReview(
    item: ReviewItem,
    response: unknown,
    rating: "again" | "hard" | "good" | "easy",
    confidence: number,
    correct: boolean,
    errorRepair?: ErrorRepair,
  ): Promise<{ summary: ReviewSummary }> {
    return this.request("api/review", {
      method: "POST",
      body: {
        questionId: item.id,
        kind: item.kind,
        response,
        rating,
        confidence,
        hintsUsed: 0,
        correct,
        ...(errorRepair ? { errorRepair } : {}),
      },
    });
  }

  chatMessages(): Promise<{ messages: ChatMessage[] }> {
    return this.request("api/chat?mode=assistant");
  }

  sendChat(question: string): Promise<{ answer: string; messageId: string }> {
    return this.request("api/chat", {
      method: "POST",
      body: { question, mode: "assistant" },
    });
  }

  clearChat(): Promise<{ ok: boolean }> {
    return this.request("api/chat?mode=assistant", { method: "DELETE" });
  }

  mastery(): Promise<{
    concepts: ConceptMastery[];
    summary: Record<string, number>;
    recommendation?: ConceptMastery | null;
  }> {
    return this.request("api/mastery");
  }

  campaigns(): Promise<{ campaigns: StudyCampaign[] }> {
    return this.request("api/campaigns");
  }

  createCampaign(title: string, targetDate: string): Promise<{ campaign: StudyCampaign }> {
    return this.request("api/campaigns", {
      method: "POST",
      body: { action: "create", title, targetDate },
    });
  }

  toggleCampaign(id: string, enabled: boolean): Promise<{ campaign: StudyCampaign }> {
    return this.request("api/campaigns", {
      method: "POST",
      body: { action: "toggle", id, enabled },
    });
  }

  planCampaign(id: string): Promise<{ items: unknown[] }> {
    return this.request("api/campaigns", {
      method: "POST",
      body: { action: "plan", id },
    });
  }

  private request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    return this.requestAbsolute<T>(createEndpointUrl(this.serverUrl(), path), options);
  }

  private async requestAbsolute<T>(url: string, options: RequestOptions = {}): Promise<T> {
    const params: RequestUrlParam = {
      url,
      method: options.method ?? "GET",
      headers: { [BRIDGE_HEADER]: BRIDGE_HEADER_VALUE },
      throw: false,
    };
    if (options.body !== undefined) {
      params.contentType = "application/json";
      params.body = JSON.stringify(options.body);
    }
    const response = await requestUrl(params);
    if (response.status < 200 || response.status >= 300) {
      throw errorFromResponse(response.json, response.status);
    }
    return response.json as T;
  }
}
