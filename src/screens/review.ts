import type { ErrorRepair, ReviewItem, ReviewSummary } from "../types";
import { initialReviewResponse, isReviewResponseComplete, questionType } from "../assessment";
import { isRepairComplete } from "../domain";
import {
  createButton,
  createIcon,
  createMetric,
  errorMessage,
  renderError,
  renderLoading,
  renderMarkdown,
  renderScreenHeader,
  withPendingButton,
} from "../ui";
import type { NativeScreen, ScreenEnvironment } from "./screen";

type Rating = "again" | "hard" | "good" | "easy";

interface ReviewFeedback {
  correct: boolean;
  correctIndex?: number;
  correction?: unknown;
  verdict?: "correct" | "partial" | "incorrect";
  feedback?: string;
}

export class ReviewScreen implements NativeScreen {
  private container: HTMLElement | null = null;
  private items: ReviewItem[] = [];
  private summary: ReviewSummary = { scheduled: 0, dueNow: 0, dueToday: 0, reviewedToday: 0 };
  private index = 0;
  private response: unknown = "";
  private confidence = 0.65;
  private feedback: ReviewFeedback | null = null;
  private error = "";
  private repair: ErrorRepair = { mismatch: "", rule: "", nextCue: "" };

  constructor(private readonly environment: ScreenEnvironment) {}

  async render(container: HTMLElement): Promise<void> {
    this.container = container;
    if (this.items.length > 0 && this.index < this.items.length) {
      await this.renderCurrent(container);
      return;
    }
    await this.load(container);
  }

  private async load(container: HTMLElement): Promise<void> {
    renderLoading(container, "Собираю очередь повторений…");
    try {
      const data = await this.environment.client.review();
      this.items = data.items;
      this.summary = data.summary;
      this.index = 0;
      this.resetAnswer(this.items[0]);
      if (this.items.length > 0) await this.renderCurrent(container);
      else this.renderComplete(container);
    } catch (error) {
      renderError(container, error, () => this.load(container));
    }
  }

  private async renderCurrent(container: HTMLElement): Promise<void> {
    const item = this.items[this.index];
    if (!item) {
      this.renderComplete(container);
      return;
    }
    container.empty();
    renderScreenHeader(
      container,
      "Повторение",
      `${this.index + 1} из ${this.items.length} · ${this.summary.dueNow} осталось в очереди`,
      (actions) => {
        createButton(actions, "Обновить очередь", () => {
          this.items = [];
          return this.load(container);
        }, { icon: "refresh-cw", tone: "quiet" });
      },
    );

    const progress = container.createEl("progress", {
      cls: "obuchator-native-quiz-progress",
      attr: { value: String(this.index), max: String(this.items.length) },
    });
    progress.setAttribute("aria-label", `Пройдено ${this.index} из ${this.items.length}`);

    const card = container.createEl("section", { cls: "obuchator-native-question" });
    card.createDiv({ cls: "obuchator-native-context", text: this.itemLabel(item) });
    await renderMarkdown(
      this.environment.app,
      this.environment.component,
      card,
      item.kind === "quiz" ? item.question : item.prompt,
      item.kind === "quiz" ? item.notePath : undefined,
    );

    let submitButton: HTMLButtonElement | null = null;
    this.renderAnswerControl(card.createDiv({ cls: "obuchator-native-answer-area" }), item, () => {
      if (submitButton) submitButton.disabled = !isReviewResponseComplete(item, this.response);
    });

    if (!this.feedback) {
      const controls = card.createDiv({ cls: "obuchator-native-question-controls" });
      const confidenceLabel = controls.createEl("label", { cls: "obuchator-native-field-inline" });
      confidenceLabel.createSpan({ text: "Уверенность" });
      const confidence = confidenceLabel.createEl("select", { attr: { "aria-label": "Уверенность в ответе" } });
      for (const level of [
        { value: 0.4, label: "Угадываю" },
        { value: 0.65, label: "Не уверен" },
        { value: 0.9, label: "Уверен" },
      ]) {
        const option = confidence.createEl("option", { text: level.label, attr: { value: String(level.value) } });
        option.selected = level.value === this.confidence;
      }
      confidence.addEventListener("change", () => {
        this.confidence = Number(confidence.value);
      });
      submitButton = createButton(controls, item.kind === "practice" ? "Сверить решение" : "Проверить", async () => {
        if (submitButton) await this.checkAnswer(submitButton, item);
      }, { icon: "check", tone: "primary" });
      submitButton.disabled = !isReviewResponseComplete(item, this.response);
    } else {
      await this.renderFeedback(card, item);
    }
    if (this.error) {
      const alert = card.createDiv({ cls: "obuchator-native-alert obuchator-native-alert--danger" });
      createIcon(alert, "circle-alert");
      alert.createSpan({ text: this.error });
    }
  }

