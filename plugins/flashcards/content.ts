import type { Block, DocHandle } from "@hashieh-ext/api";
import { readQuestion } from "./halves";

export type Cloze = { text: string; offset: number };

// Keep the full note readable. Only mask the answer in the review prompt.
// If the original occurrence moved, recover it only when unambiguous.
export function mask(text: string, gap: Cloze) {
  let start = gap.offset;
  if (!gap.text) return;
  if (!text.startsWith(gap.text, start)) {
    start = text.indexOf(gap.text);
    if (start < 0 || text.lastIndexOf(gap.text) !== start) return;
  }
  return text.slice(0, start) + "[…]" + text.slice(start + gap.text.length);
}

export function content(doc: DocHandle, block: Block) {
  const saved = readQuestion(doc.records(block.id));
  const question = String(saved.question ?? "");
  const gap = saved.cloze;
  if (gap) {
    const front = mask(block.text, gap);
    return { question: front ?? question, answer: block.text, invalid: !front };
  }
  if (saved.children) {
    const seen = new Set([block.id]);
    const lines: string[] = [];
    function walk(parent: Block, depth: number) {
      if (depth > 32) return;
      for (const id of parent.children) {
        if (seen.has(id)) continue;
        const child = doc.block(id);
        if (!child) continue;
        seen.add(id);
        if (child.text) lines.push("  ".repeat(depth) + child.text);
        walk(child, depth + 1);
      }
    }
    walk(block, 0);
    const prompt = String(saved.prompt ?? block.text);
    return {
      question: prompt,
      answer: lines.join("\n"),
      invalid: !lines.length || !prompt.trim(),
    };
  }
  const { answer } = saved;
  if (typeof answer === "string") {
    return {
      question,
      answer,
      invalid: !answer.trim() || saved.answerSource !== block.text,
    };
  }
  return { question, answer: block.text, invalid: !block.text.trim() };
}
