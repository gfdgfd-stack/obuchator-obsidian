import { ItemView, type WorkspaceLeaf } from "obsidian";
import type { ObuchatorClient } from "./client";
import { ChatScreen } from "./screens/chat";
import { DashboardScreen } from "./screens/dashboard";
import { ProgressScreen } from "./screens/progress";
import { QuizScreen } from "./screens/quiz";
import { ReviewScreen } from "./screens/review";
import type { NativeScreen, ScreenEnvironment } from "./screens/screen";
import { VaultScreen } from "./screens/vault";
import type { BridgeResponse, ScreenId } from "./types";
import { createButton, createIcon, errorMessage } from "./ui";

export const VIEW_TYPE = "obuchator-view";

interface NativePluginBridge {
  client: ObuchatorClient;
  ensureReady(): Promise<void>;
  syncVault(showNotice: boolean): Promise<BridgeResponse>;
  openNote(path: string, quote?: string, start?: number, end?: number): Promise<void>;
}

const NAVIGATION: Array<{ id: ScreenId; label: string; icon: string }> = [
  { id: "home", label: "Обзор", icon: "layout-dashboard" },
  { id: "vault", label: "Vault", icon: "notebook-text" },
  { id: "quiz", label: "Тест", icon: "list-checks" },
  { id: "review", label: "Повторение", icon: "brain" },
  { id: "chat", label: "Ассистент", icon: "messages-square" },
  { id: "progress", label: "Прогресс", icon: "chart-no-axes-combined" },
];

export class ObuchatorNativeView extends ItemView {
  private screen: ScreenId = "home";
  private readonly screens: Record<ScreenId, NativeScreen>;
  private renderId = 0;

  constructor(leaf: WorkspaceLeaf, private readonly plugin: NativePluginBridge) {
    super(leaf);
    this.navigation = false;
    const environment: ScreenEnvironment = {
      app: this.app,
      component: this,
      client: plugin.client,
      navigate: (screen) => this.openScreen(screen),
      refresh: () => this.render(),
      openNote: (path, quote, start, end) => plugin.openNote(path, quote, start, end),
      syncVault: (showNotice) => plugin.syncVault(showNotice),
    };
    this.screens = {
      home: new DashboardScreen(environment),
      vault: new VaultScreen(environment),
      quiz: new QuizScreen(environment),
      review: new ReviewScreen(environment),
      chat: new ChatScreen(environment),
      progress: new ProgressScreen(environment),
    };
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
    this.addAction("refresh-cw", "Обновить экран", () => void this.render());
    this.addAction("folder-sync", "Синхронизировать vault", () => void this.syncAndRefresh());
    await this.render();
  }

  async openScreen(screen: ScreenId): Promise<void> {
    this.screen = screen;
    await this.render();
  }

  async render(): Promise<void> {
    const renderId = ++this.renderId;
    this.renderConnecting();
    try {
      await this.plugin.ensureReady();
      if (renderId !== this.renderId) return;
      const content = this.renderShell();
      await this.screens[this.screen].render(content);
    } catch (error) {
      if (renderId !== this.renderId) return;
      this.renderOffline(error);
    }
  }

  private renderConnecting(): void {
    this.contentEl.empty();
    this.contentEl.addClass("obuchator-native-root");
    const state = this.contentEl.createDiv({ cls: "obuchator-native-boot" });
    state.createDiv({ cls: "obuchator-native-brand-mark", text: "О" });
    state.createDiv({ cls: "obuchator-native-loader" });
    state.createEl("p", { text: "Подключаю локальное учебное ядро…" });
  }

  private renderShell(): HTMLElement {
    this.contentEl.empty();
    this.contentEl.addClass("obuchator-native-root");
    const shell = this.contentEl.createDiv({ cls: "obuchator-native-shell" });
    const topbar = shell.createEl("header", { cls: "obuchator-native-topbar" });
    const brand = topbar.createDiv({ cls: "obuchator-native-brand" });
    brand.createDiv({ cls: "obuchator-native-brand-mark", text: "О" });
    const brandCopy = brand.createDiv();
    brandCopy.createEl("strong", { text: "Obuchator" });
    brandCopy.createEl("small", { text: "Учебный пульт" });
    const status = topbar.createDiv({ cls: "obuchator-native-connection" });
    status.createSpan({ cls: "obuchator-native-status-dot" });
    status.createSpan({ text: "Локальное ядро подключено" });

    const navigation = shell.createEl("nav", {
      cls: "obuchator-native-nav",
      attr: { "aria-label": "Разделы учебного пульта" },
    });
    for (const item of NAVIGATION) {
      const button = navigation.createEl("button", {
        cls: `obuchator-native-nav-item${item.id === this.screen ? " is-active" : ""}`,
        attr: { type: "button", "aria-current": item.id === this.screen ? "page" : "false" },
      });
      createIcon(button, item.icon);
      button.createSpan({ text: item.label });
      button.addEventListener("click", () => void this.openScreen(item.id));
    }
    return shell.createEl("main", { cls: "obuchator-native-content" });
  }

  private renderOffline(error: unknown): void {
    this.contentEl.empty();
    this.contentEl.addClass("obuchator-native-root");
    const state = this.contentEl.createDiv({ cls: "obuchator-native-offline" });
    state.createDiv({ cls: "obuchator-native-brand-mark", text: "О" });
    createIcon(state, "unplug");
    state.createEl("h2", { text: "Учебное ядро не отвечает" });
    state.createEl("p", { text: errorMessage(error) });
    state.createEl("p", {
      cls: "obuchator-native-offline-hint",
      text: "Запусти локальное приложение на компьютере и проверь адрес сервиса в настройках плагина.",
    });
    createButton(state, "Проверить снова", () => this.render(), {
      icon: "refresh-cw",
      tone: "primary",
    });
  }

  private async syncAndRefresh(): Promise<void> {
    await this.plugin.syncVault(true);
    await this.render();
  }
}
