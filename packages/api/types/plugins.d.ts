import type { Disposable, Json } from "./common.js";

/**
 * What plugins can pass to each other. The other plugin always gets a copy, so
 * neither can change what the other holds. Functions, class instances, `Map`,
 * `Date`, typed arrays (pass their `buffer`) and objects that contain
 * themselves are refused with `invalid`, never left out. A Blob is not copied
 * in memory, so use one for large files.
 */
export type ServiceValue =
  | Json
  | undefined
  | ArrayBuffer
  | Blob
  | ServiceValue[]
  | { [key: string]: ServiceValue };

/**
 * What a plugin offers to others, by plugin ID. It is empty until a plugin
 * adds itself. Do that in the `exports.d.ts` of your package, which
 * `hashieh-plugin types` copies into the projects that use it:
 *
 * ```ts
 * declare module "@hashieh-ext/api" {
 *   interface PluginContracts {
 *     "org.example.index": {
 *       exports: Index;
 *       services: { count(tag: string): number };
 *       events: { progress: { done: number; total: number } };
 *     };
 *   }
 * }
 * ```
 *
 * All three fields are optional. TypeScript then checks the calls of others:
 * `invoke("org.example.index", "count", ["todo"])` is a `Promise<number>`, and
 * an unknown method is an error. Nothing checks them at run time.
 */
export interface PluginContracts {}

/** The plugins whose types this project knows. */
export type KnownPlugin = keyof PluginContracts & string;
/** What {@link PluginContracts} says about one of them. */
export type PluginContract<
  Id extends KnownPlugin,
  Part extends "exports" | "services" | "events",
> = PluginContracts[Id] extends { [K in Part]: infer Value } ? Value : never;
type Method<Services, Name extends keyof Services> = Extract<
  Services[Name],
  (...args: any[]) => unknown
>;
/** Only for plugins that are not in PluginContracts, or with an explicit type. */
type Unchecked<Id extends string> = Id extends KnownPlugin ? never : Id;

export interface ProviderStatus {
  /**
   * - `missing`: not installed, or not approved by the user.
   * - `incompatible`: installed in a version outside the range you declared.
   * - `inactive`: installed, but not running. See `reason`.
   * - `available`: running, so you can call it.
   */
  status: "missing" | "inactive" | "incompatible" | "available";
  version?: string;
  /**
   * Why it is `inactive`. With `env.supports("plugin-services")`.
   *
   * - `not-started`: it waits for an event that starts it, or is starting.
   *   `activate` starts it now.
   * - `disabled`: it is switched off, usually by the user.
   * - `failed`: its own code failed. Settings shows the error. After several
   *   failed starts, AFFiNE no longer tries until the user enables it again.
   * - `blocked`: it is switched on, but something else keeps it from running,
   *   such as a plugin that it requires or this platform. Settings says what.
   * - `pending-reload`: it changes when the user reloads the app.
   */
  reason?: "not-started" | "disabled" | "failed" | "blocked" | "pending-reload";
}

export interface ServiceCallOptions {
  /** Stop waiting. The call rejects with the reason of this signal. */
  signal?: AbortSignal;
  /** Fail with `timeout` after this time. */
  timeoutMs?: number;
}

/** Who calls a method that was offered with `provide`. */
export interface ServiceCaller {
  /** The plugin ID. */
  id: string;
  version: string;
  /**
   * Aborts when that plugin stops. Use it to release what you hold for the
   * plugin beyond this call, such as a subscription.
   */
  signal: AbortSignal;
  /**
   * Aborts when nobody waits for this answer any more: the caller cancelled,
   * the time ran out, or one of the two plugins stopped. Pass it on to
   * `net.fetch` and other work. It never aborts once you have answered.
   */
  callSignal: AbortSignal;
}

/**
 * The functions to pass to `provide` for the `services` of a contract, so that
 * TypeScript compares the two:
 * `provide({ … } satisfies ServiceMethods<Services>)`.
 */
export type ServiceMethods<Services> = {
  [Name in keyof Services]: (
    args: Parameters<Method<Services, Name>>,
    caller: ServiceCaller,
  ) =>
    | ReturnType<Method<Services, Name>>
    | Promise<Awaited<ReturnType<Method<Services, Name>>>>;
};

/**
 * Work with other plugins. Each has to be in your manifest: in `dependencies`
 * if you cannot work without it, otherwise in `optionalDependencies`. The user
 * sees both. An ID that is in neither fails with `invalid`, in every method
 * here and also in `status`, because that is a mistake in the manifest and
 * does not mean that the plugin is missing.
 *
 * A provider acts with its own permissions, not with those of the caller. If
 * your methods write to notes or reach the network, a plugin without that
 * permission can do so through you. Offer only what every plugin may do, check
 * the arguments, and ask the user where it matters.
 */
