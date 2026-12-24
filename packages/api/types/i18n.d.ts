import type { Disposable } from "./common.js";

/**
 * `ctx.i18n`: the texts of your plugin in the user's language.
 * `supports("i18n")`.
 *
 * List one JSON file per language in the manifest, each an object of strings:
 *
 * ```json
 * "locales": { "en": "locales/en.json", "fa": "locales/fa.json" }
 * ```
 *
 * The first is the fallback: a key that the user's language lacks reads from
 * it, and a key that it lacks too reads as the key. A language without a file
 * of its own takes a near one: `pt` uses `pt-BR`. Chinese regions stand for
 * their script, both ways: `zh-CN` is `zh-Hans`, and `zh-TW` is `zh-Hant`. A
 * file for a script or a region comes before one for a plain `zh`.
 *
 * In the manifest and the settings schema, a whole string such as "%title%"
 * stands for that key: the plugin's name, description and changelog, the
 * titles, aliases and editor descriptions of commands, the titles of slots and
 * views, and `title`, `description` and `enumNames` of settings. The host
 * reads them again when the user changes the language. Descriptions of AI
 * tools are for the model and stay as written.
 *
 * Texts are shown as text, never as HTML. Characters that would reorder the
 * text around them are removed from names and titles.
 */
export interface I18n {
  /** The user's language, such as "fa" or "zh-Hans". */
  readonly locale: string;
  /**
   * The text of a key. `{{name}}` in it is replaced by `params.name`. Put it
   * into the page with `textContent`.
   */
  t(key: string, params?: Readonly<Record<string, string | number>>): string;
  /**
   * `t` answers with other texts: the language changed, or a language file that
   * was slow at startup has arrived. Draw your views again here. Commands,
   * menus and settings follow without you.
   */
  onDidChange(callback: () => void): Disposable;
}