  private renderAnswerControl(container: HTMLElement, item: ReviewItem, onChange: () => void): void {
    if (item.kind === "quiz") {
      const type = questionType(item);
      if (type === "single_choice" || type === "multiple_choice") {
        const responseValues = Array.isArray(this.response)
          ? this.response
          : Number.isInteger(this.response) ? [this.response as number] : [];
        const selected = new Set(responseValues);
        item.options.forEach((option, optionIndex) => {
          const label = container.createEl("label", {
            cls: `obuchator-native-answer${selected.has(optionIndex) ? " is-selected" : ""}`,
          });
          const input = label.createEl("input", {
            attr: { type: type === "multiple_choice" ? "checkbox" : "radio", name: `obuchator-review-${item.id}` },
          });
          input.checked = selected.has(optionIndex);
          input.disabled = this.feedback !== null;
          label.createSpan({ cls: "obuchator-native-answer-index", text: String.fromCharCode(65 + optionIndex) });
          label.createSpan({ text: option });
          input.addEventListener("change", () => {
            if (type === "multiple_choice") {
              if (input.checked) selected.add(optionIndex);
              else selected.delete(optionIndex);
              this.response = [...selected].sort((left, right) => left - right);
            } else {
              this.response = optionIndex;
            }
            onChange();
            if (this.container) void this.renderCurrent(this.container);
          });
        });
        return;
      }
      if (type === "ordering") {
        const values = Array.isArray(this.response) ? this.response.map(String) : [];
        values.forEach((value, index) => {
          const row = container.createDiv({ cls: "obuchator-native-order-row" });
          row.createSpan({ cls: "obuchator-native-answer-index", text: String(index + 1) });
          row.createSpan({ text: value });
          const actions = row.createDiv({ cls: "obuchator-native-order-actions" });
          const move = (offset: number): void => {
            const target = index + offset;
            if (target < 0 || target >= values.length) return;
            [values[index], values[target]] = [values[target], values[index]];
            this.response = values;
            if (this.container) void this.renderCurrent(this.container);
          };
          const up = createButton(actions, "Выше", () => move(-1), { icon: "arrow-up", tone: "quiet", className: "obuchator-native-button--compact" });
          const down = createButton(actions, "Ниже", () => move(1), { icon: "arrow-down", tone: "quiet", className: "obuchator-native-button--compact" });
          up.disabled = this.feedback !== null || index === 0;
          down.disabled = this.feedback !== null || index === values.length - 1;
        });
        return;
      }
      if (type === "matching") {
        const matches = this.response && typeof this.response === "object" && !Array.isArray(this.response)
          ? this.response as Record<string, string>
          : {};
        const left = item.interactionSpec?.matchingLeft ?? [];
        const choices = item.interactionSpec?.matchingChoices ?? [];
        for (const key of left) {
          const label = container.createEl("label", { cls: "obuchator-native-matching-row" });
          label.createSpan({ text: key });
          const select = label.createEl("select", { attr: { "aria-label": `Соответствие для ${key}` } });
          select.createEl("option", { text: "Выберите пару", attr: { value: "" } });
          for (const choice of choices) {
            const option = select.createEl("option", { text: choice, attr: { value: choice } });
            option.selected = matches[key] === choice;
          }
          select.disabled = this.feedback !== null;
          select.addEventListener("change", () => {
            this.response = { ...matches, [key]: select.value };
            onChange();
          });
        }
        return;
      }
    }

    const textarea = container.createEl("textarea", {
      attr: {
        rows: item.kind === "practice" ? "12" : "5",
        placeholder: item.kind === "practice" ? "Напиши решение" : "Сформулируй ответ",
        "aria-label": item.kind === "practice" ? "Код решения" : "Ответ",
      },
    });
    textarea.value = typeof this.response === "string" ? this.response : "";
    textarea.disabled = this.feedback !== null;
    if (item.kind === "practice") textarea.addClass("obuchator-native-code-input");
    textarea.addEventListener("input", () => {
      this.response = textarea.value;
      onChange();
    });
  }

