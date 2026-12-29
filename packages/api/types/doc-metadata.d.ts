import type { Disposable, Json, Workspace } from "./common.js";

/**
 * What AFFiNE knows about a note besides its content. A detached copy. Dates
 * are in milliseconds since 1970.
 */
export interface DocMeta {
  id: string;
  title: string;
  createdAt?: number;
  /** The last edit of the content, not of these fields. */
  updatedAt?: number;
  /** Account IDs, only in cloud workspaces. */
  createdBy?: string;
  updatedBy?: string;
  /** How the note opens. */
  mode: "page" | "edgeless";
  /** IDs of tags. `tags.list` gives their names. */
  tags: string[];
  /**
   * The user's own properties with a value, by the ID of the property. See
   * `PropertyDefinition` for the types.
   */
  properties: Record<string, Json>;
  /** Of this account only. Other members have their own favorites. */
  favorite: boolean;
  /** The day this note is the journal of, such as "2026-12-31". */
  journal?: string;
  template: boolean;
  trashed: boolean;
  trashedAt?: number;
}

/** A partial result cannot be mistaken for an empty page. */
export type NoteCatalogPage =
  | { status: "partial"; reason: "loading" | "syncing" | "offline" | "error" }
  | {
      status: "ready";
      source: "local" | "synced";
      items: DocMeta[];
      /** Pass as after to continue. Only present if there are more notes. */
      nextAfter?: string;
    };

export type NoteCatalogOptions = {
  after?: string;
  /** 1–100. Defaults to 50. */
  limit?: number;
  /** Wait 0–30000 ms for local tables and sync. Defaults to 5000. */
  waitMs?: number;
  signal?: AbortSignal;
};

/** The fields that a plugin can change. The others stay as they are. */
export interface DocMetaPatch {
  /** Also changes the title in the note, which has to be on this device. */
  title?: string;
  /**
   * The new list, or what to add and remove. Prefer the second form: it keeps
   * a tag that somebody else adds at the same time.
   */
  tags?: string[] | { add?: string[]; remove?: string[] };
  /** Only the properties you name change. Null clears one. */
  properties?: Record<string, Json>;
  favorite?: boolean;
  mode?: "page" | "edgeless";
  /** Null if the note is no longer a journal. */
  journal?: string | null;
  template?: boolean;
}

/**
 * Titles, tags, properties and dates, without opening a note.
 *
 * `docs.onDidChange` reports a change to any of these fields with the kind
 * "metadata", except to the dates and accounts. Different fields, properties
 * and tags that two devices change while they are apart are all kept. If both
 * change the same field, one of the two wins everywhere.
 */
export interface DocMetadata {
  /**
   * Wait for the list, metadata, tags and collections, then read one page of
   * active, accessible notes in ID order. A ready first page with no items
   * means an empty catalog. Cloud reads check access on the server each time.
   * Needs notes.read and env.supports("document-catalog").
   */
  catalog(ws: Workspace, options?: NoteCatalogOptions): Promise<NoteCatalogPage>;
  /** Undefined for an unknown note, one in Trash and one that the server
   * refused to this account. */
  title(ws: Workspace, id: string): string | undefined;
  /** Excludes Trash, but includes refused notes. See `DocAccess`. Trash and
   * restore invalidate the document via onDidChange; reacquire handles after a
   * restore.
   *
   * With `trashed`, only the notes in Trash. */
  list(ws: Workspace, options?: { trashed?: boolean }): string[];
  /**
   * All notes outside Trash, or the ones you name, also in Trash. Leaves out
   * unknown and refused notes, so compare the IDs. One call for many notes is
   * much faster than one call for each.
   *
   * It never waits. While a workspace opens, titles, properties and favorites
   * arrive a moment later, each with a "metadata" event. If your code has only
   * one chance to read, use `docs.catalog` when available.
   */
  meta(ws: Workspace, ids?: string[]): DocMeta[];
  /**
   * Change fields of a note, open or closed. Resolves once this device has
   * stored them; the server gets them when it can. Needs `workspace.write` and
   * the right to edit the note. For `favorite` alone, which is the user's own,
   * the right to read it is enough.
   *
   * With `expected`, nothing changes and this rejects with "stale" unless the
   * fields in it still have these values. Of `properties`, it compares only the
   * ones you name.
   *
   * Rejects before it writes anything: "not_found" for an unknown note, tag or
   * property, "invalid" for a value of the wrong type, "not_downloaded" for the
   * title of a note that is not on this device, "permission_denied",
   * "read_only", and "offline" if the server has never said whether this
   * account may do it.
   */
  updateMeta(
    ws: Workspace,
    id: string,
    patch: DocMetaPatch,
    expected?: Partial<DocMeta>,
  ): Promise<void>;
}

