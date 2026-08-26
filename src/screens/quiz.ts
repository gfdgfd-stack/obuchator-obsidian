import type { ErrorRepair, Note, QuizAnswer, QuizQuestion, QuizSet } from "../types";
import { initialQuestionResponse, isQuestionResponseComplete, questionType } from "../assessment";
import { isRepairComplete, scorePercent } from "../domain";
import {
  createButton,
  createIcon,
  errorMessage,
  normalizeSearch,
  renderEmpty,
  renderError,
  renderLoading,
  renderMarkdown,
  renderScreenHeader,
  withPendingButton,
} from "../ui";
import type { NativeScreen, ScreenEnvironment } from "./screen";

type QuizMode = "setup" | "taking" | "results";

interface AnswerFeedback {
  correct: boolean;
  correctIndex: number;
  correction?: unknown;
}

export class QuizScreen implements NativeScreen {
  private container: HTMLElement | null = null;
  private mode: QuizMode = "setup";
  private notes: Note[] = [];
  private sets: QuizSet[] = [];
  private mistakes: QuizQuestion[] = [];
  private selectedNoteIds = new Set<string>();
  private query = "";
  private activeSet: QuizSet | null = null;
  private persistAttempt = true;
  private questionIndex = 0;
  private startedAt = 0;
  private answers: QuizAnswer[] = [];
  private response: unknown = null;
  private confidence = 0.65;
  private feedback: AnswerFeedback | null = null;
  private error = "";
  private repair: ErrorRepair = { mismatch: "", rule: "", nextCue: "" };

  constructor(private readonly environment: ScreenEnvironment) {}

  async render(container: HTMLElement): Promise<void> {
    this.container = container;
    if (this.mode === "taking" && this.activeSet) {
      await this.renderQuestion(container);
      return;
    }
    if (this.mode === "results" && this.activeSet) {
      this.renderResults(container);
      return;
    }
    await this.renderSetup(container);
  }

  private async renderSetup(container: HTMLElement): Promise<void> {
    renderLoading(container, "Готовлю банк вопросов…");
    try {
      const [{ notes }, { sets }, { questions }] = await Promise.all([
        this.environment.client.notes(),
        this.environment.client.quizSets(),
        this.environment.client.mistakes(),
      ]);
      this.notes = notes.filter((note) => note.charCount > 100 || note.imagePaths.length > 0);
      this.sets = sets;
      this.mistakes = questions;
      this.drawSetup(container);
    } catch (error) {
      renderError(container, error, () => this.renderSetup(container));
    }
  }

