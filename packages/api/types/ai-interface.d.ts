import type { Disposable, Workspace } from "./common.js";

/** Offered in chat on demand. No draft or conversation content reaches the provider. */
export interface AIContextSource {
  id: string;
  title: string;
  provide(signal: AbortSignal): string | Promise<string>;
}

/** A reusable prompt. After preview the user may append it to the native draft. */
export interface AIReusableAction {
  id: string;
  title: string;
  prepare(signal: AbortSignal): string | Promise<string>;
}

export interface AIArtifactPart {
  kind: "paragraph" | "heading" | "quote" | "code";
  text: string;
}

export interface AIArtifact {
  /** Inserted as a heading before the body, if the user approves insertion. */
  title: string;
  parts: readonly AIArtifactPart[];
}

export interface AIArtifactProvider {
  id: string;
  title: string;
  preview(signal: AbortSignal): AIArtifact | Promise<AIArtifact>;
}

/** Feature ai-interface, permission ai.interface. All registrations end with this workspace session. */
export interface AIInterface {
  registerContextSource(ws: Workspace, source: AIContextSource): Disposable;
  registerAction(ws: Workspace, action: AIReusableAction): Disposable;
  registerArtifact(ws: Workspace, provider: AIArtifactProvider): Disposable;
}
