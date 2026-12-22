import type { Disposable } from "./common.js";

export interface BlobState {
  confirmed?: boolean;
  needUpload: boolean;
  needDownload: boolean;
  downloading: boolean;
  uploading: boolean;
  overSize: boolean;
  errorMessage?: string | null;
  retryAt?: number;
}
export interface Blobs {
  watch(key: string, callback: (state: BlobState) => void): Disposable;
  retry(key: string): Promise<void>;
  listLocal(): Promise<{ key: string; size: number; mime: string }[]>;
  get(key: string): Promise<Blob | undefined>;
  put(value: Blob): Promise<string>;
}
