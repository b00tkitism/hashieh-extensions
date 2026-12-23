import type { Disposable } from "./common.js";
import type { Mount } from "./mount.js";

/**
 * Every place where a plugin can add UI, with the props its mount receives.
 * Props are JSON. When one changes, the host calls the view's `update`, or
 * mounts it again if it has none. No slot exists on the Edgeless canvas; use
 * editor commands, canvas or ui.openPanel there.
 */
export interface SlotProps {
  /** The main sidebar. On mobile, the Plugins sheet of an open note. */
  "app.sidebar": {};
  /** The Plugins tab beside a note. On mobile, that note's Plugins sheet. */
  "doc.sidebar": { docId: string; workspaceId: string };
  /** This plugin's section in Settings → Plugins, on every platform. */
  settings: {};
  /**
   * Over one rendered page of a PDF. The layer ignores the pointer until an
   * element in it sets `pointer-events: auto`. Resizing the viewer updates
   * `transform`; the layer stays while the page is drawn again.
   */
  "viewer.pdf.overlay": {
    blobId: string;
    /** Counted from 0. */
    page: number;
    /** Page size in PDF units. */
    width: number;
    height: number;
    /** CSS matrix from PDF units to pixels: [scaleX, 0, 0, scaleY, 0, 0]. */
    transform: number[];
  };
}
export type SlotName = keyof SlotProps;

export interface Slots {
  /** Fill a slot, named as in the manifest's `slot` field. */
  register<K extends SlotName>(
    slot: K,
    mount: Mount<SlotProps[K]>,
  ): Disposable;
  /**
   * Fill the slot declared with this `id`. Use it when a manifest declares
   * several entries for one slot, and annotate the props yourself:
   * `(el, { docId }: SlotProps["doc.sidebar"]) => …`.
   */
  register<
    Props extends object = Record<string, unknown>,
    Id extends string = string,
  >(
    id: Id & (Id extends SlotName ? never : unknown),
    mount: Mount<Props>,
  ): Disposable;
  /** The same, taking the props from a slot: `register<"doc.sidebar">(id, …)`. */
  register<K extends SlotName>(
    id: string,
    mount: Mount<SlotProps[K]>,
  ): Disposable;
}