  private drawSetup(container: HTMLElement): void {
    container.empty();
    renderScreenHeader(
      container,
      "Тест",
      "Собери проверку по выбранным заметкам или продолжи готовый набор.",
      (actions) => {
        const control = createButton(actions, "Контрольная", async () => {
          await this.generate(control, "control");
        }, { icon: "graduation-cap", tone: "primary" });
      },
    );

    if (this.error) {
      const alert = container.createDiv({ cls: "obuchator-native-alert obuchator-native-alert--danger" });
      createIcon(alert, "circle-alert");
      alert.createSpan({ text: this.error });
    }

    const layout = container.createDiv({ cls: "obuchator-native-quiz-setup" });
    const builder = layout.createEl("section", { cls: "obuchator-native-panel" });
    const builderHeading = builder.createDiv({ cls: "obuchator-native-section-heading" });
    builderHeading.createEl("h2", { text: "Новый тест" });
    builderHeading.createSpan({ text: `${this.selectedNoteIds.size} выбрано` });

    const search = builder.createEl("label", { cls: "obuchator-native-search" });
    createIcon(search, "search");
    const input = search.createEl("input", {
      attr: { type: "search", placeholder: "Фильтр заметок", "aria-label": "Фильтр заметок для теста" },
    });
    input.value = this.query;
    const noteList = builder.createDiv({ cls: "obuchator-native-check-list" });
    const renderNotes = (): void => {
      noteList.empty();
      const query = normalizeSearch(this.query);
      const filtered = query
        ? this.notes.filter((note) => normalizeSearch(`${note.title}\n${note.path}`).includes(query))
        : this.notes;
      for (const note of filtered.slice(0, 100)) {
        const label = noteList.createEl("label", { cls: "obuchator-native-check-row" });
        const checkbox = label.createEl("input", { attr: { type: "checkbox" } });
        checkbox.checked = this.selectedNoteIds.has(note.id);
        const copy = label.createDiv({ cls: "obuchator-native-list-copy" });
        copy.createSpan({ text: note.title });
        copy.createEl("small", { text: note.path });
        checkbox.addEventListener("change", () => {
          if (checkbox.checked) this.selectedNoteIds.add(note.id);
          else this.selectedNoteIds.delete(note.id);
          builderHeading.querySelector("span")?.setText(`${this.selectedNoteIds.size} выбрано`);
        });
      }
      if (filtered.length === 0) {
        renderEmpty(noteList, "Заметки не найдены", "Измени фильтр или обнови индекс vault.", "search-x");
      }
    };
    input.addEventListener("input", () => {
      this.query = input.value;
      renderNotes();
    });
    renderNotes();
    const builderActions = builder.createDiv({ cls: "obuchator-native-panel-actions" });
    const generateButton = createButton(builderActions, "Создать тест", async () => {
      if (this.selectedNoteIds.size === 0) return;
      await this.generate(generateButton, "topic");
    }, { icon: "sparkles", tone: "primary" });
    generateButton.disabled = this.selectedNoteIds.size === 0;
    noteList.addEventListener("change", () => {
      generateButton.disabled = this.selectedNoteIds.size === 0;
    });
    if (this.mistakes.length > 0) {
      createButton(
        builderActions,
        `Разобрать ошибки (${this.mistakes.length})`,
        () => this.startSet({
          id: "native-mistakes",
          title: "Работа над ошибками",
          kind: "practice",
          noteIds: [],
          createdAt: Date.now(),
          questions: this.mistakes,
        }, false),
        { icon: "triangle-alert", tone: "danger" },
      );
    }

    const history = layout.createEl("section", { cls: "obuchator-native-panel" });
    history.createEl("h2", { text: "Готовые наборы" });
    if (this.sets.length === 0) {
      renderEmpty(history, "Тестов ещё нет", "Выбери материалы слева и создай первый набор.", "list-plus");
    } else {
      const list = history.createDiv({ cls: "obuchator-native-list" });
      for (const set of this.sets.slice(0, 20)) {
        const row = list.createEl("button", { cls: "obuchator-native-list-row", attr: { type: "button" } });
        createIcon(row, set.kind === "control" ? "graduation-cap" : "list-checks");
        const copy = row.createDiv({ cls: "obuchator-native-list-copy" });
        copy.createSpan({ text: set.title });
        copy.createEl("small", { text: `${set.questions.length} вопросов · ${new Date(set.createdAt).toLocaleDateString("ru-RU")}` });
        createIcon(row, "play", "obuchator-native-list-arrow");
        row.addEventListener("click", () => void this.startSet(set, true));
      }
    }
  }

  private async generate(button: HTMLButtonElement, mode: "topic" | "control" | "smart"): Promise<void> {
    this.error = "";
    try {
      const result = await withPendingButton(button, "Создаю вопросы…", () =>
        this.environment.client.generateQuiz([...this.selectedNoteIds], mode));
      this.sets = [result.set, ...this.sets];
      await this.startSet(result.set, true);
    } catch (error) {
      this.error = errorMessage(error);
      if (this.container) this.drawSetup(this.container);
    }
  }

  private async startSet(set: QuizSet, persistAttempt: boolean): Promise<void> {
    if (set.questions.length === 0) {
      this.error = "В этом наборе нет доступных вопросов.";
      if (this.container) this.drawSetup(this.container);
      return;
    }
    this.activeSet = set;
    this.persistAttempt = persistAttempt;
    this.mode = "taking";
    this.questionIndex = 0;
    this.startedAt = Date.now();
    this.answers = [];
    this.resetQuestionState(set.questions[0]);
    if (this.container) await this.renderQuestion(this.container);
  }

