import { test } from "node:test";
import assert from "node:assert/strict";
import { parseChangelog } from "../dist/changelog.js";
import { createScript, resolveModelEnv, stripWrappingFence } from "../dist/draft.js";
import { planBeats } from "../dist/timing.js";

const sample = `# 示例 1.0

发布日期：2026-04-01

\`\`\`
## 这不是小节
\`\`\`

## 新增：导出

1. 导出本地文件

正文不要丢
`;

test("changelog parser keeps title, preamble, real headings, and list items", () => {
  const doc = parseChangelog(sample);
  assert.equal(doc.title, "示例 1.0");
  assert.deepEqual(doc.preamble, ["发布日期：2026-04-01"]);
  assert.equal(doc.sections.length, 1);
  assert.equal(doc.sections[0]?.heading, "新增：导出");
  assert.deepEqual(doc.sections[0]?.bullets, ["导出本地文件"]);
  assert.deepEqual(doc.sections[0]?.body, ["正文不要丢"]);
});

test("a changelog with no headings still becomes one section", () => {
  const doc = parseChangelog("修了筛选条对比度。\n");
  assert.equal(doc.sections.length, 1);
  assert.equal(doc.sections[0]?.heading, "更新内容");
  assert.deepEqual(doc.sections[0]?.body, ["修了筛选条对比度。"]);
});

test("beat plan tells the editor when the even split misses 30–60 seconds", () => {
  const plan = planBeats(parseChangelog(sample));
  assert.equal(plan.totalSec, 18);
  assert.equal(plan.fitsTarget, false);
  assert.match(plan.note, /短于 30 秒/);
});

test("placeholder mode does not call fetch", async () => {
  let called = false;
  const draft = await createScript({
    doc: parseChangelog(sample),
    sourceLabel: "changelog.md",
    media: [],
    env: { RELEASECLIP_API_KEY: "   ", OPENAI_API_KEY: "" },
    now: new Date("2026-12-08T00:00:00.000Z"),
    fetchImpl: async () => {
      called = true;
      return new Response("should not be called");
    },
  });
  assert.equal(called, false);
  assert.equal(draft.mode, "placeholder");
  assert.match(draft.markdown, /占位稿（未调用模型）/);
  assert.match(draft.markdown, /新增：导出/);
  assert.match(draft.markdown, /导出本地文件/);
});

test("model mode posts to the OpenAI-compatible endpoint and keeps the returned draft", async () => {
  let seenUrl = "";
  let seenAuth = "";
  let seenModel = "";
  const draft = await createScript({
    doc: parseChangelog("# 示例 1.0\n\n## 修复\n\n- 筛选条对比度\n\n## 另一处\n\n- 第二条\n\n## 第三处\n\n- 第三条\n"),
    sourceLabel: "changelog.md",
    media: ["media/a.png"],
    env: {
      RELEASECLIP_API_KEY: "test-key",
      OPENAI_API_KEY: "should-not-win",
      RELEASECLIP_BASE_URL: "https://example.invalid/v1/",
      RELEASECLIP_MODEL: "stub-model",
    },
    fetchImpl: async (url, init) => {
      seenUrl = String(url);
      const headers = init?.headers as Record<string, string>;
      seenAuth = headers.Authorization;
      seenModel = JSON.parse(String(init?.body)).model;
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "```markdown\n# 短视频口播草稿\n\n状态：模型草稿（需人工复核）\n```" } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    },
  });

  assert.equal(seenUrl, "https://example.invalid/v1/chat/completions");
  assert.equal(seenAuth, "Bearer test-key");
  assert.equal(seenModel, "stub-model");
  assert.equal(draft.mode, "model");
  assert.match(draft.markdown, /model draft from stub-model/);
  assert.match(draft.markdown, /状态：模型草稿（需人工复核）/);
  assert.doesNotMatch(draft.markdown, /```/);
});

test("a failed model response does not become a placeholder", async () => {
  await assert.rejects(
    () =>
      createScript({
        doc: parseChangelog("# 示例\n\n## 修复\n\n- 一处\n"),
        sourceLabel: "changelog.md",
        media: [],
        env: { OPENAI_API_KEY: "test-key", OPENAI_BASE_URL: "http://127.0.0.1:9/v1" },
        fetchImpl: async () => new Response("unauthorized", { status: 401 }),
      }),
    /HTTP 401/,
  );
});

test("RELEASECLIP_API_KEY wins over OPENAI_API_KEY and blank values are unset", () => {
  const preferred = resolveModelEnv({
    RELEASECLIP_API_KEY: "clip",
    OPENAI_API_KEY: "openai",
    RELEASECLIP_BASE_URL: "https://llm.example/v1",
    OPENAI_MODEL: "fallback-model",
  });
  assert.equal(preferred.apiKey, "clip");
  assert.equal(preferred.baseUrl, "https://llm.example/v1");
  assert.equal(preferred.model, "fallback-model");

  const blank = resolveModelEnv({ RELEASECLIP_API_KEY: "  ", OPENAI_API_KEY: "\n" });
  assert.equal(blank.apiKey, undefined);
  assert.equal(blank.baseUrl, "https://api.openai.com/v1");
  assert.equal(blank.model, "gpt-4o-mini");
});

test("stripWrappingFence leaves ordinary markdown alone", () => {
  assert.equal(stripWrappingFence("# 标题\n\n正文"), "# 标题\n\n正文");
});
