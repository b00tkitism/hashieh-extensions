import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";

import { aiLimits } from "../packages/api/index.js";

const source = resolve(
  process.env.AFFINE_CHECKOUT ?? join(import.meta.dirname, "../../affine"),
  "packages/frontend/plugin-host/src",
);

test("the limits cannot be changed by a plugin", () => {
  assert.throws(() => (aiLimits.request.outputChars.max = 1), TypeError);
});

test(
  "the limits of the SDK are those of the host",
  { skip: !existsSync(source) && "needs the AFFiNE checkout" },
  () => {
    const file = (name) => readFileSync(join(source, name), "utf8");
    const [ai, tools, plan, schema, proposals] = [
      "ai.ts",
      "ai-tools.ts",
      "ai-plan.ts",
      "ai-schema.ts",
      "ai-proposals.ts",
    ].map(file);
    const number = (text, pattern) => {
      const found = text.match(pattern);
      assert(found, `The host no longer has ${pattern}`);
      return Number(found[1].replaceAll("_", ""));
    };
    /** A number of `export const <name> = Object.freeze({ ... })`. */
    const member = (text, name, key) =>
      number(
        text.match(new RegExp(`const ${name} = [^;]*?\\}`))[0],
        new RegExp(`\\b${key}: ([\\d_]+)`),
      );
    const request = (key) => member(ai, "aiLimits", key);
    const tool = (key) => member(tools, "aiToolLimits", key);
    const fallback = (key) =>
      number(ai, new RegExp(`request\\.${key},\\s*([\\d_]+)`));
    const planned = (who, key) =>
      number(plan, new RegExp(`${who}: \\{[^}]*\\b${key}: ([\\d_]+)`));

    assert.deepEqual(aiLimits.request, {
      contextItems: request("contextItems"),
      contextLabelChars: number(ai, /item\.label\.length > ([\d_]+)/),
      inputChars: request("inputChars"),
      maxInputChars: request("maxInputChars"),
      outputChars: {
        default: fallback("maxOutputChars"),
        max: request("outputChars"),
      },
      timeoutMs: {
        default: fallback("timeoutMs"),
        max: request("timeoutMs"),
      },
      maxDurationMs: {
        default: fallback("maxDurationMs"),
        max: request("maxDurationMs"),
      },
      runningPerPlugin: request("perPlugin"),
      running: request("total"),
    });
    assert.deepEqual(aiLimits.tool, {
      perPlugin: tool("perPlugin"),
      registered: tool("registered"),
      runningPerPlugin: tool("runningPerPlugin"),
      running: tool("running"),
      descriptionChars: number(tools, /description\.length > ([\d_]+)/),
      inputBytes: tool("inputBytes"),
      outputBytes: tool("outputBytes"),
      timeoutMs: tool("timeoutMs"),
    });
    assert.deepEqual(aiLimits.schema, {
      bytes: number(schema, /copyAIJson\(input, ([\d_]+), 32\)/),
      nodes: number(schema, /nodes <= ([\d_]+)/),
      depth: number(schema, /depth <= ([\d_]+)/),
      stringChars: number(schema, /count\(maxLength, ([\d_]+)\)/),
      arrayItems: number(schema, /count\(maxItems, ([\d_]+)\)/),
    });
    for (const [name, who] of [
      ["proposal", "chat"],
      ["review", "plugin"],
    ]) {
      assert.deepEqual(aiLimits[name], {
        summaryChars: number(plan, /summary = z[^;]*\.max\(([\d_]+)\)/),
        documents: planned(who, "documents"),
        operations: planned(who, "operations"),
        planBytes: planned(who, "planBytes"),
        waitMs: number(proposals, /const lifeMs = ([\d_]+)/),
      });
    }
  },
);
