/** Native text surfaces accepting editing hooks in the active, editable note. */
export type EditingTarget =
  | "document-title"
  | "database-title"
  | "table-cell"
  | "database-row-title"
  | "database-text";

/** Identifiers of one field. A database row title is the row block's own text. */
export type EditingField = {
  readonly workspaceId: string;
  readonly docId: string;
  readonly blockId: string;
} & (
  | { readonly target: "document-title" | "database-title" }
  | {
      readonly target: "table-cell" | "database-row-title" | "database-text";
      readonly rowId: string;
      readonly columnId: string;
    }
);

export interface EditingChoice {
  /** Plain text for the suggestion list. */
  title: string;
  /** Plain text to insert instead of the trigger and query. Defaults to title. */
  text?: string;
}

/**
 * Requires editor.fields + notes.read. A rule or completion also requires workspace.write.
 * Include at least one of validate, rule and completion.
 */
export interface EditingContextOptions {
  id: string;
  targets: readonly EditingTarget[];
  /** A synchronous advisory message. Never rejects or undoes native input. */
  validate?(input: {
    field: EditingField;
    text: string;
    /** Caret position, in UTF-16 code units. */
    offset: number;
  }): string | void;
  rule?: {
    /** A nonempty suffix of the current line ending at the caret. */
    match: RegExp;
    /** Return plain text synchronously or leave the user's input unchanged. */
    replace(match: RegExpExecArray, field: EditingField): string | void;
  };
  completion?: {
    /** For a regular expression, the first capture is the query. */
    trigger: string | RegExp;
    /** Return up to six choices. New input, focus changes and disposal cancel pending work. */
    provide(
      query: string,
      request: {
        field: EditingField;
        signal: AbortSignal;
      },
    ): readonly EditingChoice[] | Promise<readonly EditingChoice[]>;
  };
}
