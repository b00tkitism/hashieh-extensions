export interface ClipboardAccess {
  readText(): Promise<string>;
  writeText(text: string): Promise<void>;
}
export interface Files {
  /** Invoke during a user gesture. Cancellation returns an empty list. */
  pick(options?: {
    accept?: string[];
    multiple?: boolean;
    signal?: AbortSignal;
  }): Promise<File[]>;
  /** Request a browser download or Android Save as. Rejects on bridge errors.
   * Resolution does not prove a file was written; the user may cancel. */
  save(name: string, data: Blob): Promise<void>;
  share(
    name: string,
    data: Blob,
  ): Promise<"shared" | "cancelled" | "unsupported">;
}
