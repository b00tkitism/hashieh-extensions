import type { AIToolContext, Block, PluginContext } from "@affine-ext/api";
import { isBacklink } from "./backlinks";

const documentLimit = 32;
const blockLimit = 4000;
const textLimit = 1_048_576;
const resultBytes = 24_000;
const string = (maxLength: number) => ({ type: "string" as const, maxLength });

function unavailable(code = "stale_context") {
  return Object.assign(new Error("Backlink source unavailable"), { name: "AIError", code });
}

function excerpt(text: string, maximum: number) {
  return text.toWellFormed().slice(0, maximum).toWellFormed();
}

async function backlinks(
  ctx: PluginContext,
  blockId: string,
  limit: number,
  cursor: number,
  scope: AIToolContext,
) {
  const { signal, workspaceId, docId } = scope;
  const workspace = ctx.workspaces.current;
  if (!workspace || workspace.id !== workspaceId || workspace.activeDocId !== docId) {
    throw unavailable();
  }
  const watched = new Set([docId]);
  let changed = false;
  const changes = ctx.docs.onDidChange(workspace, (event) => {
    if (watched.has(event.docId)) changed = true;
  });
  const check = () => {
    signal.throwIfAborted();
    if (
      changed ||
      ctx.workspaces.current?.id !== workspaceId ||
      ctx.workspaces.current.activeDocId !== docId
    )
      throw unavailable();
  };
  try {
    check();
    if (!(await ctx.docs.canRead(workspace, docId, { signal }))) {
      throw unavailable("permission_denied");
    }
    check();
    const listed = ctx.docs.list(workspace);
    const others = listed.filter((id) => id !== docId);
    const selected = [docId, ...others.slice(cursor, cursor + documentLimit - 1)];
    const nextCursor =
      cursor + documentLimit - 1 < others.length ? cursor + documentLimit - 1 : null;
    let complete = cursor === 0 && listed.length <= documentLimit;
    const allowed: string[] = [];
    for (let offset = 0; offset < selected.length; offset += 4) {
      check();
      const batch = selected.slice(offset, offset + 4);
      const permissions = await Promise.all(
        batch.map((id) => ctx.docs.canRead(workspace, id, { signal })),
      );
      check();
      for (const [index, id] of batch.entries()) {
        if (permissions[index]) {
          allowed.push(id);
          watched.add(id);
        } else {
          complete = false;
        }
      }
    }
    let seenTarget = false;
    let unique = true;
    let blocksRead = 0;
    let characters = 0;
    let scannedDocuments = 0;
    const candidates: { doc: string; block: Block; scoped: boolean }[] = [];
    let bytes = 0;
    for await (const snapshot of ctx.docs.scan(workspace, {
      ids: allowed,
      signal,
      textRuns: true,
      concurrency: 2,
    })) {
      check();
      scannedDocuments++;
      if (snapshot.status !== "ready") {
        complete = false;
        continue;
      }
      for (const block of snapshot.blocks) {
        blocksRead++;
        characters += block.text.length;
        if (blocksRead > blockLimit || characters > textLimit) {
          complete = false;
          break;
        }
        if (block.id === blockId) {
          if (snapshot.id === docId) seenTarget = true;
          else unique = false;
        }
        if (
          block.text.length > 32_768 ||
          (block.textRuns?.length ?? 0) > 1024 ||
          (block.textRuns ?? []).reduce(
            (size, run) => size + (typeof run.insert === "string" ? run.insert.length : 0),
            0,
          ) > 32_768
        ) {
          complete = false;
          continue;
        }
        const scoped = isBacklink(block, blockId, (target) => target === docId);
        if (scoped || isBacklink(block, blockId, (target) => !target)) {
          if (candidates.length < 100) {
            candidates.push({
              doc: snapshot.id,
              block: {
                id: block.id,
                text: excerpt(block.text, 512),
                flavour: block.flavour,
                children: [],
                props: {},
              },
              scoped,
            });
          } else complete = false;
        }
      }
      if (blocksRead > blockLimit || characters > textLimit) break;
    }
    check();
    if (!seenTarget) throw unavailable("tool_unavailable");
    const visible = new Set(ctx.docs.list(workspace));
    if (visible.size !== listed.length || listed.some((id) => !visible.has(id))) complete = false;
    const legacy = unique && complete;
    const unscopedOmitted = candidates.some((candidate) => !candidate.scoped && !legacy);
    const results: { docId: string; blockId: string; title: string; text: string; url: string }[] =
      [];
    for (const candidate of candidates) {
      check();
      if (!candidate.scoped && !legacy) continue;
      if (results.length >= limit) {
        complete = false;
        break;
      }
      if (!visible.has(candidate.doc)) {
        complete = false;
        continue;
      }
      const result = {
        docId: candidate.doc,
        blockId: candidate.block.id,
        title: excerpt(ctx.docs.title(workspace, candidate.doc) ?? "", 200),
        text: candidate.block.text,
        url: `/workspace/${encodeURIComponent(workspaceId)}/${encodeURIComponent(candidate.doc)}?mode=page&blockIds=${encodeURIComponent(candidate.block.id)}`,
      };
      const size = new TextEncoder().encode(JSON.stringify(result)).length;
      if (
        size + bytes > resultBytes ||
        result.url.length > 2048 ||
        result.docId.length > 256 ||
        result.blockId.length > 256
      ) {
        complete = false;
        continue;
      }
      bytes += size;
      results.push(result);
    }
    const sources = [...new Set([docId, ...results.map((result) => result.docId)])];
    const permissions = await Promise.all(
      sources.map((id) => ctx.docs.canRead(workspace, id, { signal })),
    );
    check();
    const verified = new Set(sources.filter((_, index) => permissions[index]));
    if (!verified.has(docId)) throw unavailable("permission_denied");
    const permitted = results.filter((result) => verified.has(result.docId));
    if (permitted.length !== results.length) complete = false;
    return {
      targetDocId: docId,
      targetBlockId: blockId,
      results: permitted,
      complete,
      scannedDocuments,
      nextCursor,
      unscopedOmitted,
    };
  } finally {
    changes.dispose();
  }
}

