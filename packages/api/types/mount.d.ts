import type { ComponentType } from "react";
import type { Disposable } from "./common.js";

/** What a mount returns: how to change the view, and how to remove it. */
export interface MountedView<
  Props = Record<string, unknown>,
> extends Disposable {
  /**
   * Show new props without starting over. Called synchronously each time they
   * change, whoever changed them: this user, another client, Undo, a resize or
   * a read-only switch. Change only the elements that differ and leave a field
   * that has focus alone, and focus, caret, scroll position, typed text and an
   * open input method all stay as they are.
   *
   * `props` is complete, not a list of changes. It can name another document
   * than before. Return `false` when the view should start over for that:
   *
   * ```ts
   * const mount = (el: HTMLElement, props: Props) => {
   *   const view = mountReact(Panel)(el, props);
   *   return {
   *     ...view,
   *     update: (next: Props) =>
   *       next.docId === props.docId && view.update?.(next),
   *   };
   * };
   * ```
   *
   * The host then disposes the view and mounts it in a new element. It does the
   * same if `update` is missing, throws or returns a promise.
   */
  update?(props: Props): void | boolean;
  /**
   * Called once, when the view is removed, before a new mount, or when the
   * plugin stops. No update follows.
   */
  dispose(): void;
}

/**
 * Shows a view in `el`, an element that the host made for this mount alone.
 * One contract for every surface: slots, custom blocks and inline tokens.
 *
 * Work synchronously; load data afterwards. The props are a copy, so changing
 * them changes nothing else. If the mount throws, the host shows the plain text
 * of a block, or the error in a slot, and tries again when the props change.
 *
 * In a note, the view and the note take turns, and the one that the user turned
 * to last gets the keys, the input method and the clipboard:
 *
 * - Focusing anything in the view, such as a field, a link or a canvas with a
 *   `tabindex`, ends the selection in the note. So does selecting text in the
 *   view.
 * - A `<button>`, a `<summary>` and an element with `role="button"` leave the
 *   selection alone, so they can work on what the user selected before. Enter
 *   and Space only press them. Other keys still act on that selection.
 * - Selecting blocks, or objects on a canvas, takes the focus and the selected
 *   text away from the view.
 * - On a canvas, a view that gets the focus or a text selection also opens the
 *   note around it, as a double click does. A locked note stays closed. In both
 *   cases keys no longer move, delete or choose anything on the canvas, until
 *   the user presses Escape or selects something there.
 *
 * Undo and Redo keys act on the document wherever the focus is. To use them or
 * any other key in the view alone, call `preventDefault()` on the `keydown`
 * event.
 *
 * The host can also dispose a view and mount it again with the same props, for
 * example when its block moves or scrolls away. Keep what must survive that in
 * the document or in storage.
 */
export type Mount<Props = Record<string, unknown>> = (
  el: HTMLElement,
  props: Props,
) => MountedView<Props>;

/**
 * Mounts a React component. New props render the same component again, so its
 * state stays. To drop state for another document, set a `key` on an element
 * inside the component, such as `<Panel key={docId} />`.
 *
 * The document changes slightly after an input event. Give an input its text
 * with `defaultValue` or from state, not with `value` directly from the props,
 * or React moves the caret to the end.
 *
 * A component that throws is replaced by its error until the props change.
 */
export function mountReact<Props extends object>(
  component: ComponentType<Props>,
): Mount<Props>;

/**
 * Mounts a custom element, made with Lit or without, and assigns the props to
 * it. New props are assigned to the same element, and a prop that is no longer
 * passed becomes `undefined`.
 *
 * Pass the class. A tag name works only for an element that some other code
 * defines: see {@link defineElement}.
 */
export function mountLit<Props extends object>(
  element: string | (new () => HTMLElement),
): Mount<Props>;

/**
 * Registers an element class under a new tag name and returns the name. The
 * same class always gives the same name.
 *
 * Use it instead of `customElements.define` and `@customElement`. The browser
 * never forgets a tag name, and the host loads a plugin's code again after the
 * user turns it off and on. Defining a fixed name again then throws, and the
 * plugin fails to start.
 *
 * ```ts
 * import { html, unsafeStatic } from "lit/static-html.js";
 * const badge = unsafeStatic(defineElement(Badge));
 * // In a render method:
 * html`<${badge} .value=${this.count}></${badge}>`;
 * ```
 */
export function defineElement(elementClass: new () => HTMLElement): string;
