import type { DocHandle, Json, StorageMap } from "@affine-ext/api";
import { maxBytes, maxElements, readScene } from "./scene";

type Shape = {
  id: string;
  type: string;
  index?: string;
  fileId?: string;
  isDeleted?: boolean;
};
type ImageFile = { dataURL: string; id: string };
type Scene = {
  elements: Shape[];
  files?: Record<string, ImageFile>;
  appState?: Record<string, Json>;
};
type Patch = {
  put: Shape[];
  remove: string[];
  images: Record<string, string>;
  settings: Record<string, Json>;
};
export type Revision = {
  id: string;
  parents: string[];
  source: string;
  name: string;
  time: number;
};
type Records = StorageMap & {
  keys?(): string[];
  entries(): Record<string, Json>;
};

// Older clients can still write through ext(). A V10 client also reads that
// namespace when a document was edited before its host was upgraded.
export function journal(doc: DocHandle, id: string): Records {
  const legacy: Records = doc.ext(id);
  const records = doc.records?.(id);
  if (!records) {
    return legacy;
  }
  return {
    keys: () => [
      ...new Set([
        ...records.keys(),
        ...(legacy.keys?.() ?? Object.keys(legacy.entries())),
      ]),
    ],
    get: (key) => records.get(key) ?? legacy.get(key),
    set: (key, value) => records.set(key, value),
    delete: (key) => {
      records.delete(key);
      if (legacy.get(key) !== undefined) {
        legacy.delete(key);
      }
    },
    entries: () => ({ ...legacy.entries(), ...records.entries() }),
  };
}

export function history(records: Records) {
  const revisions = new Map<string, Revision>();
  const parents = new Set<string>();
  for (const key of records.keys?.() ?? Object.keys(records.entries())) {
    if (!key.startsWith("revision:")) {
      continue;
    }
    const revision = records.get(key) as Revision;
    if (
      !revision ||
      typeof revision.id !== "string" ||
      key !== `revision:${revision.id}` ||
      !Array.isArray(revision.parents) ||
      !revision.parents.every((id) => typeof id === "string") ||
      typeof revision.name !== "string" ||
      typeof revision.source !== "string" ||
      !Number.isFinite(revision.time)
    ) {
      throw Error("Invalid whiteboard history.");
    }
    revisions.set(revision.id, revision);
    for (const parent of revision.parents) {
      parents.add(parent);
    }
  }
  const heads = [...revisions.keys()].filter((id) => !parents.has(id)).sort();
  return { revisions, heads };
}

// Replay each change once, in causal order. Independent edits commute.
// Simultaneous changes to a single shape use the same tie-break on every
// peer; both original revisions remain available from History.
export async function replay(records: Records, heads: string[]) {
  const { revisions } = history(records);
  const seen = new Set<string>();
  const pending = new Set<string>();
  const stack = heads.toSorted().reverse();
  const shapes = new Map<string, Shape>();
  const images = new Map<string, string>();
  const appState = Object.create(null);
  while (stack.length) {
    const id = stack.at(-1)!;
    if (seen.has(id)) {
      stack.pop();
      continue;
    }
    const revision = revisions.get(id);
    if (!revision) {
      throw Error("A drawing revision has not synced yet.");
    }
    if (!pending.has(id)) {
      pending.add(id);
      for (const parent of revision.parents.toSorted().reverse()) {
        if (pending.has(parent)) {
          throw Error("Invalid whiteboard history.");
        }
        stack.push(parent);
      }
      continue;
    }
    stack.pop();
    pending.delete(id);
    seen.add(id);
    const patch = records.get(`changes:${id}`) as Patch;
    if (!patch || !Array.isArray(patch.put) || !Array.isArray(patch.remove)) {
      throw Error("The changes for this drawing have not synced yet.");
    }
    for (const key of patch.remove) {
      shapes.delete(key);
    }
    for (const shape of patch.put) {
      shapes.set(shape.id, shape);
    }
    for (const [file, hash] of Object.entries(patch.images)) {
      images.set(file, hash);
    }
    Object.assign(appState, patch.settings);
  }
  if (shapes.size > maxElements) {
    throw Error(
      "The combined drawing exceeds 20,000 elements. Open each revision separately.",
    );
  }
  const elements = [...shapes.values()];
  if (elements.every((shape) => typeof shape.index === "string")) {
    elements.sort((a, b) =>
      a.index! < b.index! ? -1 : a.index! > b.index! ? 1 : 0,
    );
  }
  const files: Record<string, ImageFile> = Object.create(null);
  let bytes = 0;
  for (const { fileId } of elements) {
    if (fileId && !files[fileId]) {
      const file = records.get(`image:${images.get(fileId)}`) as ImageFile;
      if (!file?.dataURL || (bytes += file.dataURL.length) > maxBytes) {
        throw Error(
          "A drawing image is unavailable or the combined drawing is too large.",
        );
      }
      files[fileId] = { ...file, id: fileId };
    }
  }
  const scene = { type: "excalidraw", version: 2, elements, files, appState };
  return readScene(new Blob([JSON.stringify(scene)]));
}

