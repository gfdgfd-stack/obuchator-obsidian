export const DEFAULT_SERVER_URL = "http://127.0.0.1:3100";

export function normalizeServerUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error("Укажите адрес приложения Obuchator.");

  const candidate = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  const url = new URL(candidate);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Адрес Obuchator должен начинаться с http:// или https://.");
  }

  url.hash = "";
  url.search = "";
  url.pathname = url.pathname.replace(/\/+$/, "");
  return url.toString().replace(/\/$/, "");
}

export function createBridgeUrl(serverUrl: string): string {
  return new URL("api/obsidian/bridge", `${normalizeServerUrl(serverUrl)}/`).toString();
}

export function createAppUrl(serverUrl: string, route = "/"): string {
  const url = new URL(route, `${normalizeServerUrl(serverUrl)}/`);
  url.searchParams.set("embed", "obsidian");
  return url.toString();
}
