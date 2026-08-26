import type { ConceptMastery, StudyCampaign } from "../types";
import {
  createButton,
  createIcon,
  createMetric,
  createProgress,
  errorMessage,
  renderEmpty,
  renderError,
  renderLoading,
  renderScreenHeader,
  withPendingButton,
} from "../ui";
import type { NativeScreen, ScreenEnvironment } from "./screen";

const STATUS_LABELS: Record<ConceptMastery["status"], string> = {
  untested: "Не проверено",
  learning: "В изучении",
  weak: "Слабое",
  mastered: "Освоено",
  leech: "Повторная ошибка",
  stale: "Устарело",
};

export class ProgressScreen implements NativeScreen {
  private query = "";
  private error = "";

  constructor(private readonly environment: ScreenEnvironment) {}

  async render(container: HTMLElement): Promise<void> {
    renderLoading(container, "Собираю карту знаний…");
    try {
      const [mastery, campaigns, notes] = await Promise.all([
        this.environment.client.mastery(),
        this.environment.client.campaigns(),
        this.environment.client.notes(),
      ]);
      this.draw(
        container,
        mastery.concepts,
        mastery.summary,
        mastery.recommendation ?? null,
        campaigns.campaigns,
        new Map(notes.notes.map((note) => [note.id, note.path])),
      );
    } catch (error) {
      renderError(container, error, () => this.render(container));
    }
  }

