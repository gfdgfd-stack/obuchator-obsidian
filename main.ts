import {
  FileSystemAdapter,
  ItemView,
  MarkdownView,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  type SettingDefinitionItem,
  TFile,
  WorkspaceLeaf,
  requestUrl,
} from "obsidian";
import { createAppUrl, createBridgeUrl, DEFAULT_SERVER_URL, normalizeServerUrl } from "./url";

const VIEW_TYPE = "obuchator-view";
const BRIDGE_HEADER = "x-obuchator-plugin";
const BRIDGE_HEADER_VALUE = "obsidian";
const SCAN_DELAY_MS = 2_000;
const ERROR_NOTICE_COOLDOWN_MS = 60_000;

interface OpenSourceMessage {
  type: "obuchator:open-source";
  notePath: string;
  sourceStart?: number;
  sourceEnd?: number;
  sourceQuote?: string;
}

interface ObuchatorSettings {
  serverUrl: string;
  syncVaultOnOpen: boolean;
  autoScan: boolean;
}

interface BridgeResponse {
  ok?: boolean;
  error?: string;
  scan?: {
    scanned: number;
    created: number;
    edited: number;
    removed: number;
  };
}

const DEFAULT_SETTINGS: ObuchatorSettings = {
  serverUrl: DEFAULT_SERVER_URL,
  syncVaultOnOpen: true,
  autoScan: true,
};

function responseError(response: { json: unknown; status: number }): string {
  if (typeof response.json === "object" && response.json !== null && "error" in response.json) {
    const error = (response.json as { error?: unknown }).error;
    if (typeof error === "string" && error) return error;
  }
  return `Obuchator ответил с кодом ${response.status}.`;
}

class ObuchatorView extends ItemView {
  private renderId = 0;
  private messageHandler: ((event: MessageEvent) => void) | null = null;

  constructor(leaf: WorkspaceLeaf, private readonly plugin: ObuchatorPlugin) {
    super(leaf);
    this.navigation = false;
  }

  getViewType(): string {
    return VIEW_TYPE;
  }

  getDisplayText(): string {
    return "Obuchator";
  }

  getIcon(): string {
    return "graduation-cap";
  }

  async onOpen(): Promise<void> {
    this.addAction("refresh-cw", "Перезагрузить Obuchator", () => {
      void this.render();
    });
    await this.render();
  }

  async render(): Promise<void> {
    const renderId = ++this.renderId;
    this.renderLoading();

    try {
      await this.plugin.ensureReady();
      if (renderId !== this.renderId) return;
      this.renderApp();
    } catch (error) {
      if (renderId !== this.renderId) return;
      const message = error instanceof Error ? error.message : "Не удалось открыть Obuchator.";
      this.renderError(message);
    }
  }

  async onClose(): Promise<void> {
    this.detachFrameBridge();
  }

  private prepareContent(): HTMLElement {
    this.detachFrameBridge();
    this.contentEl.empty();
    this.contentEl.addClass("obuchator-plugin-view");
    return this.contentEl;
  }

  private renderLoading(): void {
    const content = this.prepareContent();
    const state = content.createDiv({ cls: "obuchator-state obuchator-state--loading" });
    state.createDiv({ cls: "obuchator-mark", text: "О" });
    state.createDiv({ cls: "obuchator-loader" });
    state.createEl("p", { text: "Подключаем ваше хранилище…" });
  }

  private renderApp(): void {
    const content = this.prepareContent();
    const iframe = content.createEl("iframe", {
      cls: "obuchator-frame",
      attr: {
        title: "Obuchator",
        allow: "microphone; clipboard-read; clipboard-write",
        referrerpolicy: "no-referrer",
      },
    });
    iframe.src = createAppUrl(this.plugin.settings.serverUrl, this.plugin.activeRoute);
    const expectedOrigin = new URL(normalizeServerUrl(this.plugin.settings.serverUrl)).origin;
    this.messageHandler = (event) => {
      if (event.source !== iframe.contentWindow || event.origin !== expectedOrigin) return;
      void this.plugin.openSource(event.data);
    };
    window.addEventListener("message", this.messageHandler);
  }

