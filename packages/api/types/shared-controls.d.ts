import type { Disposable, Workspace } from "./common.js";

export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "danger";
export type ControlBadge = HTMLSpanElement & {
  /** Replace the visible, politely announced text. Keep the current tone when omitted. */
  set(text: string, tone?: BadgeTone): void;
};

export interface ControlChoice {
  readonly id: string;
  readonly label: string;
  readonly detail?: string;
  readonly disabled?: boolean;
}

export interface ControlPickerOptions {
  readonly signal?: AbortSignal;
  readonly disabled?: boolean;
  /** User changes only. A clear action reports null. */
  onChange?(id: string | null): unknown;
}

export type ControlPicker = HTMLDivElement &
  Disposable & {
    readonly signal: AbortSignal;
    /** A choice, member or note ID. Null before selection and after invalidation. */
    readonly value: string | null;
    /** Disable or re-enable interaction. Disabling cancels an open chooser. */
    disabled: boolean;
    /** Resolve the current label again without firing onChange. Null clears. */
    set(id: string | null): Promise<void>;
    /** Open the host picker. False on dismissal or if the selected ID did not change. */
    choose(): Promise<boolean>;
  };

/** Feature shared-controls. Use the date and progress controls alongside these. */
export interface SharedControls {
  badge(text: string, options?: { tone?: BadgeTone }): ControlBadge;
  /** A searchable list of extension-owned choices. */
  picker(
    label: string,
    items: readonly ControlChoice[],
    options?: ControlPickerOptions,
  ): ControlPicker;
  /** Active workspace members only. Requires members.read and current membership access. */
  person(
    ws: Workspace,
    label: string,
    options?: ControlPickerOptions,
  ): ControlPicker;
  /** Choose one readable, active note. Requires notes.read. Creates no link or edit. */
  relationship(
    ws: Workspace,
    label: string,
    options?: ControlPickerOptions,
  ): ControlPicker;
}
