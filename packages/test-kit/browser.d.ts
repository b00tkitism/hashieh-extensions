import type {
  Browser,
  BrowserContextOptions,
  Locator,
  Page,
} from "playwright-core";

export type PointerKind = "mouse" | "touch" | "pen";

export interface BrowserProfile extends BrowserContextOptions {
  /** What `pointer` uses without a `type`. */
  input?: PointerKind;
}

export declare const profiles: Readonly<
  Record<"desktop" | "phone" | "tablet", BrowserProfile>
>;

/** One stroke in CSS pixels of the page, or of the element `on`. */
export interface Stroke {
  type?: PointerKind;
  points: [x: number, y: number][];
  /** From 0 to 1. The default is 0.5. A mouse reports 0.5 while pressed. */
  pressure?: number;
  /** `cancel` needs a touch. `none` leaves the pointer pressed. */
  end?: "up" | "cancel" | "none";
  on?: Locator;
}

export interface TestBrowser extends AsyncDisposable {
  browser: Browser;
  page: Page;
  pointer(stroke: Stroke): Promise<void>;
  close(): Promise<void>;
}

/** Trusted input from a mouse, finger or pen, as from a person. */
export declare function pointer(page: Page, stroke: Stroke): Promise<void>;

/**
 * A Chromium page as one of `profiles`, for a page of your own or a running
 * AFFiNE. Needs `playwright-core` 1.58 and Chromium, from `CHROME_BIN`,
 * `executablePath` or `npx playwright-core install chromium`.
 */
export declare function openBrowser(
  options?: BrowserContextOptions & {
    profile?: keyof typeof profiles | BrowserProfile;
    executablePath?: string;
  },
): Promise<TestBrowser>;
