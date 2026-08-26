import type { ObuchatorClient } from "../client";
import type { ScreenHost } from "../types";

export interface ScreenEnvironment extends ScreenHost {
  client: ObuchatorClient;
}

export interface NativeScreen {
  render(container: HTMLElement): Promise<void>;
}
