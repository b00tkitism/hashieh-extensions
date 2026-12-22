import type { Disposable, Workspace } from "./common.js";

export interface Search {
  query(
    ws: Workspace,
    text: string,
    options?: { prefer?: "local" | "remote" },
  ): Promise<
    {
      docId: string;
      title: string;
      score: number;
      blockId?: string;
      blockContent?: string;
    }[]
  >;
  registerContentProvider(
    fn: (req: {
      workspace: string;
      docId: string;
      blockId: string;
      blobId?: string;
    }) => string | Promise<string>,
  ): Disposable;
}