  private async checkAnswer(button: HTMLButtonElement, item: ReviewItem): Promise<void> {
    if (!isReviewResponseComplete(item, this.response)) return;
    this.error = "";
    try {
      this.feedback = await withPendingButton(button, "Проверяю…", () =>
        this.environment.client.checkReviewAnswer(item, this.response));
      if (this.container) await this.renderCurrent(this.container);
    } catch (error) {
      this.error = errorMessage(error);
      if (this.container) await this.renderCurrent(this.container);
    }
  }

  private async renderFeedback(container: HTMLElement, item: ReviewItem): Promise<void> {
    const feedback = this.feedback;
    if (!feedback) return;
    const panel = container.createDiv({
      cls: `obuchator-native-feedback ${feedback.correct ? "is-correct" : "is-wrong"}`,
    });
    const heading = panel.createDiv({ cls: "obuchator-native-feedback-heading" });
    createIcon(heading, feedback.correct ? "circle-check" : "circle-x");
    heading.createEl("h3", { text: feedback.correct ? "Ответ восстановлен" : "Ошибка стала видимой" });
    if (feedback.feedback) panel.createEl("p", { text: feedback.feedback });

    if (item.kind === "quiz") {
      if (!feedback.correct && feedback.correctIndex !== undefined && item.options[feedback.correctIndex]) {
        panel.createEl("p", { text: `Правильный ответ: ${item.options[feedback.correctIndex]}` });
      }
      if (feedback.correction !== undefined && !feedback.correct) this.renderCorrection(panel, feedback.correction);
      if (item.explanation) {
        await renderMarkdown(this.environment.app, this.environment.component, panel, item.explanation, item.notePath);
      }
      if (item.sourceQuote) {
        const quote = panel.createEl("blockquote");
        quote.createEl("p", { text: item.sourceQuote });
        createButton(
          quote,
          "Открыть точную цитату",
          () => this.environment.openNote(item.notePath ?? "", item.sourceQuote, item.sourceStart, item.sourceEnd),
          { icon: "quote", tone: "quiet" },
        );
      }
    } else if (item.kind === "practice" && feedback.correction !== undefined) {
      panel.createEl("h4", { text: "Эталонное решение" });
      this.renderCorrection(panel, feedback.correction);
    } else if (item.kind === "math") {
      panel.createEl("h4", { text: "Эталонный ответ" });
      await renderMarkdown(this.environment.app, this.environment.component, panel, item.answer);
    }

    if (!feedback.correct) this.renderRepair(panel);

    const ratingArea = panel.createDiv({ cls: "obuchator-native-ratings" });
    const ratings: Array<{ value: Rating; label: string; icon: string }> = feedback.correct
      ? [
          { value: "hard", label: "Трудно", icon: "gauge" },
          { value: "good", label: "Хорошо", icon: "circle-check" },
          { value: "easy", label: "Легко", icon: "zap" },
        ]
      : [{ value: "again", label: "Снова", icon: "rotate-ccw" }];
    for (const rating of ratings) {
      const preview = item.ratingPreviews?.[rating.value]?.label;
      const button = createButton(ratingArea, preview ? `${rating.label} · ${preview}` : rating.label, async () => {
        await this.rate(button, item, rating.value);
      }, { icon: rating.icon, tone: rating.value === "good" ? "primary" : "secondary" });
      if (!feedback.correct) button.disabled = !this.repairComplete();
      panel.addEventListener("input", () => {
        if (!feedback.correct) button.disabled = !this.repairComplete();
      });
    }
  }