export interface Tag {
  id: string;
  /** Several tags can have the same name. */
  name: string;
  /** For CSS, such as `var(--affine-palette-line-red)`. */
  color: string;
}
export type TagColor =
  | "red"
  | "magenta"
  | "orange"
  | "yellow"
  | "green"
  | "teal"
  | "blue"
  | "purple"
  | "grey";

/**
 * The tags of a workspace, as in AFFiNE's sidebar. `docs.updateMeta` puts them
 * on notes. Writing needs `workspace.write`. Everyone who may edit the
 * workspace can do it, not only its admins. Available with
 * `env.supports("doc-metadata")`.
 */
export interface Tags {
  /** Waits until this device has read what it stores about the workspace. */
  list(ws: Workspace): Promise<Tag[]>;
  /**
   * Gives the ID. Every call makes a new tag, so look for the name first.
   * Without a color, AFFiNE's colors are used at random.
   */
  create(
    ws: Workspace,
    tag: { name: string; color?: TagColor },
  ): Promise<string>;
  update(
    ws: Workspace,
    id: string,
    patch: { name?: string; color?: TagColor },
  ): Promise<void>;
  /** Also takes it off every note. This cannot be undone. */
  remove(ws: Workspace, id: string): Promise<void>;
  /** A tag was added, changed or removed, here or on another device. */
  onDidChange(ws: Workspace, fn: () => void): Disposable;
}

export type PropertyType = "text" | "number" | "checkbox" | "date";

/**
 * A property that the user can fill in for every note. The type decides what
 * `DocMeta.properties` holds: a string, a number, a boolean, or a day such as
 * "2026-12-31". Built-in rows such as Created are fields of `DocMeta` instead.
 */
export interface PropertyDefinition {
  id: string;
  name: string;
  type: PropertyType;
  /** When the note shows it. AFFiNE treats a missing value as "always-show". */
  show?: "always-show" | "always-hide" | "hide-when-empty";
}

/** A layout revision for this open workspace. Re-read after switching devices. */
export interface PropertyRef {
  id: string;
  version: string;
}

export type TypedPropertyValues = {
  person: { personId: string };
  select: { optionId: string };
  multiSelect: { optionIds: readonly string[] };
  dateRange: { start: string; end: string };
  duration: { milliseconds: number };
  url: { url: string };
};
export type TypedPropertyType = keyof TypedPropertyValues;
export interface PropertyChoice {
  /** Stable within the field. Renaming a choice preserves this ID. */
  id: string;
  name: string;
}
export type TypedPropertyField<K extends TypedPropertyType = TypedPropertyType> =
  PropertyField & { type: K };
export type TypedPropertyDefinition<K extends TypedPropertyType> = {
  /** A stable, extension-local key. Repeat a definition to find the field. */
  key: string;
  name: string;
  type: K;
  show?: PropertyDefinition["show"];
  signal?: AbortSignal;
} & (K extends "select" | "multiSelect"
  ? { options: readonly PropertyChoice[] }
  : { options?: never });
export interface TypedPropertyValue<K extends TypedPropertyType> {
  type: K;
  /** A per-note, per-field version for a conditional write. */
  version: string;
  value: TypedPropertyValues[K] | null;
  /** A referenced member is no longer visible. Their ID is withheld. */
  missing: boolean;
}

export type NativePropertyType = PropertyType | TypedPropertyType
  | "tags" | "docPrimaryMode" | "journal" | "template"
  | "createdAt" | "updatedAt" | "createdBy" | "updatedBy"
  | "edgelessTheme" | "pageWidth" | "unknown";

export type FilterOperator =
  | "is" | "is-not" | "is-empty" | "is-not-empty"
  | "include" | "include-all" | "include-any-of" | "not-include-all" | "not-include-any-of"
  | "=" | "≠" | ">" | "<" | "≥" | "≤"
  | "after" | "before" | "between" | "last-3-days" | "last-7-days"
  | "last-15-days" | "last-30-days" | "this-week" | "this-month"
  | "this-quarter" | "this-year" | "match";

