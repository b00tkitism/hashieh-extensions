import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const history = new Set([
  "getCopilotSessions",
  "getCopilotHistories",
  "getCopilotHistoryIds",
  "getCopilotRecentSessions",
  "getCopilotSession",
]);

/** Use a real native panel beside one synthetic note. The only history it
 * can fetch during this test is the fixed chat below. Nothing is sent to AI. */
export async function openSyntheticChat(page, expect, mobile) {
  const timeout = 30000;
  await page.bringToFront();
  const ws = await page.evaluate(() => capabilityFixture.workspace());
  assert.equal(ws.kind, "cloud");
  const ready = (ids) =>
    expect
      .poll(
        () =>
          page.evaluate((keys) => capabilityFixture.containsNotes(keys), ids),
        { timeout },
      )
      .toBe(true);
  await ready([]);
  const workspaceId = ws.id;
  const docId = await page.evaluate(() =>
    capabilityFixture.createConversationNote(),
  );
  await ready([docId]);
  const sessionId = randomUUID();
  const question = "Synthetic question · پرسش";
  const answer = "Synthetic answer · پاسخ";
  const now = new Date().toISOString();
  const messages = [
    {
      id: randomUUID(),
      role: "user",
      content: question,
      createdAt: now,
      attachments: [],
      scopeSnapshot: {
        resolvedAt: now,
        selectors: [{ kind: "document", id: docId, name: "Skipped context" }],
        requiredDocIds: [docId],
        requiredArtifactIds: [],
      },
      streamObjects: [],
    },
    {
      id: randomUUID(),
      role: "assistant",
      content: answer,
      createdAt: now,
      attachments: [],
      scopeSnapshot: null,
      streamObjects: [
        { type: "reasoning", textDelta: "Excluded metadata" },
        { type: "text-delta", textDelta: answer },
      ],
    },
  ];
  const session = {
    sessionId,
    workspaceId,
    docId,
    parentSessionId: null,
    promptName: "Chat With AFFiNE AI",
    action: false,
    pinned: true,
    title: "Synthetic conversation",
    createdAt: now,
    updatedAt: now,
    messages,
  };
  const chats = {
    pageInfo: {
      hasNextPage: false,
      hasPreviousPage: false,
      startCursor: "one",
      endCursor: "one",
    },
    edges: [{ cursor: "one", node: session }],
  };
  const blocked = [];
  const observed = new Set();
  const graphql = "**/graphql";
  const models = "**/api/copilot/**";
  const intercept = async (route) => {
    const req = route.request();
    if (req.method() !== "POST") return route.fallback();
    let payload;
    try {
      const type = req.headers()["content-type"];
      if (type?.startsWith("multipart/form-data")) {
        const data = await new Response(req.postDataBuffer(), {
          headers: { "content-type": type },
        }).formData();
        const operations = data.get("operations");
        if (typeof operations !== "string")
          throw new Error("Missing operation");
        payload = JSON.parse(operations);
      } else {
        payload = req.postDataJSON();
      }
      if (!payload || Array.isArray(payload))
        throw new Error("Expected one GraphQL operation");
    } catch {
      blocked.push("Unreadable request");
      return route.abort();
    }
    const { variables, query } = payload;
    const operationName =
      payload.operationName ??
      payload.name ??
      query?.match(/\b(?:query|mutation)\s+(\w+)/)?.[1];
    if (history.has(operationName)) {
      observed.add(operationName);
      const scope =
        variables?.workspaceId === workspaceId &&
        (!variables.docId || variables.docId === docId) &&
        (!variables.options?.sessionId ||
          variables.options.sessionId === sessionId) &&
        (!variables.sessionId || variables.sessionId === sessionId);
      return route.fulfill({
        json: {
          data: {
            currentUser: {
              copilot: {
                chats: scope ? chats : { ...chats, edges: [] },
              },
            },
          },
        },
      });
    }
    if (
      /(?:create|send|generate|retry|stream|submit|execute).*copilot|copilot.*(?:create|send|generate|retry|stream|submit|execute)/i.test(
        operationName,
      ) ||
      (/\bmutation\b/.test(query) && /copilot/i.test(query))
    ) {
      blocked.push(operationName);
      return route.abort();
    }
    return route.fallback();
  };
  const prevent = (route) => {
    const req = route.request();
    if (
      req.method() !== "GET" ||
      /\/(?:chat|generate|stream|run)\b/.test(new URL(req.url()).pathname)
    )
      blocked.push(req.method());
    return route.abort();
  };
  const panel = page
    .locator("ai-chat-content")
    .filter({ hasText: question })
    .first();
  const close = async () => {
    if (mobile) {
      const root = page.getByTestId("mobile-ai-chat");
      if (await root.isVisible())
        await root.locator("header button").first().click();
      await expect(root).toHaveCount(0, { timeout });
    } else {
      await page.evaluate(() =>
        capabilityFixture.workbenchSidebar("tools", false),
      );
    }
    if (!mobile) {
      await expect.poll(
        () => page.evaluate(async () => (await capabilityFixture.workbenchLayout()).tools), { timeout }
      ).toBe(false);
    }
    const input = panel.getByTestId("chat-panel-input");
    await expect.poll(async () => {
      if (!await input.isVisible()) return true;
      return input.evaluate(el => {
        const {left,right,top,bottom}=el.getBoundingClientRect();
        return left>=innerWidth || right<=0 || top>=innerHeight || bottom<=0;
      });
    }, { timeout }).toBe(true);
  };
  await page.route(models, prevent);
  await page.route(graphql, intercept);
  const cleanup = async () => {
    try {
      await close();
    } finally {
      await page.unroute(graphql, intercept);
      await page.unroute(models, prevent);
    }
    assert.deepEqual(blocked, [], "Unexpected AI generation request");
  };
  try {
    await page.evaluate((id) => capabilityFixture.goToNote(id), docId);
    await expect(
      page
        .locator("editor-host")
        .filter({ hasText: "Conversation source" })
        .first(),
    ).toBeVisible({ timeout });
    await expect
      .poll(
        async () =>
          page.evaluate(
            (id) =>
              capabilityFixture
                .readInstances()
                .then((items) =>
                  items.some(
                    (item) =>
                      item.docId === id &&
                      item.active &&
                      item.ready &&
                      item.role === "editor",
                  ),
                ),
            docId,
          ),
        { timeout },
      )
      .toBe(true);
    assert(
      await page.evaluate(() => capabilityFixture.openConversationPanel()),
      "Native chat did not open",
    );
    await expect(panel.getByTestId("chat-panel-input")).toBeVisible({
      timeout,
    });
    assert(
      observed.has("getCopilotHistories"),
      "Native panel did not fetch test history",
    );
    return {
      workspaceId,
      docId,
      sessionId,
      question,
      answer,
      panel,
      close,
      cleanup,
    };
  } catch (error) {
    await cleanup().catch(() => {});
    throw error;
  }
}