  private renderCorrection(container: HTMLElement, correction: unknown): void {
    const value = typeof correction === "string" ? correction : JSON.stringify(correction, null, 2);
    container.createEl("pre").createEl("code", { text: value });
  }

  private renderRepair(container: HTMLElement): void {
    const repair = container.createDiv({ cls: "obuchator-native-repair" });
    repair.createEl("h3", { text: "Короткий разбор ошибки" });
    repair.createEl("p", { text: "Запиши причину и опорный признак, чтобы не повторить тот же ход мысли." });
    const fields: Array<{ key: keyof ErrorRepair; label: string; placeholder: string }> = [
      { key: "mismatch", label: "Что перепутал", placeholder: "Я смешал два похожих механизма…" },
      { key: "rule", label: "Какое правило работает", placeholder: "Нужно сначала проверить…" },
      { key: "nextCue", label: "На что смотреть в следующий раз", placeholder: "Опорный признак — …" },
    ];
    for (const field of fields) {
      const label = repair.createEl("label", { cls: "obuchator-native-field" });
      label.createSpan({ text: field.label });
      const input = label.createEl("textarea", { attr: { rows: "2", placeholder: field.placeholder } });
      input.value = this.repair[field.key];
      input.addEventListener("input", () => {
        this.repair[field.key] = input.value;
      });
    }
  }

  private async rate(button: HTMLButtonElement, item: ReviewItem, rating: Rating): Promise<void> {
    if (!this.feedback || (!this.feedback.correct && !this.repairComplete())) return;
    this.error = "";
    try {
      const result = await withPendingButton(button, "Сохраняю…", () =>
        this.environment.client.rateReview(
          item,
          this.response,
          rating,
          this.confidence,
          this.feedback?.correct ?? false,
          this.feedback?.correct ? undefined : this.repair,
        ));
      this.summary = result.summary;
      this.index += 1;
      this.resetAnswer(this.items[this.index]);
      if (this.container) {
        if (this.index < this.items.length) await this.renderCurrent(this.container);
        else this.renderComplete(this.container);
      }
    } catch (error) {
      this.error = errorMessage(error);
      if (this.container) await this.renderCurrent(this.container);
    }
  }

  private renderComplete(container: HTMLElement): void {
    container.empty();
    renderScreenHeader(container, "Повторение", "Очередь пересчитывается после каждой оценки.");
    const result = container.createEl("section", { cls: "obuchator-native-result" });
    createIcon(result, "circle-check-big");
    result.createEl("h1", { text: "Очередь закрыта" });
    result.createEl("p", { text: "Срочных карточек сейчас нет. Следующие появятся по расписанию повторений." });
    const actions = result.createDiv({ cls: "obuchator-native-hero-actions" });
    createButton(actions, "Создать новый тест", () => this.environment.navigate("quiz"), {
      icon: "sparkles",
      tone: "primary",
    });
    createButton(actions, "Проверить ещё раз", () => this.load(container), {
      icon: "refresh-cw",
      tone: "secondary",
    });
    const metrics = container.createDiv({ cls: "obuchator-native-metrics" });
    createMetric(metrics, "Сегодня", String(this.summary.reviewedToday), "ответов оценено");
    createMetric(metrics, "До конца дня", String(this.summary.dueToday), "карточек запланировано");
    createMetric(metrics, "Всего", String(this.summary.scheduled), "карточек в расписании");
  }

  private itemLabel(item: ReviewItem): string {
    const title = item.kind === "practice" ? item.title : item.noteTitle;
    const kind = item.kind === "quiz" ? "Вопрос" : item.kind === "practice" ? "Практика" : "Математика";
    return `${kind} · ${title} · извлекаемость ${Math.round(item.retrievability * 100)}%`;
  }

  private repairComplete(): boolean {
    return isRepairComplete(this.repair);
  }

  private resetAnswer(item?: ReviewItem): void {
    this.response = item ? initialReviewResponse(item) : "";
    this.confidence = 0.65;
    this.feedback = null;
    this.error = "";
    this.repair = { mismatch: "", rule: "", nextCue: "" };
  }
}
