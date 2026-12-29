/**
 * Only the host inserts a choice after the user picks it. A text choice has
 * no side effects. A note uses its real title. A URL is its own visible text.
 */
export type EditorSuggestion =
  | { kind: "text"; text: string }
  | { kind: "note"; docId: string }
  | { kind: "url"; url: string };

export interface EditorSuggestionGroup {
  /** Unique within this extension. At most four groups per extension. */
  id: string;
  /** Plain group heading displayed alongside the extension ID. */
  label: string;
  /** Both appear in the shared @ and [[ menu. Link groups can also offer
   * existing notes in Insert Link. Plain text belongs to mention groups. */
  picker: "mention" | "link";
  /** Up to six choices. Queries use at most 128 UTF-16 units. The host
   * cancels when the menu closes, the query changes, permission changes,
   * the extension stops or the two second response deadline expires. */
  provide(
    query: string,
    request: { surface: "inline" | "insert-link"; signal: AbortSignal },
  ): readonly EditorSuggestion[] | Promise<readonly EditorSuggestion[]>;
}
