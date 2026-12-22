export type Json =
  | null
  | boolean
  | number
  | string
  | Json[]
  | { [key: string]: Json };
export interface Disposable {
  dispose(): void;
}
export interface Workspace {
  id: string;
  activeDocId?: string;
}
export type Platform = "web" | "mobile" | "desktop" | "android" | "ios";
