import type { Workspace } from "./common.js";

/** Units match viewer.pdf.overlay. The origin is at the top left. */
export interface PDFRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PDFTarget {
  blockId: string;
  /** Identifies this open viewer, attachment and file. */
  viewerId: string;
  /** First page is 0. */
  page: number;
}

export interface PDFView extends PDFTarget {
  kind: "viewer" | "embedded";
  blobId: string;
  pageCount: number;
  width: number;
  height: number;
  visible: PDFRegion;
  textLayer: "loading" | "ready" | "unavailable";
  /** A nonempty native text selection wholly inside this page, up to 4096 units. */
  selection: { text: string; region: PDFRegion } | null;
}

export interface PDFAnnotation {
  /** A stable, caller-supplied ID. Reuse it for retries of the same addition. */
  id: string;
  version: string;
  page: number;
  region: PDFRegion;
  color: "yellow" | "green" | "blue" | "pink";
  /** Up to 512 UTF-16 units of plain text on one line. */
  text: string;
}

interface Options {
  signal?: AbortSignal;
}

/** Requires env.supports("pdf-interaction"), notes.read and pdf.read.
 * Annotations are synced block records and leave the PDF bytes intact. */
export interface PDFInteraction {
  /** Currently visible viewers of this exact PDF attachment. */
  views(
    ws: Workspace,
    docId: string,
    blockId: string,
    options?: Options,
  ): Promise<PDFView[]>;
  /** Wait for a page to appear. A supplied region gets a temporary outline. */
  reveal(
    ws: Workspace,
    docId: string,
    target: PDFTarget & { region?: PDFRegion },
    options?: Options,
  ): Promise<PDFView>;
  /** The calling extension's annotations on this page. */
  annotations(
    ws: Workspace,
    docId: string,
    target: PDFTarget,
    options?: Options,
  ): Promise<PDFAnnotation[]>;
  /** Requires workspace.write and the named page in view. */
  annotate(
    ws: Workspace,
    docId: string,
    input: PDFTarget & Omit<PDFAnnotation, "version">,
    options?: Options,
  ): Promise<PDFAnnotation>;
  /** Requires workspace.write. Pass the exact annotation the user saw. */
  removeAnnotation(
    ws: Workspace,
    docId: string,
    input: Pick<PDFTarget, "blockId" | "viewerId"> & {
      annotation: PDFAnnotation;
    },
    options?: Options,
  ): Promise<{ status: "removed" | "absent" }>;
}

export {};
