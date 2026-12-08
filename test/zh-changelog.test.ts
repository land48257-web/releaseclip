import { test } from "node:test";
import assert from "node:assert/strict";
import { formatClaimChecks, preserveChecks } from "../dist/checklist.js";
import { parseChangelog } from "../dist/changelog.js";
import { buildRenderJob } from "../dist/render-job.js";
import { defaultConfig } from "../dist/project.js";
import { createScript, joinSpoken } from "../dist/draft.js";
import { planBeats } from "../dist/timing.js";

test("joinSpoken inserts a full stop between bare Chinese fragments", () => {
  assert.equal(joinSpoken(["支持 RC", "默认 RC。"]), "支持 RC。默认 RC。");
  assert.equal(joinSpoken(["已经有句号。"]), "已经有句号。");
});

test("feature tables become sections and spec text stays out of the spoken line", () => {
  const doc = parseChangelog(`# 公告

| 时间 | 需求名称 | 描述 | 规格及约束 |
| --- | --- | --- | --- |
| 2026.10 | 在线 VACUUM FULL | 提供在线整理 | 仅集中式 |
|  | 备机读 | 支持 RC | 不是新框架 |
`);
  assert.equal(doc.title, "公告");
  assert.equal(doc.sections.length, 2);
  assert.equal(doc.sections[0]?.heading, "在线 VACUUM FULL");
  assert.deepEqual(doc.sections[0]?.spoken, ["提供在线整理"]);
  assert.deepEqual(doc.sections[0]?.constraints, ["仅集中式"]);
  assert.deepEqual(doc.sections[1]?.spoken, ["支持 RC"]);
  assert.deepEqual(doc.sections[1]?.constraints, ["不是新框架"]);
});

test("口播, 约束, omit, and duration directives change the spoken cut", async () => {
  const doc = parseChangelog(`<!-- releaseclip: hook 6 -->
<!-- releaseclip: disclaimer 非官方 -->
# A < B

- 口播：只讲这一句。
- 约束：不要加客户名

<!-- releaseclip: duration 14 -->
## 加密

- 口播：只影响新数据。
- 约束：仅集中式
- 字幕：短标题
- 排版：默认 RC，也可以改
- 代码：gs_stat()

<!-- releaseclip: omit -->
## 不讲

- 口播：这句不能入片。

<!-- releaseclip: outro -->
<!-- releaseclip: duration 6 -->
## 收束

- 口播：到此为止。
`);
  assert.equal(doc.hookSec, 6);
  assert.equal(doc.disclaimer, "非官方");
  assert.deepEqual(doc.hookSpoken, ["只讲这一句。"]);
  assert.deepEqual(doc.hookConstraints, ["不要加客户名"]);
  assert.equal(doc.sections[0]?.durationSec, 14);
  assert.equal(doc.sections[0]?.caption, "短标题");
  assert.equal(doc.sections[0]?.code, "gs_stat()");
  assert.equal(doc.sections[1]?.omit, true);

  const plan = planBeats(doc);
  assert.deepEqual(
    plan.beats.map((beat) => beat.id),
    ["hook", "point-1", "outro"],
  );
  assert.equal(plan.totalSec, 26);
  assert.match(plan.note, /短于 30 秒/);
  assert.equal(plan.deferred.length, 0);

  const draft = await createScript({
    doc,
    sourceLabel: "changelog.md",
    media: [],
    env: {},
    now: new Date("2026-12-08T00:00:00.000Z"),
    fetchImpl: async () => {
      throw new Error("should not be called");
    },
  });
  assert.match(draft.markdown, /口播稿（未调用模型）/);
  assert.doesNotMatch(draft.markdown, /占位稿/);
  assert.match(draft.markdown, /旁白草稿：只讲这一句。/);
  assert.match(draft.markdown, /旁白草稿：只影响新数据。/);
  assert.match(draft.markdown, /不要讲出范围外的话：\n {2}- 仅集中式/);
  assert.match(draft.markdown, /未排入画面/);
  assert.match(draft.markdown, /不讲（标注为不入片）/);
  assert.doesNotMatch(draft.markdown, /这次要演示：不讲/);
  const narration = draft.markdown
    .split("\n")
    .filter((line) => line.startsWith("- 旁白草稿："))
    .join("\n");
  assert.doesNotMatch(narration, /仅集中式/);
  assert.doesNotMatch(narration, /这句不能入片/);

  const job = buildRenderJob({
    config: defaultConfig("demo"),
    doc,
    fps: 30,
    quality: "high",
    changelog: { path: "changelog.md", present: true, sha256: "abc" },
    script: { path: "script.md", present: true, sha256: "def" },
    provenance: { path: "provenance.md", present: true, sha256: "ghi" },
  });
  const html = job.hyperframes.compositionSketch;
  assert.match(html, /短标题/);
  assert.match(html, /默认 RC，也可以改/);
  assert.match(html, /var step = 1\.55/);
  assert.doesNotMatch(html, /仅集中式/);
  assert.match(html, /gs_stat\(\)/);
  assert.match(html, /非官方/);
  assert.match(html, /A &lt; B/);
  assert.doesNotMatch(html, /这句不能入片/);
  assert.doesNotMatch(html, /<audio[\s>]/i);
});

test("fit keeps a long bulletin inside 60 seconds and names what was left out", () => {
  const sections = Array.from({ length: 8 }, (_, index) => `## 功能${index + 1}\n\n- 一条\n`).join("\n");
  const doc = parseChangelog(`<!-- releaseclip: fit -->\n# 长日志\n\n${sections}`);
  const plan = planBeats(doc);
  assert.equal(plan.beats.filter((beat) => beat.role === "point").length, 6);
  assert.equal(plan.totalSec, 58);
  assert.deepEqual(plan.deferred, ["功能7", "功能8"]);
  assert.match(plan.note, /未排入：功能7、功能8/);
  assert.equal(plan.fitsTarget, false);
});

test("an unknown releaseclip directive fails instead of being read aloud", () => {
  assert.throws(() => parseChangelog("<!-- releaseclip: dance -->\n# 标题\n"), /不认识的 releaseclip 指令/);
});

test("checklist claims follow timed, omitted, and deferred sections", () => {
  const doc = parseChangelog(`<!-- releaseclip: fit -->
# 标题

## 留下
- 口播：留下这一句。
- 约束：仅集中式

<!-- releaseclip: omit -->
## 附录
- 约束：不要念
`);
  const plan = planBeats(doc);
  const checks = formatClaimChecks(doc, plan);
  assert.match(checks, /入片「留下」/);
  assert.match(checks, /范围「留下」：仅集中式/);
  assert.match(checks, /未入片「附录」/);
});

test("preserveChecks keeps a matching tick and a review log", () => {
  const previous = `# 清单

- [x] 入片「留下」：口播只保留这些事实：留下这一句。
- [ ] 另一项

## 复核记录

对照过公告原文。
`;
  const next = `# 清单

- [ ] 入片「留下」：口播只保留这些事实：留下这一句。
- [ ] 另一项
- [ ] 新的一项
`;
  const merged = preserveChecks(previous, next);
  assert.match(merged, /^- \[x\] 入片「留下」/m);
  assert.match(merged, /^- \[ \] 另一项/m);
  assert.match(merged, /^- \[ \] 新的一项/m);
  assert.match(merged, /## 复核记录/);
  assert.match(merged, /对照过公告原文。/);
});