  private async renderQuestion(container: HTMLElement): Promise<void> {
    const set = this.activeSet;
    const question = set?.questions[this.questionIndex];
    if (!set || !question) return;
    container.empty();
    renderScreenHeader(
      container,
      set.title,
      `Вопрос ${this.questionIndex + 1} из ${set.questions.length}`,
      (actions) => {
        createButton(actions, "Завершить", () => {
          this.mode = "setup";
          return this.render(container);
        }, { icon: "x", tone: "quiet" });
      },
    );
    const progress = container.createEl("progress", {
      cls: "obuchator-native-quiz-progress",
      attr: { value: String(this.questionIndex + 1), max: String(set.questions.length) },
    });
    progress.setAttribute("aria-label", `Вопрос ${this.questionIndex + 1} из ${set.questions.length}`);

    const card = container.createEl("section", { cls: "obuchator-native-question" });
    card.createDiv({ cls: "obuchator-native-context", text: question.noteTitle || "Учебный вопрос" });
    await renderMarkdown(this.environment.app, this.environment.component, card, question.question, question.notePath);

    let submitButton: HTMLButtonElement | null = null;
    this.renderQuestionControl(card.createDiv({ cls: "obuchator-native-answer-area" }), question, () => {
      if (submitButton) submitButton.disabled = !isQuestionResponseComplete(question, this.response);
    });

    if (!this.feedback) {
      const controls = card.createDiv({ cls: "obuchator-native-question-controls" });
      const confidenceLabel = controls.createEl("label", { cls: "obuchator-native-field-inline" });
      confidenceLabel.createSpan({ text: "Уверенность" });
      const confidence = confidenceLabel.createEl("select", { attr: { "aria-label": "Уверенность в ответе" } });
      const levels = [
        { value: 0.4, label: "Угадываю" },
        { value: 0.65, label: "Не уверен" },
        { value: 0.9, label: "Уверен" },
      ];
      for (const level of levels) {
        const option = confidence.createEl("option", { text: level.label, attr: { value: String(level.value) } });
        option.selected = level.value === this.confidence;
      }
      confidence.addEventListener("change", () => {
        this.confidence = Number(confidence.value);
      });
      submitButton = createButton(controls, "Проверить", async () => {
        if (submitButton) await this.submitAnswer(submitButton, question);
      }, { icon: "check", tone: "primary" });
      submitButton.disabled = !isQuestionResponseComplete(question, this.response);
    } else {
      await this.renderFeedback(card, question);
    }
    if (this.error) {
      const alert = card.createDiv({ cls: "obuchator-native-alert obuchator-native-alert--danger" });
      createIcon(alert, "circle-alert");
      alert.createSpan({ text: this.error });
    }
  }