export function registerBacklinkTool(ctx: PluginContext) {
  return ctx.ai.registerTool({
    id: "backlinks",
    description:
      "Find incoming links to a block in the focused document. Return permission-checked excerpts and relative source links from a bounded local scan. Continue with nextCursor when present. complete=false means partial results; unscopedOmitted means ambiguous legacy links were withheld. Never claim there are no other backlinks from partial results.",
    kind: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["blockId"],
      properties: {
        blockId: { ...string(256), minLength: 1 },
        limit: { type: "integer", minimum: 1, maximum: 20 },
        cursor: { type: "integer", minimum: 0, maximum: 1_000_000 },
      },
    },
    outputSchema: {
      type: "object",
      additionalProperties: false,
      required: [
        "targetDocId",
        "targetBlockId",
        "results",
        "complete",
        "scannedDocuments",
        "nextCursor",
        "unscopedOmitted",
      ],
      properties: {
        targetDocId: string(256),
        targetBlockId: string(256),
        complete: { type: "boolean" },
        nextCursor: {
          oneOf: [{ type: "integer", minimum: 0, maximum: 1_000_000 }, { type: "null" }],
        },
        unscopedOmitted: { type: "boolean" },
        scannedDocuments: { type: "integer", minimum: 0, maximum: documentLimit },
        results: {
          type: "array",
          maxItems: 20,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["docId", "blockId", "title", "text", "url"],
            properties: {
              docId: string(256),
              blockId: string(256),
              title: string(200),
              text: string(512),
              url: string(2048),
            },
          },
        },
      },
    },
    run(input, scope) {
      const args = input as { blockId: string; limit?: number; cursor?: number };
      return backlinks(ctx, args.blockId, args.limit ?? 10, args.cursor ?? 0, scope);
    },
  });
}
