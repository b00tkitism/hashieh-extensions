import type { Json } from "./common.js";
import type { BlockPosition, CustomBlock } from "./custom-blocks.js";
import type { Database, NewDatabase } from "./database.js";

export type TextStyle = {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  link?: string | null;
};
/** Native page blocks added by the "native-blocks" feature. */
export type CalloutColor =
  | "default" | "red" | "orange" | "yellow" | "green"
  | "teal" | "blue" | "purple" | "grey";
export type NativePageBlock =
  | {
      flavour: "affine:callout";
      /** Convenience for a first child paragraph. Edit that child afterwards.
       * With no text or children the callout starts with an empty paragraph. */
      text?: string;
      props?: {
        icon?: { type: "emoji"; unicode: string };
        backgroundColorName?: CalloutColor;
      };
    }
  | {
      flavour: "affine:latex";
      /** A nonblank equation up to 10,000 UTF-16 units. */
      props: { latex: string };
    };

type CardStyle = "vertical" | "horizontal" | "list" | "cube";
/**
 * Blocks that a plugin can put into a note. Those from "affine:divider" on need
 * `env.supports("page-blocks")`, have no `text` or `children`, and older hosts
 * throw "invalid" for them.
 *
 * Files are named by the key that `storage.blobs.put` returned. Another file
 * has to be read with `storage.blobs.get` before, or be in the note already.
 * Notes and things on the canvas must exist, or this throws "not_found".
 */
export type NewBlock =
  | NativePageBlock
  | ({ text?: string } & (
      | {
          flavour: "affine:paragraph";
          props?: {
            type?: "text" | "quote" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
          };
        }
      | {
          flavour: "affine:list";
          props?: {
            type?: "todo" | "bulleted" | "numbered" | "toggle";
            checked?: boolean;
          };
        }
      | { flavour: "affine:code"; props?: { language?: string } }
    ))
  | { flavour: "affine:divider"; props?: Record<string, never> }
  | {
      flavour: "affine:image";
      props: {
        sourceId: string;
        caption?: string;
        /** In pixels. By default as large as the picture. */
        width?: number;
        height?: number;
      };
    }
  | {
      flavour: "affine:attachment";
      props: {
        sourceId: string;
        name: string;
        /** Known from the file by default. */
        size?: number;
        type?: string;
        caption?: string;
        /** Show the content instead of a card, for types that can be shown. */
        embed?: boolean;
      };
    }
  | {
      flavour: "affine:bookmark";
      props: {
        /** http or https. AFFiNE loads a missing title and description. */
        url: string;
        title?: string | null;
        description?: string | null;
        caption?: string | null;
        style?: CardStyle;
      };
    }
  | {
      /** A card for another note. */
      flavour: "affine:embed-linked-doc";
      props: {
        pageId: string;
        /** Shown instead of the title of the note. */
        title?: string;
        description?: string;
        caption?: string | null;
        style?: CardStyle;
      };
    }
  | {
      /** Shows a frame, group or another thing of this note's canvas. */
      flavour: "affine:surface-ref";
      props: { reference: string; caption?: string };
    }
  | {
      /**
       * Only directly in a note. Short rows are filled up. `Block.props.cells`
       * has the same form. An update compares by position, so concurrent typing
       * in cells that stay the same survives.
       */
      flavour: "affine:table";
      props: { cells: string[][] };
    }
  | {
      /** Only directly in a note. Change it with `DocHandle.database`. */
      flavour: "affine:database";
      props?: NewDatabase;
    };
type PropsOf<T> = T extends { props?: infer P } ? Partial<NonNullable<P>> : never;
type ExistingBlockPatch = PropsOf<
  Exclude<NewBlock, NativePageBlock | { flavour: "affine:database" }>