  private renderQuestionControl(container: HTMLElement, question: QuizQuestion, onChange: () => void): void {
    const type = questionType(question);
    if (type === "single_choice" || type === "multiple_choice") {
      const responseValues = Array.isArray(this.response)
        ? this.response
        : Number.isInteger(this.response) ? [this.response as number] : [];
      const selected = new Set(responseValues);
      question.options.forEach((option, index) => {
        const label = container.createEl("label", {
          cls: `obuchator-native-answer${selected.has(index) ? " is-selected" : ""}`,
        });
        const input = label.createEl("input", {
          attr: { type: type === "multiple_choice" ? "checkbox" : "radio", name: `obuchator-question-${question.id}` },
        });
        input.checked = selected.has(index);
        input.disabled = this.feedback !== null;
        label.createSpan({ cls: "obuchator-native-answer-index", text: String.fromCharCode(65 + index) });
        label.createSpan({ text: option });
        input.addEventListener("change", () => {
          if (type === "multiple_choice") {
            if (input.checked) selected.add(index);
            else selected.delete(index);
            this.response = [...selected].sort((left, right) => left - right);
          } else {
            this.response = index;
          }
          onChange();
          if (this.container) void this.renderQuestion(this.container);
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
          if (this.container) void this.renderQuestion(this.container);
        };
        const up = createButton(actions, "Выше", () => move(-1), {
          icon: "arrow-up",
          tone: "quiet",
          className: "obuchator-native-button--compact",
        });
        const down = createButton(actions, "Ниже", () => move(1), {
          icon: "arrow-down",
          tone: "quiet",
          className: "obuchator-native-button--compact",
        });
        up.disabled = this.feedback !== null || index === 0;
        down.disabled = this.feedback !== null || index === values.length - 1;
      });
      return;
    }
    if (type === "matching") {
      const matches = this.response && typeof this.response === "object" && !Array.isArray(this.response)
        ? this.response as Record<string, string>
        : {};
      const left = question.interactionSpec?.matchingLeft ?? [];
      const choices = question.interactionSpec?.matchingChoices ?? [];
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

    const textarea = container.createEl("textarea", {
      attr: { rows: "5", placeholder: "Сформулируй ответ своими словами", "aria-label": "Ответ" },
    });
    textarea.value = typeof this.response === "string" ? this.response : "";
    textarea.disabled = this.feedback !== null;
    textarea.addEventListener("input", () => {
      this.response = textarea.value;
      onChange();
    });
  }

  private async submitAnswer(button: HTMLButtonElement, question: QuizQuestion): Promise<void> {
    const set = this.activeSet;
    if (!set || !isQuestionResponseComplete(question, this.response)) return;
    this.error = "";
    const response = this.response;
    try {
      const feedback = await withPendingButton(button, "Проверяю…", () =>
        this.environment.client.checkQuizAnswer(set.id, question.id, response));
      this.feedback = {
        correct: feedback.correct,
        correctIndex: feedback.correctIndex,
        correction: feedback.correction,
      };
      const selected = Array.isArray(response)
        ? response.filter((value): value is number => typeof value === "number").sort((a, b) => a - b)
        : [];
      this.answers.push({
        questionId: question.id,
        selectedIndex: Number.isInteger(response) ? Number(response) : selected[0] ?? -1,
        ...(selected.length > 1 ? { selectedIndices: selected } : {}),
        response,
        correct: feedback.correct,
        confidence: this.confidence,
      });
      if (this.container) await this.renderQuestion(this.container);
    } catch (error) {
      this.error = errorMessage(error);
      if (this.container) await this.renderQuestion(this.container);
    }
  }

  private async renderFeedback(container: HTMLElement, question: QuizQuestion): Promise<void> {
    const feedback = this.feedback;
    if (!feedback) return;
    const panel = container.createDiv({
      cls: `obuchator-native-feedback ${feedback.correct ? "is-correct" : "is-wrong"}`,
    });
    const heading = panel.createDiv({ cls: "obuchator-native-feedback-heading" });
    createIcon(heading, feedback.correct ? "circle-check" : "circle-x");
    heading.createEl("h3", { text: feedback.correct ? "Верно" : "Нужно уточнить" });
    if (!feedback.correct && question.options[feedback.correctIndex]) {
      panel.createEl("p", { text: `Правильный ответ: ${question.options[feedback.correctIndex]}` });
    }
    if (!feedback.correct && feedback.correction !== undefined) {
      const correction = typeof feedback.correction === "string"
        ? feedback.correction
        : JSON.stringify(feedback.correction, null, 2);
      panel.createEl("pre").createEl("code", { text: correction });
    }
    if (question.explanation) {
      await renderMarkdown(this.environment.app, this.environment.component, panel, question.explanation, question.notePath);
    }
    if (question.sourceQuote) {
      const quote = panel.createEl("blockquote");
      quote.createEl("p", { text: question.sourceQuote });
      createButton(
        quote,
        "Открыть источник",
        () => this.environment.openNote(question.notePath ?? "", question.sourceQuote, question.sourceStart, question.sourceEnd),
        { icon: "quote", tone: "quiet" },
      );
    }
    if (!feedback.correct) this.renderRepair(panel);
    const next = createButton(panel, this.questionIndex + 1 >= (this.activeSet?.questions.length ?? 0) ? "Завершить тест" : "Следующий вопрос", () => this.nextQuestion(), {
      icon: "arrow-right",
      tone: "primary",
    });
    next.disabled = !feedback.correct && !isRepairComplete(this.repair);
    panel.addEventListener("input", () => {
      next.disabled = !feedback.correct && !isRepairComplete(this.repair);
    });
  }

  private async nextQuestion(): Promise<void> {
    const set = this.activeSet;
    if (!set || !this.container || (this.feedback && !this.feedback.correct && !isRepairComplete(this.repair))) return;
    if (this.feedback && !this.feedback.correct) {
      const current = this.answers[this.answers.length - 1];
      if (current) current.errorRepair = { ...this.repair };
    }
    if (this.questionIndex + 1 < set.questions.length) {
      this.questionIndex += 1;
      this.resetQuestionState(set.questions[this.questionIndex]);
      await this.renderQuestion(this.container);
      return;
    }
    this.error = "";
    if (this.persistAttempt) {
      try {
        const result = await this.environment.client.saveQuizAttempt(set.id, this.answers, this.startedAt);
        this.answers = result.attempt.answers;
      } catch (error) {
        this.error = errorMessage(error);
        await this.renderQuestion(this.container);
        return;
      }
    }
    this.mode = "results";
    this.renderResults(this.container);
  }

  private renderResults(container: HTMLElement): void {
    const set = this.activeSet;
    if (!set) return;
    container.empty();
    const correct = this.answers.filter((answer) => answer.correct).length;
    const percent = scorePercent(correct, this.answers.length);
    const result = container.createEl("section", { cls: "obuchator-native-result" });
    createIcon(result, percent >= 70 ? "trophy" : "target");
    result.createDiv({ cls: "obuchator-native-context", text: set.title });
    result.createEl("h1", { text: `${percent}%` });
    result.createEl("p", { text: `${correct} из ${this.answers.length} ответов верны.` });
    const actions = result.createDiv({ cls: "obuchator-native-hero-actions" });
    createButton(actions, "Пройти ещё раз", () => this.startSet(set, this.persistAttempt), {
      icon: "rotate-ccw",
      tone: "primary",
    });
    createButton(actions, "К списку тестов", () => {
      this.mode = "setup";
      return this.render(container);
    }, { icon: "list", tone: "secondary" });

    const details = container.createEl("section", { cls: "obuchator-native-panel" });
    details.createEl("h2", { text: "Разбор попытки" });
    const list = details.createDiv({ cls: "obuchator-native-list" });
    this.answers.forEach((answer, index) => {
      const question = set.questions.find((item) => item.id === answer.questionId);
      if (!question) return;
      const row = list.createDiv({ cls: "obuchator-native-result-row" });
      createIcon(row, answer.correct ? "circle-check" : "circle-x", answer.correct ? "is-good" : "is-bad");
      const copy = row.createDiv({ cls: "obuchator-native-list-copy" });
      copy.createSpan({ text: `${index + 1}. ${question.question.replace(/[#*_`]/g, "")}` });
      copy.createEl("small", { text: answer.correct ? "Верно" : "Ошибка — вопрос добавлен в разбор" });
    });
  }

  private renderRepair(container: HTMLElement): void {
    const repair = container.createDiv({ cls: "obuchator-native-repair" });
    repair.createEl("h3", { text: "Короткий разбор ошибки" });
    repair.createEl("p", { text: "Заполни три пункта перед продолжением — разбор сохранится вместе с попыткой." });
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

  private resetQuestionState(question?: QuizQuestion): void {
    this.response = question ? initialQuestionResponse(question) : null;
    this.confidence = 0.65;
    this.feedback = null;
    this.error = "";
    this.repair = { mismatch: "", rule: "", nextCue: "" };
  }
}
