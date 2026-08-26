import {
  FileSystemAdapter,
  MarkdownView,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  type SettingDefinitionItem,
  TFile,
} from "obsidian";
import { ObuchatorClient } from "./src/client";
import { normalizeSourcePath } from "./src/domain";
import type { BridgeResponse, ObuchatorSettings, ScreenId } from "./src/types";
import { ObuchatorNativeView, VIEW_TYPE } from "./src/view";
import { DEFAULT_SERVER_URL, normalizeServerUrl } from "./url";

const SCAN_DELAY_MS = 2_000;
const ERROR_NOTICE_COOLDOWN_MS = 60_000;

const DEFAULT_SETTINGS: ObuchatorSettings = {
  serverUrl: DEFAULT_SERVER_URL,
  syncVaultOnOpen: true,
  autoScan: true,
};

export default class ObuchatorPlugin extends Plugin {
  settings: ObuchatorSettings = { ...DEFAULT_SETTINGS };
  readonly client = new ObuchatorClient(() => this.settings.serverUrl);
  private scanTimer: number | null = null;
  private scanInFlight = false;
  private scanQueued = false;
  private lastScanErrorAt = 0;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.registerView(VIEW_TYPE, (leaf) => new ObuchatorNativeView(leaf, this));
    this.addRibbonIcon("graduation-cap", "Открыть учебный пульт", () => void this.openScreen("home"));
    this.addCommand({
      id: "open-workspace",
      name: "Открыть учебный пульт",
      callback: () => void this.openScreen("home"),
    });
    this.addCommand({
      id: "open-vault",
      name: "Открыть учебный vault",
      callback: () => void this.openScreen("vault"),
    });
    this.addCommand({
      id: "start-quiz",
      name: "Начать тест",
      callback: () => void this.openScreen("quiz"),
    });
    this.addCommand({
      id: "start-review",
      name: "Начать повторение",
      callback: () => void this.openScreen("review"),
    });
    this.addCommand({
      id: "open-assistant",
      name: "Открыть учебного ассистента",
      callback: () => void this.openScreen("chat"),
    });
    this.addCommand({
      id: "open-progress",
      name: "Открыть прогресс",
      callback: () => void this.openScreen("progress"),
    });
    this.addCommand({
      id: "sync-vault",
      name: "Синхронизировать текущий vault",
      callback: () => void this.syncVault(true),
    });
    this.addSettingTab(new ObuchatorSettingTab(this));
    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!(file instanceof TFile) || file.extension !== "md") return;
        menu.addItem((item) => item
          .setTitle("Открыть в учебном vault")
          .setIcon("graduation-cap")
          .onClick(async () => {
            await this.openScreen("vault");
          }));
      }),
    );

    this.app.workspace.onLayoutReady(() => {
      this.registerVaultEvents();
      if (this.settings.syncVaultOnOpen) void this.connectVault(false).catch(() => undefined);
    });
  }

  onunload(): void {
    if (this.scanTimer !== null) window.clearTimeout(this.scanTimer);
  }

  async ensureReady(): Promise<void> {
    await this.client.checkConnection();
    if (this.settings.syncVaultOnOpen) await this.connectVault(false);
  }

  async openScreen(screen: ScreenId): Promise<void> {
    let leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) {
      leaf = this.app.workspace.getLeaf("tab");
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
    }
    await this.app.workspace.revealLeaf(leaf);
    if (leaf.view instanceof ObuchatorNativeView) await leaf.view.openScreen(screen);
  }

  async openNote(path: string, quote = "", sourceStart?: number, sourceEnd?: number): Promise<void> {
    const notePath = normalizeSourcePath(path);
    if (!notePath) {
      new Notice("Obuchator: исходная заметка не найдена в текущем vault.");
      return;
    }
    const file = this.app.vault.getAbstractFileByPath(notePath);
    if (!(file instanceof TFile)) {
      new Notice(`Obuchator: заметка «${notePath}» не найдена.`);
      return;
    }
    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.openFile(file);
    await this.app.workspace.revealLeaf(leaf);
    if (!(leaf.view instanceof MarkdownView) || !quote) return;

    const editor = leaf.view.editor;
    const content = editor.getValue();
    let start = Number.isInteger(sourceStart) ? sourceStart as number : -1;
    let end = Number.isInteger(sourceEnd) ? sourceEnd as number : -1;
    if (content.slice(start, end) !== quote) {
      start = content.indexOf(quote);
      end = start >= 0 ? start + quote.length : -1;
    }
    if (start < 0 || end < start) return;
    const from = editor.offsetToPos(start);
    const to = editor.offsetToPos(end);
    editor.setSelection(from, to);
    editor.scrollIntoView({ from, to }, true);
  }

  async connectVault(scan: boolean): Promise<BridgeResponse> {
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) {
      throw new Error("Obuchator поддерживает только настольную версию Obsidian.");
    }
    return this.client.connectVault(adapter.getBasePath(), scan);
  }

  async syncVault(showNotice: boolean): Promise<BridgeResponse> {
    try {
      const result = await this.connectVault(true);
      if (showNotice) {
        const scan = result.scan;
        const details = scan
          ? `${scan.scanned} заметок · +${scan.created} · Δ${scan.edited} · −${scan.removed}`
          : "vault подключён";
        new Notice(`Obuchator: ${details}.`);
      }
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Не удалось синхронизировать vault.";
      if (showNotice) new Notice(`Obuchator: ${message}`, 7_000);
      throw error;
    }
  }

  async refreshViews(): Promise<void> {
    const views = this.app.workspace
      .getLeavesOfType(VIEW_TYPE)
      .map((leaf) => leaf.view)
      .filter((view): view is ObuchatorNativeView => view instanceof ObuchatorNativeView);
    await Promise.all(views.map((view) => view.render()));
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  private async loadSettings(): Promise<void> {
    const stored = (await this.loadData()) as Partial<ObuchatorSettings> | null;
    this.settings = { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
  }

  private registerVaultEvents(): void {
    const schedule = (): void => this.scheduleScan();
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
      await this.refreshViews();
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
}

class ObuchatorSettingTab extends PluginSettingTab {
  constructor(private readonly plugin: ObuchatorPlugin) {
    super(plugin.app, plugin);
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        name: "Адрес локального сервиса",
        desc: "По умолчанию сервис запускается на этом компьютере и не передаёт запросы в сеть.",
        control: {
          type: "text",
          key: "serverUrl",
          placeholder: DEFAULT_SERVER_URL,
          validate: (value) => {
            try {
              normalizeServerUrl(value);
              return undefined;
            } catch {
              return "Введите адрес вида http://127.0.0.1:3100.";
            }
          },
        },
      },
      {
        name: "Подключать vault при открытии",
        desc: "Добавляет текущий vault к учебным источникам, не удаляя другие источники.",
        control: { type: "toggle", key: "syncVaultOnOpen" },
      },
      {
        name: "Автоматически обновлять индекс",
        desc: "Повторно индексирует материалы через две секунды после изменения Markdown-файла.",
        control: { type: "toggle", key: "autoScan" },
      },
      {
        name: "Проверка подключения",
        desc: "Проверяет локальный сервис и синхронизирует текущий vault.",
        render: (setting) => {
          setting.addButton((button) => button
            .setButtonText("Проверить и синхронизировать")
            .setCta()
            .onClick(async () => {
              button.setDisabled(true).setButtonText("Подключаю…");
              try {
                this.plugin.settings.serverUrl = normalizeServerUrl(this.plugin.settings.serverUrl);
                await this.plugin.saveSettings();
                await this.plugin.syncVault(true);
                await this.plugin.refreshViews();
              } catch (error) {
                const message = error instanceof Error ? error.message : "Не удалось подключиться.";
                new Notice(`Obuchator: ${message}`, 7_000);
              } finally {
                button.setDisabled(false).setButtonText("Проверить и синхронизировать");
              }
            }));
        },
      },
      {
        name: "Учебный пульт",
        desc: "Открывает нативный учебный интерфейс в новой вкладке.",
        render: (setting) => {
          setting.addButton((button) => button
            .setButtonText("Открыть")
            .onClick(() => void this.plugin.openScreen("home")));
        },
      },
    ];
  }

  getControlValue(key: string): unknown {
    if (key === "serverUrl" || key === "syncVaultOnOpen" || key === "autoScan") {
      return this.plugin.settings[key];
    }
    return undefined;
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    if (key === "serverUrl" && typeof value === "string") {
      this.plugin.settings.serverUrl = value.trim();
    } else if (key === "syncVaultOnOpen" && typeof value === "boolean") {
      this.plugin.settings.syncVaultOnOpen = value;
    } else if (key === "autoScan" && typeof value === "boolean") {
      this.plugin.settings.autoScan = value;
    } else {
      return;
    }
    await this.plugin.saveSettings();
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass("obuchator-native-settings");
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: "Нативный интерфейс работает внутри Obsidian, а локальный сервис хранит учебную историю, расписание повторений и настройки модели.",
    });

    new Setting(containerEl)
      .setName("Адрес локального сервиса")
      .setDesc("По умолчанию сервис запускается на этом компьютере и не передаёт запросы в сеть.")
      .addText((text) => text
        .setPlaceholder(DEFAULT_SERVER_URL)
        .setValue(this.plugin.settings.serverUrl)
        .onChange(async (value) => {
          this.plugin.settings.serverUrl = value.trim();
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName("Подключать vault при открытии")
      .setDesc("Добавляет текущий vault к учебным источникам, не удаляя другие источники.")
      .addToggle((toggle) => toggle
        .setValue(this.plugin.settings.syncVaultOnOpen)
        .onChange(async (value) => {
          this.plugin.settings.syncVaultOnOpen = value;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName("Автоматически обновлять индекс")
      .setDesc("Повторно индексирует материалы через две секунды после изменения Markdown-файла.")
      .addToggle((toggle) => toggle
        .setValue(this.plugin.settings.autoScan)
        .onChange(async (value) => {
          this.plugin.settings.autoScan = value;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName("Проверка подключения")
      .setDesc("Проверяет локальный сервис и синхронизирует текущий vault.")
      .addButton((button) => button
        .setButtonText("Проверить и синхронизировать")
        .setCta()
        .onClick(async () => {
          button.setDisabled(true).setButtonText("Подключаю…");
          try {
            this.plugin.settings.serverUrl = normalizeServerUrl(this.plugin.settings.serverUrl);
            await this.plugin.saveSettings();
            await this.plugin.syncVault(true);
            await this.plugin.refreshViews();
          } catch (error) {
            const message = error instanceof Error ? error.message : "Не удалось подключиться.";
            new Notice(`Obuchator: ${message}`, 7_000);
          } finally {
            button.setDisabled(false).setButtonText("Проверить и синхронизировать");
          }
        }));

    new Setting(containerEl)
      .setName("Учебный пульт")
      .setDesc("Открывает нативный учебный интерфейс в новой вкладке.")
      .addButton((button) => button
        .setButtonText("Открыть")
        .onClick(() => void this.plugin.openScreen("home")));
  }
}
