import { MarkdownRenderer, setIcon, type App, type Component } from "obsidian";

export type ButtonTone = "primary" | "secondary" | "quiet" | "danger";

export function createIcon(container: HTMLElement, icon: string, className = ""): HTMLElement {
  const element = container.createSpan({ cls: `obuchator-native-icon ${className}`.trim() });
  setIcon(element, icon);
  return element;
}

export function createButton(
  container: HTMLElement,
  label: string,
  onClick: () => void | Promise<void>,
  options: { icon?: string; tone?: ButtonTone; className?: string } = {},
): HTMLButtonElement {
  const tone = options.tone ?? "secondary";
  const button = container.createEl("button", {
    cls: `obuchator-native-button obuchator-native-button--${tone} ${options.className ?? ""}`.trim(),
    attr: { type: "button" },
  });
  if (options.icon) createIcon(button, options.icon);
  button.createSpan({ text: label });
  button.addEventListener("click", () => void onClick());
  return button;
}

export async function withPendingButton<T>(
  button: HTMLButtonElement,
  pendingLabel: string,
  action: () => Promise<T>,
): Promise<T> {
  const original = button.textContent ?? "";
  button.disabled = true;
  button.setText(pendingLabel);
  try {
    return await action();
  } finally {
    button.disabled = false;
    button.setText(original);
  }
}

export function renderScreenHeader(
  container: HTMLElement,
  title: string,
  description: string,
  actions?: (element: HTMLElement) => void,
): HTMLElement {
  const header = container.createEl("header", { cls: "obuchator-native-screen-header" });
  const copy = header.createDiv({ cls: "obuchator-native-screen-copy" });
  copy.createEl("h1", { text: title });
  copy.createEl("p", { text: description });
  if (actions) {
    const actionContainer = header.createDiv({ cls: "obuchator-native-screen-actions" });
    actions(actionContainer);
  }
  return header;
}

export function renderLoading(container: HTMLElement, message = "Читаю учебное состояние…"): void {
  container.empty();
  const state = container.createDiv({ cls: "obuchator-native-state" });
  state.createDiv({ cls: "obuchator-native-loader", attr: { "aria-hidden": "true" } });
  state.createEl("p", { text: message });
}

export function renderError(
  container: HTMLElement,
  error: unknown,
  retry: () => void | Promise<void>,
): void {
  container.empty();
  const state = container.createDiv({ cls: "obuchator-native-state obuchator-native-state--error" });
  createIcon(state, "circle-alert");
  state.createEl("h2", { text: "Не удалось загрузить данные" });
  state.createEl("p", { text: errorMessage(error) });
  createButton(state, "Повторить", retry, { icon: "refresh-cw", tone: "primary" });
}

export function renderEmpty(
  container: HTMLElement,
  title: string,
  description: string,
  icon = "circle-check",
): HTMLElement {
  const state = container.createDiv({ cls: "obuchator-native-empty" });
  createIcon(state, icon);
  state.createEl("h3", { text: title });
  state.createEl("p", { text: description });
  return state;
}

export async function renderMarkdown(
  app: App,
  component: Component,
  container: HTMLElement,
  markdown: string,
  sourcePath = "",
): Promise<void> {
  const target = container.createDiv({ cls: "obuchator-native-markdown markdown-rendered" });
  await MarkdownRenderer.render(app, markdown, target, sourcePath, component);
}

export function createProgress(container: HTMLElement, value: number, max: number, label: string): HTMLElement {
  const wrapper = container.createDiv({ cls: "obuchator-native-progress" });
  const copy = wrapper.createDiv({ cls: "obuchator-native-progress-copy" });
  copy.createSpan({ text: label });
  copy.createSpan({ text: `${Math.round(value)} / ${Math.round(max)}` });
  wrapper.createEl("progress", {
    attr: {
      value: String(Math.max(0, Math.min(value, max))),
      max: String(Math.max(1, max)),
    },
  });
  return wrapper;
}

export function createMetric(container: HTMLElement, label: string, value: string, detail: string): HTMLElement {
  const metric = container.createDiv({ cls: "obuchator-native-metric" });
  metric.createDiv({ cls: "obuchator-native-metric-label", text: label });
  metric.createDiv({ cls: "obuchator-native-metric-value", text: value });
  metric.createEl("p", { text: detail });
  return metric;
}

export function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString("ru-RU", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Неизвестная ошибка.";
}

export function noteTitleFromPath(path: string): string {
  return (path.split("/").pop() ?? path).replace(/\.md$/i, "");
}

export function normalizeSearch(value: string): string {
  return value.trim().toLocaleLowerCase("ru-RU");
}
