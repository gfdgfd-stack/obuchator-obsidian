import type { DashboardData } from "../types";
import {
  createButton,
  createIcon,
  createMetric,
  createProgress,
  formatDate,
  noteTitleFromPath,
  renderEmpty,
  renderError,
  renderLoading,
  renderScreenHeader,
  withPendingButton,
} from "../ui";
import type { NativeScreen, ScreenEnvironment } from "./screen";

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return "Доброй ночи";
  if (hour < 12) return "Доброе утро";
  if (hour < 18) return "Добрый день";
  return "Добрый вечер";
}

export class DashboardScreen implements NativeScreen {
  constructor(private readonly environment: ScreenEnvironment) {}

  async render(container: HTMLElement): Promise<void> {
    renderLoading(container);
    try {
      const data = await this.environment.client.dashboard();
      this.renderDashboard(container, data);
    } catch (error) {
      renderError(container, error, () => this.render(container));
    }
  }

  private renderDashboard(container: HTMLElement, data: DashboardData): void {
    container.empty();
    renderScreenHeader(
      container,
      greeting(),
      `${data.notesCount} заметок · ${data.foldersCount} тем`,
      (actions) => {
        const syncButton = createButton(actions, "Синхронизировать", async () => {
          await withPendingButton(syncButton, "Синхронизация…", async () => {
            await this.environment.syncVault(true);
            await this.render(container);
          });
        }, { icon: "refresh-cw" });
      },
    );

    const hero = container.createEl("section", { cls: "obuchator-native-hero" });
    const heroCopy = hero.createDiv({ cls: "obuchator-native-hero-copy" });
    heroCopy.createDiv({ cls: "obuchator-native-context", text: `Учебный день ${data.goal.day}` });
    heroCopy.createEl("h2", { text: data.review.dueNow > 0 ? "Очередь готова" : "Темп под контролем" });
    heroCopy.createEl("p", {
      text: data.review.dueNow > 0
        ? `FSRS выбрал ${data.review.dueNow} ${data.review.dueNow === 1 ? "вопрос" : "вопросов"}, которые пора освежить.`
        : "Срочных повторений нет. Можно продолжить тему или собрать новый тест.",
    });
    const heroActions = hero.createDiv({ cls: "obuchator-native-hero-actions" });
    createButton(
      heroActions,
      data.review.dueNow > 0 ? "Начать повторение" : "Создать тест",
      () => this.environment.navigate(data.review.dueNow > 0 ? "review" : "quiz"),
      { icon: data.review.dueNow > 0 ? "brain" : "sparkles", tone: "primary" },
    );
    createButton(heroActions, "Открыть vault", () => this.environment.navigate("vault"), {
      icon: "notebook-text",
      tone: "quiet",
    });

    const progressPanel = container.createEl("section", { cls: "obuchator-native-panel" });
    const progressHeading = progressPanel.createDiv({ cls: "obuchator-native-section-heading" });
    progressHeading.createEl("h2", { text: "Сегодня" });
    progressHeading.createSpan({ text: `${data.streak ?? 0} дней подряд` });
    createProgress(
      progressPanel,
      data.goal.studiedMinutesToday,
      data.goal.requiredMinutes,
      "Учебное время, мин",
    );

    const metrics = container.createDiv({ cls: "obuchator-native-metrics" });
    createMetric(metrics, "Повторить", String(data.review.dueNow), "карточек сейчас");
    createMetric(metrics, "Ошибки", String(data.mistakeCount), "требуют разбора");
    createMetric(metrics, "Сегодня", String(data.review.reviewedToday), "ответов оценено");
    createMetric(metrics, "Материалы", String(data.notesCount), "заметок в индексе");

    const grid = container.createDiv({ cls: "obuchator-native-grid" });
    const queue = grid.createEl("section", { cls: "obuchator-native-panel" });
    queue.createEl("h2", { text: "Следующие действия" });
    const actionList = queue.createDiv({ cls: "obuchator-native-action-list" });
    this.renderAction(
      actionList,
      "brain",
      "Интервальное повторение",
      `${data.review.dueToday} запланировано на сегодня`,
      () => this.environment.navigate("review"),
    );
    this.renderAction(
      actionList,
      "graduation-cap",
      data.controlDue ? "Пора пройти контрольную" : "Тест по конспектам",
      data.smartControlAvailable ? "Доступно закрепление недавних тем" : "Выбери заметки и проверь понимание",
      () => this.environment.navigate("quiz"),
    );
    this.renderAction(
      actionList,
      "message-circle",
      "Спросить ассистента",
      "Ответ опирается на локальные материалы",
      () => this.environment.navigate("chat"),
    );

    const activity = grid.createEl("section", { cls: "obuchator-native-panel" });
    activity.createEl("h2", { text: "Свежие изменения" });
    if (data.activity.length === 0) {
      renderEmpty(activity, "Изменений пока нет", "Новые и отредактированные заметки появятся здесь.", "history");
    } else {
      const list = activity.createDiv({ cls: "obuchator-native-list" });
      for (const item of data.activity.slice(0, 6)) {
        const row = list.createEl("button", {
          cls: "obuchator-native-list-row",
          attr: { type: "button" },
        });
        createIcon(row, item.kind === "created" ? "file-plus" : "file-pen-line");
        const copy = row.createDiv({ cls: "obuchator-native-list-copy" });
        copy.createSpan({ text: noteTitleFromPath(item.notePath) });
        copy.createEl("small", { text: `${item.folder} · ${formatDate(item.at)}` });
        createIcon(row, "arrow-up-right", "obuchator-native-list-arrow");
        row.addEventListener("click", () => void this.environment.openNote(item.notePath));
      }
    }
  }

  private renderAction(
    container: HTMLElement,
    icon: string,
    title: string,
    description: string,
    onClick: () => void | Promise<void>,
  ): void {
    const button = container.createEl("button", {
      cls: "obuchator-native-action",
      attr: { type: "button" },
    });
    createIcon(button, icon);
    const copy = button.createDiv({ cls: "obuchator-native-list-copy" });
    copy.createSpan({ text: title });
    copy.createEl("small", { text: description });
    createIcon(button, "chevron-right", "obuchator-native-list-arrow");
    button.addEventListener("click", () => void onClick());
  }
}
