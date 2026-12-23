import type { Disposable } from "./common.js";
import type { AccountSecrets } from "./secrets.js";

export interface AuthorizeRequest {
  /**
   * The provider's authorization page with your own parameters, such as
   * `client_id`, `response_type` and `scope`. The host adds the redirect
   * address, `state` and the PKCE challenge, so leave those out.
   */
  url: string;
  /** The provider's name for the redirect address. Default `redirect_uri`. */
  redirectParam?: string;
  /**
   * An https page of yours that sends the browser on to `Auth.redirectUri` with
   * its whole query, for providers that refuse custom URL schemes. Default
   * `Auth.redirectUri`.
   */
  redirectUri?: string;
  /** False leaves out the PKCE challenge, for providers that reject it. */
  pkce?: boolean;
  /** Ends the sign-in and rejects with the signal's reason. */
  signal?: AbortSignal;
}
export interface AuthorizeResult {
  /**
   * Everything the provider returned in the query or fragment, except `state`,
   * which the host has checked. A refusal is a result too: look for `error`
   * before you use `code`.
   */
  params: Record<string, string>;
  /** The address that was used. Token requests usually repeat it. */
  redirectUri: string;
  /** Send this as `code_verifier` with the token request. */
  codeVerifier?: string;
  /**
   * Save the tokens here, not in `ctx.secrets`: these are the plugin's secrets
   * of the account that started the sign-in. On desktop, Android and iOS people
   * can open another account's workspace during the token request, and
   * `ctx.secrets` then belongs to that account. Needs `storage`.
   */
  readonly secrets: AccountSecrets;
}
/**
 * Sign-in at another service, such as OAuth 2.0 with PKCE. Needs the `net`
 * capability. Check `ctx.env.supports("auth")` on older hosts.
 *
 * The host never sends or returns AFFiNE credentials. Do not put a client
 * secret in a plugin; anyone can read it there.
 */
export interface Auth {
  /**
   * The address to register with the provider. It differs between clients:
   *
   * - Web: `https://<server>/plugin-callback.html`, on the server people use.
   * - Desktop and mobile apps: `affine://plugin/<plugin ID>/callback`. Test
   *   builds of the desktop app use their own scheme, such as `affine-canary`.
   */
  readonly redirectUri: string;
  /**
   * Open the sign-in page and wait for the answer. Call it directly in a click
   * handler, before any `await`, or browsers may block the page; the host then
   * shows a button for it. A dialog lets people cancel, because the host cannot
   * tell that they closed the provider's page.
   *
   * Rejects with an `AbortError` if people cancel or the plugin stops,
   * `timeout` after 15 minutes, `stale` if the account changed meanwhile, and
   * `unavailable` where PKCE is impossible, such as a server without HTTPS.
   */
  authorize(request: AuthorizeRequest): Promise<AuthorizeResult>;
  /**
   * Finish a sign-in whose `authorize()` call is gone, because the app or tab
   * closed or restarted while people were at the provider. Android does this
   * when memory is short. Register one handler in `activate()` and add
   * `onStartup` to `activation`, then save the tokens there as after
   * `authorize()`. Each answer arrives once, in one of the open tabs; the
   * others hear of the tokens through Secrets.onDidChange. On desktop, Android and iOS it waits until a workspace
   * of the account that started the sign-in is open, for at most 15 minutes
   * after the start.
   */
  onDidResume(fn: (result: AuthorizeResult) => void): Disposable;
}
export interface ExternalUI {
  /**
   * Open a page or mail draft outside the app. Accepts full `https:`, `http:`
   * and `mailto:` URLs and throws `invalid` for others. Call it in a click
   * handler, or browsers may block it. For a sign-in use Auth.authorize().
   * Check `ctx.env.supports("open-external")` on older hosts.
   */
  openExternal(url: string): void;
}
