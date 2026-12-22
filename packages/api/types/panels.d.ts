import type { Disposable } from "./common.js";

export interface Panel extends Disposable {
  readonly signal: AbortSignal;
  close(): void;
  focus(): void;
  setTitle(title: string): void;
  onKeyDown(callback: (event: KeyboardEvent) => void): Disposable;
}
export interface PanelUI {
  openPanel(
    title: string,
    mount: (el: HTMLElement, panel: Panel) => Disposable,
    options?: {
      /** Anchor to an active block on desktop; fall back to a centered dialog. */
      blockId?: string;
      width?: number;
      sheet?: boolean;
    },
  ): Panel;
  /** Close the host panel or mobile sheet containing a plugin mount. */
  dismiss(element: HTMLElement): boolean;
  notify(message: string): void;
  confirm(message: string): Promise<boolean>;
  input(label: string, initial?: string): Promise<string | null>;
  quickPick(options: string[]): Promise<string | undefined>;
}