export interface PropertyField extends PropertyRef {
  type: NativePropertyType;
  /** Workspace name or the native localized name. */
  name: string;
  builtIn: boolean;
  /** The value is controlled by the app. A manager can still arrange the field. */
  readOnly: boolean;
  show: NonNullable<PropertyDefinition["show"]>;
  operators: FilterOperator[];
  /** Choice IDs and current labels in native selection order. */
  options?: PropertyChoice[];
}

export interface PropertyLayout {
  items: PropertyField[];
  nextAfter?: PropertyRef;
}

export type PropertyArrangement = (
  | { before: PropertyRef; after?: never; show?: PropertyField["show"] }
  | { after: PropertyRef; before?: never; show?: PropertyField["show"] }
  | { before?: never; after?: never; show: PropertyField["show"] }
) & { signal?: AbortSignal };

/**
 * The definitions of the workspace's properties. Values are in
 * `docs.meta(ws)`, and `docs.updateMeta` changes them. Writing needs
 * `workspace.write`, and as in the app only an owner or admin may do it: others
 * get "permission_denied". Available with `env.supports("doc-metadata")`.
 */
export interface Properties {
  /** Feature typed-properties. Requires workspace property management.
   * Reusing an existing key never overwrites a user's names or options. */
  defineTyped<K extends TypedPropertyType>(
    ws: Workspace, definition: TypedPropertyDefinition<K>
  ): Promise<TypedPropertyField<K>>;
  /** Supply only the existing choices to rename. A stale field must be refreshed. */
  renameTyped<K extends TypedPropertyType>(
    ws: Workspace, field: PropertyRef & {type: K},
    patch: { name?: string; options?: readonly PropertyChoice[]; signal?: AbortSignal }
  ): Promise<TypedPropertyField<K>>;
  /** Requires notes.read and fresh document access. Person fields require members.read. */
  readTyped<K extends TypedPropertyType>(
    ws: Workspace, docId: string, field: PropertyRef & {type: K},
    options?: {signal?: AbortSignal}
  ): Promise<TypedPropertyValue<K>>;
  /** Also requires workspace.write. Null explicitly clears a value. */
  writeTyped<K extends TypedPropertyType>(
    ws: Workspace, docId: string, field: PropertyRef & {type: K},
    change: {expected:string; value:TypedPropertyValues[NoInfer<K>] | null; signal?:AbortSignal}
  ): Promise<TypedPropertyValue<K>>;
  /** Native order, including built-ins. Needs notes.read and env.supports("property-layout").
   * Limit 1–100, default 50. Refresh after an edit or a stale cursor. */
  layout(
    ws: Workspace,
    options?: { after?: PropertyRef; limit?: number; signal?: AbortSignal },
  ): Promise<PropertyLayout>;
  /** Change visibility or move one field next to another for everyone in this
   * workspace. Requires notes.read, workspace.write and native permission to
   * update properties. Leaves all note values and other definitions alone. */
  arrange(
    ws: Workspace,
    field: PropertyRef,
    patch: PropertyArrangement,
  ): Promise<PropertyField>;
  /** Waits until this device has read what it stores about the workspace. */
  list(ws: Workspace): Promise<PropertyDefinition[]>;
  /**
   * Gives the ID. Without a `key`, every call makes another property. With one,
   * the same key always means the same property of this plugin, even if two
   * devices create it while they are apart. If the user has removed that
   * property, this brings it back with its values, so call it when the user asks
   * for something that needs it, and not at every start. If it is there, every
   * member gets its ID.
   *
   * A key has up to 64 letters, digits, "-" and "_". Rejects with "conflict" if
   * the property exists with another type, even if the user has removed it. Use
   * a new key for a new type.
   */
  create(
    ws: Workspace,
    property: {
      name: string;
      type: PropertyType;
      show?: PropertyDefinition["show"];
      key?: string;
    },
  ): Promise<string>;
  /** The type stays, because the values of all notes depend on it. */
  update(
    ws: Workspace,
    id: string,
    patch: { name?: string; show?: PropertyDefinition["show"] },
  ): Promise<void>;
  /** Hides the property and its values from everyone. */
  remove(ws: Workspace, id: string): Promise<void>;
  /** A definition was added, changed or removed, here or on another device. */
  onDidChange(ws: Workspace, fn: () => void): Disposable;
}