export interface PluginServices {
  /**
   * What `activate` of a plugin in your `dependencies` returned. This is its
   * live object, without copies or a time limit. For plugins in
   * `optionalDependencies` use `invoke`.
   */
  exports<Id extends KnownPlugin>(id: Id): PluginContract<Id, "exports">;
  exports<T>(id: string): T;
  /** Fails with `invalid` for a plugin that your manifest does not name. */
  status(id: string): ProviderStatus;
  /** Called when its status, reason or version changes. */
  onDidChange(id: string, fn: (provider: ProviderStatus) => void): Disposable;
  /**
   * Call a method of another plugin: one that it offers with `provide`, or
   * else one of the object that its `activate` returned. That can be an
   * instance of a class. Never starts the plugin; see `activate`.
   *
   * Arguments and result are copied, see {@link ServiceValue}, up to 64 MB
   * each without Blobs. The default time limit is one minute. A longer one
   * suits methods that ask the user something.
   *
   * If the call itself fails, it rejects with a PluginError that has `provider`
   * set to the ID:
   *
   * - `unavailable`: the plugin is not running. Nothing was called.
   * - `not_found`: it has no such method.
   * - `closed`: it stopped before it answered. It may have done the work.
   * - `timeout`: it took too long. It may still finish the work.
   * - `invalid` or `limit`: its result cannot be passed on.
   *
   * An error without `provider` is not about the plugin: `invalid` or `limit`
   * for your own arguments, `disposed` when your plugin stops, or the reason of
   * your `signal`. What the method throws reaches you unchanged. With
   * `env.supports("plugin-services")`.
   */
  invoke<
    Id extends KnownPlugin,
    Name extends keyof PluginContract<Id, "services"> & string,
  >(
    id: Id,
    method: Name,
    args: Parameters<Method<PluginContract<Id, "services">, Name>>,
    options?: ServiceCallOptions,
  ): Promise<Awaited<ReturnType<Method<PluginContract<Id, "services">, Name>>>>;
  invoke<T extends ServiceValue = ServiceValue, Id extends string = string>(
    id: Unchecked<Id>,
    method: string,
    args?: ServiceValue[],
    options?: ServiceCallOptions,
  ): Promise<T>;
  /** The same as `invoke`, without its options. */
  call<
    Id extends KnownPlugin,
    Name extends keyof PluginContract<Id, "services"> & string,
  >(
    id: Id,
    method: Name,
    ...args: Parameters<Method<PluginContract<Id, "services">, Name>>
  ): Promise<Awaited<ReturnType<Method<PluginContract<Id, "services">, Name>>>>;
  call<T extends ServiceValue = ServiceValue, Id extends string = string>(
    id: Unchecked<Id>,
    method: string,
    ...args: ServiceValue[]
  ): Promise<T>;
  /**
   * Offer methods to every plugin that names yours. Each gets the arguments as
   * a list, and who calls. They come before methods with the same name that
   * `activate` returned. Fails with `conflict` if you already provide one of
   * the names. Call it in `activate`: others can call you once that is done.
   * With `env.supports("plugin-services")`.
   */
  provide(methods: {
    [method: string]: {
      // A method, so that its list of arguments can have a narrower type.
      call(args: ServiceValue[], caller: ServiceCaller): unknown;
    }["call"];
  }): Disposable;
  /**
   * Tell the plugins that listen with `on`. It returns after all of them ran.
   * Each gets a copy of the payload of up to 1 MB, and what one of them throws
   * is logged as its own error. Nothing is kept for later listeners. With
   * `env.supports("plugin-services")`.
   */
  emit(event: string, payload?: ServiceValue): void;
  /**
   * Listen to another plugin, whether or not it runs now. The listener stays
   * when that plugin stops, starts again or is updated, until you dispose of
   * it. It hears nothing from a version outside the range you declared. An
   * event has no answer; use `invoke` for one. With
   * `env.supports("plugin-services")`.
   */
  on<
    Id extends KnownPlugin,
    Event extends keyof PluginContract<Id, "events"> & string,
  >(
    id: Id,
    event: Event,
    fn: (payload: PluginContract<Id, "events">[Event]) => void,
  ): Disposable;
  on<T extends ServiceValue = ServiceValue, Id extends string = string>(
    id: Unchecked<Id>,
    event: string,
    fn: (payload: T) => void,
  ): Disposable;
  /**
   * Start a plugin that is `inactive` with the reason `not-started`, and wait
   * until it runs. Never installs or enables one: anything else rejects with
   * `unavailable`, as does a plugin that fails to start. There is no time limit
   * unless you pass one. Giving up does not stop the other plugin.
   *
   * In your own `activate`, waiting counts towards your ten seconds. If the
   * other plugin is waiting for yours, it rejects when half of them have
   * passed. With `env.supports("plugin-services")`.
   */
  activate(id: string, options?: ServiceCallOptions): Promise<ProviderStatus>;
}
