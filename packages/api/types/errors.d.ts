import type { AIErrorCode } from "./ai.js";

/**
 * What a plugin can do about a failure. Branch on the code; message text is
 * for people and can change in any release.
 *
 * - `disposed`: this plugin was disabled, updated or removed. Stop.
 * - `missing_capability`: the manifest does not declare the capability.
 * - `permission_denied`: the user or host does not allow this now.
 * - `read_only`: the document, canvas, item or workspace cannot be changed.
 * - `closed`: the document, view, session or workspace is no longer open.
 *   Acquire a new handle. Or the plugin that you called stopped meanwhile.
 * - `not_found`: no such document, block, element, command or asset.
 * - `not_downloaded`: the content is not on this device yet.
 * - `stale`: the target changed since you read it. Read it again.
 * - `conflict`: a newer saved revision, or another item, prevents the change.
 * - `quota`: storage on this device, or the account's allowance, is full.
 * - `version`: saved data has a different format version.
 * - `busy`: too much is running. Retry later.
 * - `limit`: the input is larger, or there are more of something, than the
 *   host accepts.
 * - `timeout`: the work took too long.
 * - `offline`: a connection is needed.
 * - `unavailable`: this client, or its current state, does not support it, or the
 *   app failed to carry out an edit.
 * - `provider_failed`: a service or command failed. Its effects may already be committed.
 * - `invalid`: incorrect arguments or use, which is a bug in the plugin.
 */
export type PluginErrorCode =
  | "disposed"
  | "missing_capability"
  | "permission_denied"
  | "read_only"
  | "closed"
  | "not_found"
  | "not_downloaded"
  | "stale"
  | "conflict"
  | "quota"
  | "version"
  | "busy"
  | "limit"
  | "timeout"
  | "offline"
  | "unavailable"
  | "provider_failed"
  | "invalid";

/**
 * A failure reported by the host. `instanceof` also recognises errors from the
 * host and from other plugins, which have their own copy of this class. Later
 * releases can add codes, so keep a default case.
 *
 * Cancelled work is different: it rejects with the reason of the signal that
 * stopped it, normally a DOMException named "AbortError". That includes work
 * interrupted because its workspace closed or the plugin stopped.
 *
 * In Node tests without React, import from "@hashieh-ext/api/errors".
 */
export class PluginError extends Error {
  constructor(
    code: PluginErrorCode,
    message: string,
    options?: { retryAfterMs?: number; provider?: string; cause?: unknown },
  );
  /** "AIError" for the AIError subclass. */
  readonly name: string;
  /** An AIError uses its own AIErrorCode list. */
  readonly code: PluginErrorCode | AIErrorCode;
  /** Wait at least this long before a retry, when the host knows. */
  readonly retryAfterMs?: number;
  /**
   * The ID of the other plugin, if a call to it failed, such as one with
   * `plugins.invoke`. Missing on an error that the other plugin threw itself.
   */
  readonly provider?: string;
}