  private renderError(message: string): void {
    const content = this.prepareContent();
    const state = content.createDiv({ cls: "obuchator-state obuchator-state--error" });
    state.createDiv({ cls: "obuchator-mark", text: "О" });
    state.createEl("h2", { text: "Obuchator пока не отвечает" });
    state.createEl("p", { cls: "obuchator-error-message", text: message });
    state.createEl("code", { text: normalizeServerUrlSafely(this.plugin.settings.serverUrl) });

    const hint = state.createDiv({ cls: "obuchator-hint" });
    hint.createSpan({ text: "1" });
    hint.createEl("p", { text: "Запустите приложение командой npm run dev" });

    const actions = state.createDiv({ cls: "obuchator-actions" });
    const retry = actions.createEl("button", { cls: "mod-cta", text: "Повторить" });
    retry.addEventListener("click", () => void this.render());
    const browser = actions.createEl("button", { text: "Открыть в браузере" });
    browser.addEventListener("click", () => {
      window.open(createAppUrl(this.plugin.settings.serverUrl), "_blank", "noopener,noreferrer");
    });
  }

  private detachFrameBridge(): void {
    if (this.messageHandler) window.removeEventListener("message", this.messageHandler);
    this.messageHandler = null;
  }
}

function normalizeServerUrlSafely(value: string): string {
  try {
    return normalizeServerUrl(value);
  } catch {
    return value || DEFAULT_SERVER_URL;
  }
}

export default class ObuchatorPlugin extends Plugin {
  settings: ObuchatorSettings = { ...DEFAULT_SETTINGS };
  activeRoute = "/";
  private scanTimer: number | null = null;
  private scanInFlight = false;
  private scanQueued = false;
  private lastScanErrorAt = 0;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.registerView(VIEW_TYPE, (leaf) => new ObuchatorView(leaf, this));

