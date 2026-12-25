// A board is a normal Excalidraw PNG. Read only the scene, without allocating
// a canvas for the imported image or inflating unbounded metadata.
export const maxBytes = 24 * 1024 * 1024;
export const maxElements = 20000;
const keyword = "application/vnd.excalidraw+json\0";
const elements = new Set([
  "rectangle",
  "diamond",
  "ellipse",
  "line",
  "arrow",
  "freedraw",
  "draw",
  "text",
  "image",
  "frame",
  "magicframe",
]);

async function decode(bytes: Uint8Array<ArrayBuffer>) {
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"))
    .getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let length = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) {
      return new Blob(chunks).text();
    }
    length += value.length;
    if (length > maxBytes) {
      await reader.cancel();
      throw Error("The uncompressed drawing exceeds 24 MiB.");
    }
    chunks.push(value);
  }
}

async function pngScene(bytes: Uint8Array<ArrayBuffer>) {
  const view = new DataView(bytes.buffer);
  if (
    bytes.length < 8 ||
    view.getUint32(0) !== 0x89504e47 ||
    view.getUint32(4) !== 0x0d0a1a0a
  ) {
    throw Error("Invalid PNG header.");
  }
  for (let i = 8; i + 12 <= bytes.length; ) {
    const size = view.getUint32(i);
    if (size > bytes.length - i - 12) {
      break;
    }
    const start = i + 8;
    i += size + 12;
    if (view.getUint32(start - 4) !== 0x74455874 || size <= keyword.length) {
      continue; // tEXt
    }
    const data = bytes.subarray(start, start + size);
    if (
      !data
        .subarray(0, keyword.length)
        .every((b, j) => b === keyword.charCodeAt(j))
    ) {
      continue;
    }
    // PNG tEXt stores Latin-1 bytes, not Windows-1252 or UTF-8.
    const parts: string[] = [];
    for (let j = keyword.length; j < data.length; j += 8192) {
      parts.push(String.fromCharCode(...data.subarray(j, j + 8192)));
    }
    const meta = JSON.parse(parts.join(""));
    if (meta.encoding !== "bstring" || typeof meta.encoded !== "string") {
      throw Error("Unsupported Excalidraw PNG metadata.");
    }
    const source = Uint8Array.from(meta.encoded as string, (c) =>
      c.charCodeAt(0),
    );
    return meta.compressed ? decode(source) : new TextDecoder().decode(source);
  }
  throw Error("This PNG has no embedded Excalidraw drawing.");
}

export async function readScene(file: Blob) {
  if (!file.size || file.size > maxBytes) {
    throw Error("Choose a non-empty drawing up to 24 MiB.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const json =
    bytes[0] === 137 ? await pngScene(bytes) : new TextDecoder().decode(bytes);
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    throw Error("The drawing is not valid Excalidraw JSON.");
  }
  validateScene(data);
  return json;
}

// Both imported files and live records cross a trust boundary. Live records
// already contain parsed objects, so validate those without a Blob round trip.
export function validateScene(data: {
  type: string;
  elements: unknown;
  files?: Record<string, LiveFile>;
}) {
  if (data?.type !== "excalidraw" || !Array.isArray(data.elements)) {
    throw Error("Choose an Excalidraw scene or a PNG with an embedded scene.");
  }
  if (data.elements.length > maxElements) {
    throw Error("A drawing can contain up to 20,000 elements.");
  }
  if (
    data.files != null &&
    (typeof data.files !== "object" || Array.isArray(data.files))
  ) {
    throw Error("Invalid drawing files.");
  }
  for (const element of data.elements) {
    if (!elements.has(element?.type)) {
      throw Error(
        "This drawing contains an unsupported element or external embed.",
      );
    }
    if (
      (element.type === "text" && typeof element.text !== "string") ||
      ![element.x, element.y, element.width, element.height].every(
        Number.isFinite,
      )
    ) {
      throw Error("Invalid drawing element.");
    }
    if (
      element.type === "image" &&
      !element.isDeleted &&
      !data.files?.[element.fileId]?.dataURL
    ) {
      throw Error("The drawing is missing an image.");
    }
  }
  const ids = data.elements
    .map((element: { id?: string }) => element.id)
    .filter(Boolean);
  if (new Set(ids).size !== ids.length) {
    throw Error("The drawing contains duplicate element IDs.");
  }
  for (const file of Object.values(data.files ?? {}) as {
    dataURL?: string;
  }[]) {
    if (
      typeof file?.dataURL !== "string" ||
      !/^data:image\/(?:jpeg|png|gif|webp|avif|svg\+xml);base64,/i.test(
        file.dataURL,
      )
    ) {
      throw Error("Only embedded images are supported.");
    }
  }
}

export type Drawing = { png: Blob; width: number; height: number };
export type Pointer = {
  pointer: { x: number; y: number; tool: "pointer" | "laser" };
  button: "down" | "up";
};
export type Participant = Partial<Pointer> & { id: string; username: string };
export type LiveElement = {
  id: string;
  index?: string | null;
  width: number;
  height: number;
  version: number;
  versionNonce: number;
  fileId?: string | null;
  isDeleted?: boolean;
};
export type LiveFile = { id: string; dataURL: string };
export interface BoardEditor {
  setTheme(dark: boolean): void;
  fit(): void;
  isEditing(): boolean;
  settings(): string;
  /** Takes over the background and grid that somebody else has saved. */
  adopt(settings: Record<string, unknown>): void;
  isEditingElement(id: string): boolean;
  onEditEnd(finished: () => void): () => void;
  render(): Promise<Drawing>;
  download(): string;
  snapshot(): string;
  onEdit(changed: () => void): () => void;
  onPointer(send: (event: Pointer) => void): () => void;
  participants(people: Participant[]): void;
  elements(): readonly LiveElement[];
  files(): Record<string, LiveFile>;
  receive(elements: LiveElement[], files: LiveFile[]): void;
  dispose(): void;
}
export type StartEditor = (
  scene: string | undefined,
  dark: boolean,
) => Promise<BoardEditor>;