async function imageKey(data: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(data),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export type Basis = {
  heads: string[];
  scene: string;
  source: string;
  name: string;
};

// Prepare before entering the native transaction. Only the changed shapes,
// deletions and new images are added to Yjs. Keep full editable PNGs portable.
export async function prepareRevision(scene: string, basis?: Basis) {
  const writes = new Map<string, Json>();
  const add = async (id: string, next: Scene, previous?: Scene) => {
    const before = new Map(
      previous?.elements.map((shape) => [shape.id, shape]),
    );
    const patch: Patch = {
      put: [],
      remove: [],
      images: Object.create(null),
      settings: Object.create(null),
    };
    for (const shape of next.elements) {
      if (shape.isDeleted) {
        continue;
      }
      if (!shape.id) {
        throw Error("The drawing contains an element without an ID.");
      }
      if (JSON.stringify(before.get(shape.id)) !== JSON.stringify(shape)) {
        patch.put.push(shape);
      }
      before.delete(shape.id);
      const file = shape.fileId;
      if (file && !patch.images[file]) {
        const image = next.files?.[file];
        if (image && image.dataURL !== previous?.files?.[file]?.dataURL) {
          const hash = await imageKey(image.dataURL);
          patch.images[file] = hash;
          writes.set(`image:${hash}`, image);
        }
      }
    }
    patch.remove = [...before.keys()];
    for (const [key, value] of Object.entries(next.appState ?? {})) {
      if (JSON.stringify(previous?.appState?.[key]) !== JSON.stringify(value)) {
        patch.settings[key] = value;
      }
    }
    writes.set(`changes:${id}`, patch);
  };
  const previous: Scene | undefined = basis && JSON.parse(basis.scene);
  const parents = basis?.heads.slice() ?? [];
  if (basis && previous && !parents.length) {
    const id = `original:${basis.source}`;
    await add(id, previous);
    writes.set(`revision:${id}`, {
      id,
      source: basis.source,
      parents: [],
      name: basis.name,
      time: 0,
    });
    parents.push(id);
  }
  const id = crypto.randomUUID();
  await add(id, JSON.parse(scene), previous);
  // The backend accepts updates up to 32 MiB. Leave room for Yjs framing
  // and native block properties, including on the first legacy edit.
  if (new Blob([JSON.stringify([...writes])]).size > 28 * 1024 * 1024) {
    throw Error(
      "The combined changes are too large. Save a copy to keep your edits.",
    );
  }
  return {
    id,
    heads: basis?.heads,
    write(records: Records, source: string, name: string) {
      for (const [key, value] of writes) {
        if (!key.startsWith("image:") || records.get(key) === undefined) {
          records.set(key, value);
        }
      }
      records.set(`revision:${id}`, {
        id,
        source,
        parents,
        name,
        time: Date.now(),
      });
    },
  };
}
