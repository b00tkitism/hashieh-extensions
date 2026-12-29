import type { Workspace } from "./common.js";
import type { CanvasBounds } from "./canvas.js";

/** Only native page embeds. The host checks the target before displaying the
 * source and again after approval. Captions are plain text up to 500 units. */
export type NativeEmbed = (
  | {
      flavour: "affine:embed-synced-doc";
      /** A different, readable note in this workspace. */
      props: { pageId: string };
    }
  | {
      flavour: "affine:embed-github";
      /** A canonical HTTPS issue or pull request URL. */
      props: {
        url: string;
        style?: "horizontal" | "vertical" | "list" | "cube";
      };
    }
  | {
      flavour:
        | "affine:embed-youtube"
        | "affine:embed-figma"
        | "affine:embed-loom"
        | "affine:embed-iframe";
      /** A supported HTTPS share URL. Never supply an iframe source. */
      props: { url: string };
    }
  | {
      flavour: "affine:embed-html";
      /** Up to 4,096 units of inert formatting. No attributes or scripts. */
      props: { html: string };
    }
) & { props: { caption?: string | null } };

export interface NativeEmbedRef {
  blockId: string;
  /** Opaque. Expires on a change to this embed or loss of access. */
  version: string;
}
export interface NativeEmbedState extends NativeEmbedRef {
  block: NativeEmbed;
}
export type CanvasEmbed =
  | NativeEmbed
  | {
      flavour: "affine:embed-linked-doc";
      props: {
        pageId: string;
        caption?: string | null;
        style?: "horizontal" | "vertical" | "list" | "cube" | "horizontalThin";
      };
    }
  | {
      flavour: "affine:bookmark";
      props: {
        url: string;
        caption?: string | null;
        style?: "horizontal" | "vertical" | "list" | "cube";
      };
    };
export interface CanvasEmbedState extends NativeEmbedRef {
  block: CanvasEmbed;
}
interface CallOptions {
  signal?: AbortSignal;
}

/** Requires env.supports("native-embeds") and notes.read. Cloud calls need
 * current access. Writes require workspace.write and each website embed needs
 * embeds.external. The user can decline or close any request. */
export interface NativeEmbeds {
  /** The following three calls require native-canvas-elements. Use
   * CanvasContent.element for placement, rotation, grouping and locks. */
  getCanvas(
    ws: Workspace,
    docId: string,
    blockId: string,
    options?: CallOptions,
  ): Promise<CanvasEmbedState>;
  requestCanvasInsert(
    ws: Workspace,
    docId: string,
    request: { bounds: CanvasBounds; block: CanvasEmbed },
    options?: CallOptions,
  ): Promise<{ status: "inserted"; blockId: string } | { status: "cancelled" }>;
  requestCanvasUpdate(
    ws: Workspace,
    docId: string,
    request: NativeEmbedRef & { block: CanvasEmbed },
    options?: CallOptions,
  ): Promise<{ status: "updated"; blockId: string } | { status: "cancelled" }>;
  get(
    ws: Workspace,
    docId: string,
    blockId: string,
    options?: CallOptions,
  ): Promise<NativeEmbedState>;
  requestInsert(
    ws: Workspace,
    docId: string,
    request: { parent: string; before?: string; block: NativeEmbed },
    options?: CallOptions,
  ): Promise<{ status: "inserted"; blockId: string } | { status: "cancelled" }>;
  /** Supply a block of the same flavour with its source. Omitted captions and
   * styles stay as they are. Set caption to null to remove it. */
  requestUpdate(
    ws: Workspace,
    docId: string,
    request: NativeEmbedRef & { block: NativeEmbed },
    options?: CallOptions,
  ): Promise<{ status: "updated"; blockId: string } | { status: "cancelled" }>;
}