  private draw(
    container: HTMLElement,
    concepts: ConceptMastery[],
    summary: Record<string, number>,
    recommendation: ConceptMastery | null,
    campaigns: StudyCampaign[],
    notePaths: Map<string, string>,
  ): void {
    container.empty();
    renderScreenHeader(container, "Прогресс", "Проверенные понятия, слабые места и подготовка к дедлайнам.");
    if (this.error) {
      const alert = container.createDiv({ cls: "obuchator-native-alert obuchator-native-alert--danger" });
      createIcon(alert, "circle-alert");
      alert.createSpan({ text: this.error });
    }

    const metrics = container.createDiv({ cls: "obuchator-native-metrics" });
    createMetric(metrics, "Освоено", String(summary.mastered ?? 0), "понятий закреплено");
    createMetric(metrics, "В изучении", String(summary.learning ?? 0), "требуют практики");
    createMetric(metrics, "Слабые", String((summary.weak ?? 0) + (summary.leech ?? 0)), "нужен разбор");
    createMetric(metrics, "Без проверки", String(summary.untested ?? 0), "ожидают вопросов");

    if (recommendation) {
      const next = container.createEl("section", { cls: "obuchator-native-hero obuchator-native-hero--compact" });
      const copy = next.createDiv({ cls: "obuchator-native-hero-copy" });
      copy.createDiv({ cls: "obuchator-native-context", text: "Следующий фокус" });
      copy.createEl("h2", { text: recommendation.label });
      copy.createEl("p", { text: recommendation.evidenceQuote });
      const actions = next.createDiv({ cls: "obuchator-native-hero-actions" });
      createButton(
        actions,
        "Открыть источник",
        () => this.environment.openNote(notePaths.get(recommendation.noteId) ?? "", recommendation.evidenceQuote),
        { icon: "quote", tone: "primary" },
      );
      createButton(actions, "Перейти к тестам", () => this.environment.navigate("quiz"), {
        icon: "sparkles",
        tone: "quiet",
      });
    }

    const grid = container.createDiv({ cls: "obuchator-native-grid" });
    const map = grid.createEl("section", { cls: "obuchator-native-panel" });
    const mapHeading = map.createDiv({ cls: "obuchator-native-section-heading" });
    mapHeading.createEl("h2", { text: "Карта понятий" });
    mapHeading.createSpan({ text: `${concepts.length} понятий` });
    const search = map.createEl("label", { cls: "obuchator-native-search" });
    createIcon(search, "search");
    const input = search.createEl("input", {
      attr: { type: "search", placeholder: "Найти понятие", "aria-label": "Поиск по понятиям" },
    });
    input.value = this.query;
    const conceptList = map.createDiv({ cls: "obuchator-native-concepts" });
    const renderConcepts = (): void => {
      conceptList.empty();
      const query = this.query.trim().toLocaleLowerCase("ru-RU");
      const filtered = query
        ? concepts.filter((concept) => `${concept.label}\n${concept.noteTitle}\n${concept.folder}`.toLocaleLowerCase("ru-RU").includes(query))
        : concepts;
      if (filtered.length === 0) {
        const empty = renderEmpty(conceptList, "Понятия не найдены", "Измени запрос или создай тест по новым заметкам.", "search-x");
        createButton(empty, "Перейти к тестам", () => this.environment.navigate("quiz"), {
          icon: "sparkles",
          tone: "primary",
        });
        return;
      }
      for (const concept of filtered.slice(0, 100)) {
        const row = conceptList.createEl("button", {
          cls: "obuchator-native-concept",
          attr: { type: "button" },
        });
        const copy = row.createDiv({ cls: "obuchator-native-list-copy" });
        copy.createSpan({ text: concept.label });
        copy.createEl("small", { text: `${concept.noteTitle} · ${STATUS_LABELS[concept.status]}` });
        row.createSpan({
          cls: `obuchator-native-status obuchator-native-status--${concept.status}`,
          text: `${Math.round(concept.score * 100)}%`,
        });
        row.addEventListener("click", () => void this.environment.openNote(notePaths.get(concept.noteId) ?? "", concept.evidenceQuote));
      }
    };
    input.addEventListener("input", () => {
      this.query = input.value;
      renderConcepts();
    });
    renderConcepts();

    const campaignPanel = grid.createEl("section", { cls: "obuchator-native-panel" });
    campaignPanel.createEl("h2", { text: "Кампании к дедлайну" });
    const form = campaignPanel.createEl("form", { cls: "obuchator-native-campaign-form" });
    const title = form.createEl("input", {
      attr: { type: "text", placeholder: "Например, экзамен по программированию", "aria-label": "Название кампании" },
    });
    const date = form.createEl("input", { attr: { type: "date", "aria-label": "Дата дедлайна" } });
    const create = createButton(form, "Создать", async () => {
      if (!title.value.trim() || !date.value) return;
      try {
        await withPendingButton(create, "Создаю…", () =>
          this.environment.client.createCampaign(title.value.trim(), date.value));
        this.error = "";
        await this.render(container);
      } catch (error) {
        this.error = errorMessage(error);
        await this.render(container);
      }
    }, { icon: "plus", tone: "primary" });
    const updateCreateState = (): void => {
      create.disabled = !title.value.trim() || !date.value;
    };
    form.addEventListener("input", updateCreateState);
    form.addEventListener("change", updateCreateState);
    updateCreateState();
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void create.click();
    });

    if (campaigns.length === 0) {
      renderEmpty(campaignPanel, "Активных кампаний нет", "Добавь дедлайн, чтобы Obuchator рассчитал ежедневную нагрузку.", "calendar-range");
    } else {
      const list = campaignPanel.createDiv({ cls: "obuchator-native-campaigns" });
      for (const campaign of campaigns) this.renderCampaign(list, campaign, container);
    }
  }

  private renderCampaign(container: HTMLElement, campaign: StudyCampaign, screen: HTMLElement): void {
    const card = container.createEl("article", { cls: "obuchator-native-campaign" });
    const heading = card.createDiv({ cls: "obuchator-native-section-heading" });
    const copy = heading.createDiv();
    copy.createEl("h3", { text: campaign.title });
    copy.createEl("p", { text: `${campaign.daysRemaining} дней · ${campaign.dailyMinutes} мин/день` });
    const toggle = heading.createEl("input", { attr: { type: "checkbox", "aria-label": `Включить кампанию ${campaign.title}` } });
    toggle.checked = campaign.enabled;
    toggle.addEventListener("change", () => void (async () => {
      try {
        await this.environment.client.toggleCampaign(campaign.id, toggle.checked);
      } catch (error) {
        toggle.checked = !toggle.checked;
        this.error = errorMessage(error);
        await this.render(screen);
      }
    })());
    createProgress(card, campaign.currentMastery * 100, campaign.targetMastery * 100, "Освоение, %");
    const actions = card.createDiv({ cls: "obuchator-native-panel-actions" });
    const plan = createButton(actions, "Добавить в план дня", async () => {
      try {
        const result = await withPendingButton(plan, "Планирую…", () => this.environment.client.planCampaign(campaign.id));
        plan.setText(`Добавлено: ${result.items.length}`);
      } catch (error) {
        this.error = errorMessage(error);
        await this.render(screen);
      }
    }, { icon: "calendar-plus", tone: "secondary" });
  }
}
