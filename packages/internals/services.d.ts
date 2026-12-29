import type { LiveData, Scope } from "@toeverything/infra";

// AFFiNE's own services, as far as plugins are meant to use them. The objects
// have more members; those are not checked when AFFiNE changes. Prefer
// `ctx.docs`, `ctx.workspaces` and `ctx.storage` where they are enough: these
// services skip the capability checks and change with every AFFiNE minor.
//
// `LiveData` values change with the workspace. Read `value`, call
// `subscribe`, or use `useLiveData` from "@toeverything/infra" in React.

export type DocMode = "page" | "edgeless";

/** Properties of one page that are readable without opening it. */
export interface DocRecord {
  readonly id: string;
  title$: LiveData<string>;
  trash$: LiveData<boolean>;
  primaryMode$: LiveData<DocMode>;
  createdAt$: LiveData<number | undefined>;
  updatedAt$: LiveData<number | undefined>;
  createdBy$: LiveData<string | null | undefined>;
  updatedBy$: LiveData<string | null | undefined>;
  /** A custom property, by the ID that WorkspacePropertyService gives. */
  customProperty$(propertyId: string): LiveData<string | null | undefined>;
  setCustomProperty(propertyId: string, value: string): void;
  setPrimaryMode(mode: DocMode): void;
  moveToTrash(): Promise<void>;
  restoreFromTrash(): Promise<void>;
  /** Cannot be undone. */
  deletePermanently(): Promise<void>;
}

export interface DocsService {
  list: {
    readonly docs$: LiveData<DocRecord[]>;
    readonly docsMap$: LiveData<Map<string, DocRecord>>;
    readonly trashDocs$: LiveData<DocRecord[]>;
    readonly nonTrashDocsIds$: LiveData<string[]>;
    /** False until the page list has loaded. An empty list means nothing before. */
    readonly isReady$: LiveData<boolean>;
    doc$(id: string): LiveData<DocRecord | undefined>;
  };
  /** Creates the page as the app does, with the defaults of its settings. */
  createDoc(options?: {
    id?: string;
    title?: string;
    primaryMode?: DocMode;
    isTemplate?: boolean;
  }): DocRecord;
  changeDocTitle(docId: string, title: string): Promise<void>;
  /** Resolves to the ID of the copy. */
  duplicate(docId: string): Promise<string>;
  duplicateFromTemplate(docId: string): Promise<string>;
  addLinkedDoc(docId: string, linkedDocId: string): Promise<void>;
}

export interface Tag {
  readonly id: string;
  value$: LiveData<string>;
  color$: LiveData<string>;
  readonly pageIds$: LiveData<string[]>;
  rename(name: string): void;
  changeColor(color: string): void;
  tag(docId: string): void;
  untag(docId: string): void;
}

export interface TagService {
  tagList: {
    readonly tags$: LiveData<Tag[]>;
    tagByTagId$(id?: string): LiveData<Tag | undefined>;
    tagsByPageId$(docId: string): LiveData<Tag[]>;
    /** Take a color from `tagColors` or `randomTagColor()`. */
    createTag(name: string, color: string): Tag;
    /** Also removes the tag from every page. */
    deleteTag(id: string): void;
  };
  /** Names and CSS values of the colors that the app offers. */
  tagColors: (readonly [string, string])[];
  randomTagColor(): string;
}

export type WorkspacePropertyType =
  | "person"
  | "select"
  | "multiSelect"
  | "dateRange"
  | "duration"
  | "url"
  | "tags"
  | "text"
  | "number"
  | "checkbox"
  | "date"
  | "createdBy"
  | "updatedBy"
  | "updatedAt"
  | "createdAt"
  | "docPrimaryMode"
  | "journal"
  | "edgelessTheme"
  | "pageWidth"
  | "template"
  | "unknown";

export interface WorkspaceProperty {
  id: string;
  name?: string | null;
  type: WorkspacePropertyType;
  show?: "always-hide" | "always-show" | "hide-when-empty" | null;
  /** Position among the properties. Get one from `indexAt()`. */
  index?: string | null;
  icon?: string | null;
}

export interface WorkspacePropertyService {
  properties$: LiveData<WorkspaceProperty[]>;
  sortedProperties$: LiveData<WorkspaceProperty[]>;
  propertyInfo$(id: string): LiveData<WorkspaceProperty | undefined>;
  createProperty(
    property: Omit<WorkspaceProperty, "id"> & { id?: string },
  ): WorkspaceProperty;
  updatePropertyInfo(
    id: string,
    changes: Partial<Omit<WorkspaceProperty, "id">>,
  ): void;
  removeProperty(id: string): void;
  indexAt(at: "before" | "after", targetId?: string): string;
}

export interface JournalService {
  allJournalDates$: LiveData<Set<string | null | undefined>>;
  /** The date of a journal page as YYYY-MM-DD. */
  journalDate$(docId: string): LiveData<string | undefined>;
  journalToday$(docId: string): LiveData<boolean>;
  /** Takes YYYY-MM-DD. */
  journalsByDate$(date: string): LiveData<DocRecord[]>;
  setJournalDate(docId: string, date: string): void;
  removeJournalDate(docId: string): void;
  /** Finds the journal of a day, or creates it. */
  ensureJournalByDate(date: Date | string | number): DocRecord;
}

