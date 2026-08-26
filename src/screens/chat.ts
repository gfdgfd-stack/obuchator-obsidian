import type { ChatMessage } from "../types";
import {
  createButton,
  createIcon,
  errorMessage,
  renderEmpty,
  renderError,
  renderLoading,
  renderMarkdown,
  renderScreenHeader,
  withPendingButton,
} from "../ui";
import type { NativeScreen, ScreenEnvironment } from "./screen";

export class ChatScreen implements NativeScreen {
  private container: HTMLElement | null = null;
  private messages: ChatMessage[] = [];
  private draft = "";
  private error = "";

  constructor(private readonly environment: ScreenEnvironment) {}

  async render(container: HTMLElement): Promise<void> {
    this.container = container;
    renderLoading(container, "Загружаю диалог…");
    try {
      const { messages } = await this.environment.client.chatMessages();
      this.messages = messages;
      await this.draw(container);
    } catch (error) {
      renderError(container, error, () => this.render(container));
    }
  }

  private async draw(container: HTMLElement): Promise<void> {
    container.empty();
    renderScreenHeader(
      container,
      "AI-ассистент",
      "Диалог использует индекс локальных заметок и настройки AI из Obuchator.",
      (actions) => {
        if (this.messages.length === 0) return;
        createButton(actions, "Очистить диалог", async () => {
          await this.environment.client.clearChat();
          this.messages = [];
          await this.draw(container);
        }, { icon: "trash-2", tone: "quiet" });
      },
    );

    const chat = container.createEl("section", { cls: "obuchator-native-chat" });
    const messages = chat.createDiv({ cls: "obuchator-native-messages", attr: { "aria-live": "polite" } });
    if (this.messages.length === 0) {
      const empty = renderEmpty(
        messages,
        "Начни с материала",
        "Попроси объяснить тему, найти связь между заметками или составить план повторения.",
        "messages-square",
      );
      const prompts = empty.createDiv({ cls: "obuchator-native-prompt-list" });
      for (const prompt of [
        "Что мне лучше повторить сегодня?",
        "Объясни самую слабую тему простыми словами",
        "Свяжи последние изменённые заметки",
      ]) {
        createButton(prompts, prompt, () => {
          this.draft = prompt;
          return this.draw(container);
        }, { tone: "quiet" });
      }
    } else {
      for (const message of this.messages) {
        const bubble = messages.createEl("article", {
          cls: `obuchator-native-message obuchator-native-message--${message.role}`,
        });
        const meta = bubble.createDiv({ cls: "obuchator-native-message-meta" });
        createIcon(meta, message.role === "assistant" ? "sparkles" : "user");
        meta.createSpan({ text: message.role === "assistant" ? "Obuchator" : "Вы" });
        if (message.role === "assistant") {
          await renderMarkdown(this.environment.app, this.environment.component, bubble, message.content);
        } else {
          bubble.createEl("p", { text: message.content });
        }
      }
    }

    if (this.error) {
      const alert = chat.createDiv({ cls: "obuchator-native-alert obuchator-native-alert--danger" });
      createIcon(alert, "circle-alert");
      alert.createSpan({ text: this.error });
    }

    const composer = chat.createEl("form", { cls: "obuchator-native-composer" });
    const textarea = composer.createEl("textarea", {
      attr: {
        rows: "3",
        placeholder: "Спросить по своим материалам…",
        "aria-label": "Сообщение ассистенту",
      },
    });
    textarea.value = this.draft;
    const footer = composer.createDiv({ cls: "obuchator-native-composer-footer" });
    footer.createEl("small", { text: "Ответ может использовать внешнего провайдера модели, настроенного в companion-приложении." });
    const send = createButton(footer, "Отправить", async () => {
      await this.send(send, textarea);
    }, { icon: "send", tone: "primary" });
    const updateSendState = (): void => {
      this.draft = textarea.value;
      send.disabled = !this.draft.trim();
    };
    textarea.addEventListener("input", updateSendState);
    updateSendState();
    composer.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.send(send, textarea);
    });
  }

  private async send(button: HTMLButtonElement, textarea: HTMLTextAreaElement): Promise<void> {
    const question = textarea.value.trim();
    if (!question || button.disabled) return;
    this.error = "";
    this.draft = question;
    const userMessage: ChatMessage = {
      id: `local-${Date.now()}`,
      role: "user",
      content: question,
      createdAt: Date.now(),
    };
    this.messages.push(userMessage);
    textarea.value = "";
    try {
      const result = await withPendingButton(button, "Думаю…", () => this.environment.client.sendChat(question));
      this.messages.push({
        id: result.messageId,
        role: "assistant",
        content: result.answer,
        createdAt: Date.now(),
      });
      this.draft = "";
    } catch (error) {
      this.error = errorMessage(error);
      this.draft = question;
    }
    if (this.container) await this.draw(this.container);
  }
}