    this.addRibbonIcon("graduation-cap", "Открыть приложение", () => {
      void this.openRoute("/");
    });
    this.addCommand({
      id: "open-application",
      name: "Открыть приложение",
      callback: () => void this.openRoute("/"),
    });
    this.addCommand({
      id: "start-study-session",
      name: "Начать учебную сессию",
      callback: () => void this.openRoute("/study?minutes=20"),
    });
    this.addCommand({
      id: "start-quick-study-session",
      name: "Начать быструю сессию на 10 минут",
      callback: () => void this.openRoute("/study?minutes=10&restart=1"),
    });
    this.addCommand({
      id: "open-review",
      name: "Открыть повторение",
      callback: () => void this.openRoute("/review"),
    });
    this.addCommand({
      id: "open-insights",
      name: "Открыть личный учебный отчёт",
      callback: () => void this.openRoute("/insights"),
    });
    this.addCommand({
      id: "sync-vault",
      name: "Синхронизировать текущее хранилище",
      callback: () => void this.syncNow(true),
    });
    this.addSettingTab(new ObuchatorSettingTab(this));
    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!(file instanceof TFile) || file.extension !== "md") return;
        menu.addItem((item) => item
          .setTitle("Открыть заметку в учебном приложении")
          .setIcon("graduation-cap")
          .onClick(() => void this.openRoute(`/vault?path=${encodeURIComponent(file.path)}`)));
      })
    );

    this.app.workspace.onLayoutReady(() => {
      this.registerVaultEvents();
      if (this.settings.syncVaultOnOpen) {
        void this.connectVault(false).catch(() => undefined);
      }
    });
  }

  onunload(): void {
    if (this.scanTimer !== null) window.clearTimeout(this.scanTimer);
  }

  async activateView(): Promise<void> {
    let leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) {
      leaf = this.app.workspace.getLeaf("tab");
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
    }
    await this.app.workspace.revealLeaf(leaf);
  }

  async openRoute(route: string): Promise<void> {
    this.activeRoute = route;
    await this.activateView();
    await this.refreshViews();
  }

  async openSource(value: unknown): Promise<void> {
    if (!value || typeof value !== "object") return;
    const message = value as Partial<OpenSourceMessage>;
    if (message.type !== "obuchator:open-source" || typeof message.notePath !== "string") return;
    const notePath = message.notePath.replace(/\\/g, "/").replace(/^\/+/, "");
    if (!notePath.endsWith(".md") || notePath.split("/").includes("..")) return;
    const file = this.app.vault.getAbstractFileByPath(notePath);
    if (!(file instanceof TFile)) {
      new Notice(`Obuchator: заметка «${notePath}» не найдена.`);
      return;
    }

    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.openFile(file);
    await this.app.workspace.revealLeaf(leaf);
    if (!(leaf.view instanceof MarkdownView)) return;

    const editor = leaf.view.editor;
    const content = editor.getValue();
    const quote = typeof message.sourceQuote === "string" ? message.sourceQuote : "";
    let start = Number.isInteger(message.sourceStart) ? message.sourceStart as number : -1;
    let end = Number.isInteger(message.sourceEnd) ? message.sourceEnd as number : -1;
    if (!quote || content.slice(start, end) !== quote) {
      start = quote ? content.indexOf(quote) : -1;
      end = start >= 0 ? start + quote.length : -1;
    }
    if (start < 0 || end < start) return;
    const from = editor.offsetToPos(start);
    const to = editor.offsetToPos(end);
    editor.setSelection(from, to);
    editor.scrollIntoView({ from, to }, true);
  }

  async ensureReady(): Promise<void> {
    await this.checkConnection();
    if (this.settings.syncVaultOnOpen) await this.connectVault(false);
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  async refreshViews(): Promise<void> {
    const views = this.app.workspace
      .getLeavesOfType(VIEW_TYPE)
      .map((leaf) => leaf.view)
      .filter((view): view is ObuchatorView => view instanceof ObuchatorView);
    await Promise.all(views.map((view) => view.render()));
  }

  async checkConnection(): Promise<void> {
    const response = await requestUrl({
      url: createBridgeUrl(this.settings.serverUrl),
      method: "GET",
      headers: { [BRIDGE_HEADER]: BRIDGE_HEADER_VALUE },
      throw: false,
    });
    if (response.status < 200 || response.status >= 300) throw new Error(responseError(response));
  }

  async connectVault(scan: boolean): Promise<BridgeResponse> {
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) {
      throw new Error("Плагин Obuchator работает только в настольной версии Obsidian.");
    }

    const response = await requestUrl({
      url: createBridgeUrl(this.settings.serverUrl),
      method: "POST",
      contentType: "application/json",
      headers: { [BRIDGE_HEADER]: BRIDGE_HEADER_VALUE },
      body: JSON.stringify({
        action: scan ? "scan" : "connect",
        vaultPath: adapter.getBasePath(),
      }),
      throw: false,
    });
    if (response.status < 200 || response.status >= 300) throw new Error(responseError(response));
    return response.json as BridgeResponse;
  }

  private async loadSettings(): Promise<void> {
    const stored = (await this.loadData()) as Partial<ObuchatorSettings> | null;
    this.settings = { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
  }

  private registerVaultEvents(): void {
    const schedule = () => this.scheduleScan();
    this.registerEvent(this.app.vault.on("create", schedule));
    this.registerEvent(this.app.vault.on("modify", schedule));
    this.registerEvent(this.app.vault.on("delete", schedule));
    this.registerEvent(this.app.vault.on("rename", schedule));
  }

  private scheduleScan(): void {
    if (!this.settings.autoScan) return;
    if (this.scanInFlight) {
      this.scanQueued = true;
      return;
    }
    if (this.scanTimer !== null) window.clearTimeout(this.scanTimer);
    this.scanTimer = window.setTimeout(() => {
      this.scanTimer = null;
      void this.runScheduledScan();
    }, SCAN_DELAY_MS);
  }

  private async runScheduledScan(): Promise<void> {
    this.scanInFlight = true;
    try {
      await this.connectVault(true);
    } catch (error) {
      const now = Date.now();
      if (now - this.lastScanErrorAt >= ERROR_NOTICE_COOLDOWN_MS) {
        const message = error instanceof Error ? error.message : "Не удалось обновить конспекты.";
        new Notice(`Obuchator: ${message}`, 7_000);
        this.lastScanErrorAt = now;
      }
    } finally {
      this.scanInFlight = false;
      if (this.scanQueued) {
        this.scanQueued = false;
        this.scheduleScan();
      }
    }
  }

  private async syncNow(showNotice: boolean): Promise<void> {
    try {
      const result = await this.connectVault(true);
      if (showNotice) {
        const scanned = result.scan?.scanned ?? 0;
        new Notice(`Obuchator: синхронизировано заметок — ${scanned}.`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Не удалось синхронизировать vault.";
      new Notice(`Obuchator: ${message}`, 7_000);
    }
  }
}

class ObuchatorSettingTab extends PluginSettingTab {
  constructor(private readonly plugin: ObuchatorPlugin) {
    super(plugin.app, plugin);
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        name: "Адрес приложения",
        desc: "Адрес запущенного приложения.",
        control: {
          type: "text",
          key: "serverUrl",
          placeholder: DEFAULT_SERVER_URL,
        },
      },
      {
        name: "Подключать vault при открытии",
        desc: "Obuchator автоматически добавит текущее хранилище, сохранив остальные.",
        control: {
          type: "toggle",
          key: "syncVaultOnOpen",
        },
      },
      {
        name: "Автообновление конспектов",
        desc: "Индекс обновится через две секунды после изменения, переименования или удаления заметки.",
        control: {
          type: "toggle",
          key: "autoScan",
        },
      },
      {
        name: "Проверка подключения",
        desc: "Подключить текущий vault и сразу обновить его заметки.",
        render: (setting) => {
          setting.addButton((button) =>
            button
              .setButtonText("Проверить и синхронизировать")
              .setCta()
              .onClick(async () => {
                button.setDisabled(true).setButtonText("Подключаем…");
                try {
                  const result = await this.plugin.connectVault(true);
                  new Notice(`Obuchator подключён. Заметок: ${result.scan?.scanned ?? 0}.`);
                  await this.plugin.refreshViews();
                } catch (error) {
                  const message = error instanceof Error ? error.message : "Не удалось подключиться.";
                  new Notice(`Obuchator: ${message}`, 7_000);
                } finally {
                  button.setDisabled(false).setButtonText("Проверить и синхронизировать");
                }
              })
          );
        },
      },
      {
        name: "Открыть приложение",
        desc: "Открыть учебное пространство Obuchator в новой вкладке.",
        render: (setting) => {
          setting.addButton((button) =>
            button.setButtonText("Открыть приложение").onClick(() => void this.plugin.openRoute("/"))
          );
        },
      },
    ];
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass("obuchator-settings");
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: "Учитесь по своим заметкам, не выходя из Obsidian.",
    });

    new Setting(containerEl)
      .setName("Адрес приложения")
      .setDesc("Адрес запущенного приложения.")
      .addText((text) =>
        text
          .setPlaceholder(DEFAULT_SERVER_URL)
          .setValue(this.plugin.settings.serverUrl)
          .onChange(async (value) => {
            this.plugin.settings.serverUrl = value.trim();
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Подключать vault при открытии")
      .setDesc("Obuchator автоматически добавит текущее хранилище, сохранив остальные.")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.syncVaultOnOpen).onChange(async (value) => {
          this.plugin.settings.syncVaultOnOpen = value;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Автообновление конспектов")
      .setDesc("Индекс обновится через две секунды после изменений, переименования или удаления заметки.")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.autoScan).onChange(async (value) => {
          this.plugin.settings.autoScan = value;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Проверка подключения")
      .setDesc("Подключить текущий vault и сразу обновить его заметки.")
      .addButton((button) =>
        button
          .setButtonText("Проверить и синхронизировать")
          .setCta()
          .onClick(async () => {
            button.setDisabled(true).setButtonText("Подключаем…");
            try {
              const result = await this.plugin.connectVault(true);
              new Notice(`Obuchator подключён. Заметок: ${result.scan?.scanned ?? 0}.`);
              await this.plugin.refreshViews();
            } catch (error) {
              const message = error instanceof Error ? error.message : "Не удалось подключиться.";
              new Notice(`Obuchator: ${message}`, 7_000);
            } finally {
              button.setDisabled(false).setButtonText("Проверить и синхронизировать");
            }
          })
      );

    new Setting(containerEl).addButton((button) =>
      button.setButtonText("Открыть приложение").onClick(() => void this.plugin.openRoute("/"))
    );
  }
}