export interface CollectionRule {
  type: string;
  key: string;
  method: string;
  value?: string;
}

export interface CollectionInfo {
  id: string;
  name: string;
  rules: { filters: CollectionRule[] };
  /** Pages that belong to the collection without matching its rules. */
  allowList: string[];
}

export interface Collection {
  readonly id: string;
  info$: LiveData<CollectionInfo>;
  name$: LiveData<string>;
}

export interface CollectionService {
  readonly collectionDataReady$: LiveData<boolean>;
  readonly collections$: LiveData<Map<string, Collection>>;
  collection$(id: string): LiveData<Collection | undefined>;
  /** Returns the new ID. */
  createCollection(info: Partial<Omit<CollectionInfo, "id">>): string;
  updateCollection(
    id: string,
    changes: Partial<Omit<CollectionInfo, "id">>,
  ): void;
  addDocToCollection(id: string, docId: string): void;
  removeDocFromCollection(id: string, docId: string): void;
  deleteCollection(id: string): void;
}

/** A folder of the sidebar, or a link inside one. The root has no ID. */
export interface FolderNode {
  readonly id: string | null;
  /** "folder", "doc", "tag" or "collection". Empty after its removal. */
  type$: LiveData<string>;
  /** The name of a folder. Empty for links. */
  name$: LiveData<string>;
  /** What a link refers to. */
  data$: LiveData<string | undefined>;
  children$: LiveData<FolderNode[]>;
  sortedChildren$: LiveData<FolderNode[]>;
  /** Returns the new ID. Take `index` from `indexAt()`. */
  createFolder(name: string, index: string): string;
  /** Not possible in the root. */
  createLink(
    type: "doc" | "tag" | "collection",
    targetId: string,
    index: string,
  ): void;
  rename(name: string): void;
  moveHere(childId: string, index: string): void;
  /** Removes the folder or link. Linked pages stay. */
  delete(): void;
  indexAt(at: "before" | "after", targetId?: string): string;
}

export interface OrganizeService {
  folderTree: {
    readonly rootFolder: FolderNode;
    isLoading$: LiveData<boolean>;
    folderNode$(id: string): LiveData<FolderNode | null>;
  };
}

export interface WorkbenchOpenOptions {
  at?: "active" | "beside" | "head" | "tail" | "new-tab" | number;
  replaceHistory?: boolean;
  show?: boolean;
}

/** Mobile has a workbench too, with a single view and no sidebar. */
export interface WorkbenchService {
  workbench: {
    readonly basename$: LiveData<string>;
    location$: LiveData<{ pathname: string; search: string; hash: string }>;
    sidebarOpen$: LiveData<boolean | undefined>;
    openSidebar(): void;
    closeSidebar(): void;
    /** Takes a path inside the workspace, such as "/all". */
    open(to: string, options?: WorkbenchOpenOptions): void;
    openDoc(
      doc: string | { docId: string; mode?: DocMode; blockIds?: string[] },
      options?: WorkbenchOpenOptions,
    ): void;
    openAll(options?: WorkbenchOpenOptions): void;
    openTrash(options?: WorkbenchOpenOptions): void;
    openTags(options?: WorkbenchOpenOptions): void;
    openTag(id: string, options?: WorkbenchOpenOptions): void;
    openCollections(options?: WorkbenchOpenOptions): void;
    openCollection(id: string, options?: WorkbenchOpenOptions): void;
  };
}

/** The key of a service. Pass it to `framework.get`. */
export type ServiceClass<T> = abstract new (...args: any) => T;

/**
 * All of these belong to a workspace. `framework.get` throws a `PluginError`
 * with the code `unavailable` while none is open.
 */
export interface CoreServices {
  readonly DocsService: ServiceClass<DocsService>;
  readonly TagService: ServiceClass<TagService>;
  readonly WorkspacePropertyService: ServiceClass<WorkspacePropertyService>;
  readonly JournalService: ServiceClass<JournalService>;
  readonly CollectionService: ServiceClass<CollectionService>;
  readonly OrganizeService: ServiceClass<OrganizeService>;
  readonly WorkbenchService: ServiceClass<WorkbenchService>;
}

/**
 * Where a service belongs. In `framework.configure`, choose the scope before
 * you register anything:
 *
 * ```ts
 * draft.scope(WorkspaceScope).service(Mine, [services.DocsService]);
 * draft.scope(WorkspaceScope).scope(DocScope).service(PerPage);
 * ```
 *
 * AFFiNE creates a service when something first asks for it. Call
 * `framework.get(Mine)` to start one, for each workspace or page.
 *
 * `override` replaces one of the services above in the same way, for the whole
 * app. The app uses more members than these types declare, and a replacement
 * needs all of them. A plugin fails to start when it registers one outside
 * `WorkspaceScope`, or uses `DocScope` outside `WorkspaceScope`.
 */
export interface CoreScopes {
  /** One for each open workspace. */
  readonly WorkspaceScope: ServiceClass<Scope<any>>;
  /** One for each open page, inside its workspace. */
  readonly DocScope: ServiceClass<Scope<any>>;
}