>;
export type NativeBlockPatch = PropsOf<NativePageBlock>;
export type BlockPatch = ExistingBlockPatch | NativeBlockPatch;
export interface TextRun {
  insert: Json;
  attributes?: Record<string, Json>;
}
export interface Block {
  id: string;
  flavour: string;
  text: string;
  /** Present when the read requested textRuns. */
  textRuns?: TextRun[];
  children: string[];
  /** The stored fields. After a rename, those of your own blocks still have the
   * old names and types, so read `custom` for them. */
  props: Record<string, Json>;
  /** This plugin's `DocHandle.records(id).entries()`. Present when the read
   * requested records, and empty without any. */
  records?: Record<string, Json>;
  /** This plugin's shared texts that are not empty, by key. Present with
   * `records`, on hosts with `env.supports("shared-text")`. */
  texts?: Record<string, string>;
  /**
   * What `DocHandle.customBlock(id)` returns, with the fields that this plugin
   * registered. Missing for other blocks, and if the stored fields do not match
   * the spec. Available with `env.supports("doc-reads")`.
   */
  custom?: CustomBlock;
}
/**
 * The style of new text, such as bold, a link or a plugin's inline mark.
 *
 * - "none", the default: plain text.
 * - "left": like the character before it, as if the user typed there.
 * - "replaced": like the first character it replaces, or "left" if it replaces
 *   nothing.
 *
 * Mentions, formulas and footnotes are never copied.
 */
export type InheritStyle = "none" | "left" | "replaced";
export interface TextEdit {
  id: string;
  start: number;
  expected: string;
  replacement: string;
  inherit?: InheritStyle;
}
/** Native blocks and text of one document. */
export interface DocBlocks {
  blocks(): Block[];
  block(id: string): Block | undefined;
  /**
   * Change the text to this value. Only the part that differs is replaced, in
   * the style of what it replaces, so other people's concurrent edits elsewhere
   * in the block and all other formatting survive. Two people who replace the
   * same part at the same time still get both versions. For several small edits
   * use `applyTextEdits`.
   */
  setText(block: string, text: string): void;
  textRuns(block: string): TextRun[];
  replaceText(
    block: string,
    start: number,
    length: number,
    text: string,
    options?: { inherit?: InheritStyle },
  ): void;
  /** Inside transact. All offsets refer to the original text. */
  applyTextEdits(edits: TextEdit[]): void;
  formatText(
    block: string,
    start: number,
    length: number,
    style: TextStyle,
  ): void;
  parent(id: string): string | undefined;
  /**
   * Call this and the methods below inside transact. With
   * `env.supports("doc-edits")` they also work while the note is not open.
   * Older hosts throw "unavailable" then.
   *
   * You can go on with a new block at once: every method of this handle takes
   * its ID in the same transaction, also as a parent or as the place for
   * another block. Older hosts throw "unavailable" or "not_found" for some.
   *
   * What another device deletes or moves at the same time can leave blocks
   * outside of the page. blocks() still lists them, but nobody sees them, so
   * nothing can go beside or into one: that throws "not_found".
   */
  insertBlock(parent: string, block: NewBlock, before?: string): string;
  /** Changes the given props. The others stay as they are. */
  updateBlock(id: string, patch: ExistingBlockPatch): void;
  /** Callouts and equations require `native-blocks`. Pass the unmodified
   * block snapshot you read. Only fields in the patch are compared. A change
   * there throws `stale`, leaving the block untouched. */
  updateBlock(id: string, patch: NativeBlockPatch, expected: Block): void;
  /**
   * The rows, columns and views of a block with the flavour "affine:database".
   * Needs `env.supports("databases")`.
   */
  database(id: string): Database;
  /**
   * Moves a native block, or a custom one of this plugin, with everything in
   * it. With `env.supports("page-blocks")` this and deleteBlock take every block
   * of a page, but not notes, what lies on the canvas, or other plugins' blocks. Lines that the user indented below a custom block stay where they are,
   * unless it has `children`.
   */
  moveBlock(id: string, parent: string, before?: string): void;
  moveBlock(id: string, to: BlockPosition): void;
  /**
   * Deletes a native block, or a custom one of this plugin. Lines that the user
   * indented below a custom block without `children` stay. A block with blocks in it needs
   * `recursive`. With `expected`, a custom block from customBlock(), it throws
   * `stale` if the block changed since.
   */
  deleteBlock(
    id: string,
    options?: { recursive?: boolean; expected?: CustomBlock },
  ): void;
}
