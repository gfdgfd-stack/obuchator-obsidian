import type { Note } from "../types";
import {
  createButton,
  createIcon,
  normalizeSearch,
  renderEmpty,
  renderError,
  renderLoading,
  renderMarkdown,
  renderScreenHeader,
  withPendingButton,
} from "../ui";
import type { NativeScreen, ScreenEnvironment } from "./screen";

export class VaultScreen implements NativeScreen {
  private query = "";
  private selectedNoteId: string | null = null;

  constructor(private readonly environment: ScreenEnvironment) {}

  async render(container: HTMLElement): Promise<void> {
    renderLoading(container, "Индексирую структуру vault…");
    try {
      const { notes } = await this.environment.client.notes();
      if (!this.selectedNoteId && notes.length > 0) this.selectedNoteId = notes[0].id;
      await this.renderVault(container, notes);
    } catch (error) {
      renderError(container, error, () => this.render(container));
    }
  }

  private async renderVault(container: HTMLElement, notes: Note[]): Promise<void> {
    container.empty();
    renderScreenHeader(
      container,
      "Vault",
      "Поиск, чтение и переход к исходным Markdown-файлам без копирования данных.",
      (actions) => {
        const scanButton = createButton(actions, "Обновить индекс", async () => {
          await withPendingButton(scanButton, "Обновляю…", async () => {
            await this.environment.syncVault(true);
            await this.render(container);
          });
        }, { icon: "refresh-cw" });
      },
    );

    if (notes.length === 0) {
      renderEmpty(container, "Vault пока пуст", "Подключи текущий vault в настройках плагина и запусти синхронизацию.", "folder-open");
      return;
    }

    const toolbar = container.createDiv({ cls: "obuchator-native-toolbar" });
    const search = toolbar.createEl("label", { cls: "obuchator-native-search" });
    createIcon(search, "search");
    const input = search.createEl("input", {
      attr: {
        type: "search",
        placeholder: "Найти заметку, папку или текст",
        "aria-label": "Поиск по заметкам",
      },
    });
    input.value = this.query;
    toolbar.createSpan({ cls: "obuchator-native-count", text: `${notes.length} заметок` });

    const workspace = container.createDiv({ cls: "obuchator-native-vault" });
    const list = workspace.createDiv({ cls: "obuchator-native-vault-list" });
    const detail = workspace.createDiv({ cls: "obuchator-native-vault-detail" });

    const renderList = (): void => {
      list.empty();
      const query = normalizeSearch(this.query);
      const filtered = query
        ? notes.filter((note) => normalizeSearch(`${note.title}\n${note.path}\n${note.folder}\n${note.content}`).includes(query))
        : notes;
      if (filtered.length === 0) {
        renderEmpty(list, "Ничего не найдено", "Попробуй сократить запрос или проверить другое написание.", "search-x");
        return;
      }
      for (const note of filtered.slice(0, 160)) {
        const row = list.createEl("button", {
          cls: `obuchator-native-note-row${note.id === this.selectedNoteId ? " is-active" : ""}`,
          attr: { type: "button" },
        });
        const copy = row.createDiv({ cls: "obuchator-native-list-copy" });
        copy.createSpan({ text: note.title });
        copy.createEl("small", { text: note.path });
        row.createSpan({ cls: "obuchator-native-note-size", text: `${Math.max(1, Math.round(note.charCount / 1000))}k` });
        row.addEventListener("click", () => {
          this.selectedNoteId = note.id;
          renderList();
          void this.renderDetail(detail, note);
        });
      }
    };

    input.addEventListener("input", () => {
      this.query = input.value;
      renderList();
    });
    renderList();
    const selected = notes.find((note) => note.id === this.selectedNoteId) ?? notes[0];
    await this.renderDetail(detail, selected);
  }

  private async renderDetail(container: HTMLElement, note: Note): Promise<void> {
    container.empty();
    const header = container.createEl("header", { cls: "obuchator-native-note-header" });
    const copy = header.createDiv();
    copy.createEl("h2", { text: note.title });
    copy.createEl("p", { text: `${note.sourceLabel} · ${note.path}` });
    const actions = header.createDiv({ cls: "obuchator-native-screen-actions" });
    createButton(actions, "Открыть в Obsidian", () => this.environment.openNote(note.path), {
      icon: "file-pen-line",
      tone: "primary",
    });
    if (!note.content.trim()) {
      renderEmpty(container, "Нет текстового содержимого", "Файл доступен в Obsidian, но его текст не попал в индекс.", "file-question");
      return;
    }
    await renderMarkdown(this.environment.app, this.environment.component, container, note.content, note.path);
  }
}
