import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(root, "dist", "cli.js");

function run(args: string[]) {
  const env = { ...process.env };
  for (const key of [
    "RELEASECLIP_API_KEY",
    "OPENAI_API_KEY",
    "RELEASECLIP_BASE_URL",
    "OPENAI_BASE_URL",
    "RELEASECLIP_MODEL",
    "OPENAI_MODEL",
  ]) {
    delete env[key];
  }
  return spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", env });
}

test("help lists the four commands", () => {
  const result = run(["--help"]);
  assert.equal(result.status, 0, result.stderr);
  for (const name of ["init", "script", "checklist", "render"]) {
    assert.match(result.stdout, new RegExp(`\\b${name}\\b`));
  }
});

test("runtime dependency is only commander", () => {
  const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as {
    dependencies?: Record<string, string>;
  };
  assert.deepEqual(Object.keys(pkg.dependencies ?? {}), ["commander"]);
});

test("source does not spawn a renderer or a publisher", () => {
  const srcDir = path.join(root, "src");
  const source = readdirSync(srcDir)
    .filter((name) => name.endsWith(".ts"))
    .map((name) => readFileSync(path.join(srcDir, name), "utf8"))
    .join("\n");
  assert.doesNotMatch(source, /node:child_process|from ["']child_process["']/);
  assert.doesNotMatch(source, /moneyprinter/i);
});

test("init, script, checklist, and render run without a network call", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "releaseclip-"));
  try {
    const created = run(["init", dir]);
    assert.equal(created.status, 0, created.stderr);
    assert.match(created.stdout, /已创建项目/);

    for (const name of [
      "releaseclip.json",
      "changelog.md",
      "review-checklist.md",
      "provenance.md",
      "script.example.md",
      "render-job.example.json",
      "media/.gitkeep",
    ]) {
      assert.equal(readFileSync(path.join(dir, name), "utf8").length > 0, true, name);
    }
    assert.equal(exists(path.join(dir, "script.md")), false);

    const blocked = run(["init", dir]);
    assert.notEqual(blocked.status, 0);
    assert.match(blocked.stderr, /releaseclip\.json/);

    const script = run(["script", "--project", dir, "--media", "media/my-shot.png"]);
    assert.equal(script.status, 0, script.stderr);
    assert.match(script.stdout, /占位稿/);
    assert.doesNotMatch(script.stderr, /正在调用模型/);
    const scriptText = readFileSync(path.join(dir, "script.md"), "utf8");
    assert.match(scriptText, /占位稿（未调用模型）/);
    assert.match(scriptText, /旁白草稿：岚记 1\.4\.0。这次要演示：新增：批量改期、改进：导出周报、修复。/);
    assert.match(scriptText, /新增：批量改期/);
    assert.match(scriptText, /改进：导出周报/);
    assert.match(scriptText, /修复/);
    assert.match(scriptText, /media\/my-shot\.png/);
    assert.doesNotMatch(scriptText, /模型草稿/);

    const provenance = readFileSync(path.join(dir, "provenance.md"), "utf8");
    assert.match(provenance, /media\/my-shot\.png/);
    assert.match(provenance, /默认不配乐/);

    const again = run(["script", "--project", dir, "--media", "media/my-shot.png"]);
    assert.equal(again.status, 0, again.stderr);
    const provenanceAgain = readFileSync(path.join(dir, "provenance.md"), "utf8");
    assert.equal(provenanceAgain.split("media/my-shot.png").length, 2);

    const checklist = run(["checklist", "--project", dir]);
    assert.equal(checklist.status, 0, checklist.stderr);
    const checklistText = readFileSync(path.join(dir, "review-checklist.md"), "utf8");
    assert.match(checklistText, /## 事实/);
    assert.match(checklistText, /## 字幕与画面文字/);
    assert.match(checklistText, /## 素材来源/);
    assert.match(checklistText, /## 音乐与音效授权/);
    assert.match(checklistText, /YouTube/);
    assert.match(checklistText, /不上传、不代发/);
    assert.match(checklistText, /更新日志小节数：3/);
    assert.match(checklistText, /media\/my-shot\.png/);
    assert.doesNotMatch(checklistText, /\{\{/);

    const render = run(["render", "--project", dir]);
    assert.equal(render.status, 0, render.stderr);
    assert.match(render.stdout, /未渲染/);
    assert.match(render.stdout, /没有调用 HyperFrames/);
    assert.match(render.stdout, /npx hyperframes render/);
    const job = JSON.parse(readFileSync(path.join(dir, "render-job.json"), "utf8")) as {
      releaseclip: { status: string; executed: boolean; hyperframesInvoked: boolean };
      video: { durationHintSec: number; fitsTarget: boolean; width: number; height: number };
      audio: { music: string };
      hyperframes: {
        invoked: boolean;
        repository: string;
        compositionSketch: string;
        producer: { createRenderJob: { fps: number; quality: string } };
      };
      scenes: Array<{ title: string }>;
      inputs: { script: { present: boolean; sha256: string | null }; changelog: { sha256: string | null } };
    };
    assert.equal(job.releaseclip.status, "not-rendered");
    assert.equal(job.releaseclip.executed, false);
    assert.equal(job.releaseclip.hyperframesInvoked, false);
    assert.equal(job.hyperframes.invoked, false);
    assert.equal(job.hyperframes.repository, "https://github.com/heygen-com/hyperframes");
    assert.equal(job.hyperframes.producer.createRenderJob.fps, 30);
    assert.equal(job.hyperframes.producer.createRenderJob.quality, "draft");
    assert.equal(job.video.durationHintSec, 34);
    assert.equal(job.video.fitsTarget, true);
    assert.equal(job.video.width, 1080);
    assert.equal(job.video.height, 1920);
    assert.equal(job.audio.music, "none");
    assert.equal(job.scenes.length, 5);
    assert.equal(job.scenes[1]?.title, "新增：批量改期");
    assert.equal(job.inputs.script.present, true);
    assert.equal(typeof job.inputs.changelog.sha256, "string");
    assert.match(job.hyperframes.compositionSketch, /data-width="1080"/);
    assert.match(job.hyperframes.compositionSketch, /data-height="1920"/);
    assert.match(job.hyperframes.compositionSketch, /__timelines\["releaseclip"\]/);
    assert.doesNotMatch(job.hyperframes.compositionSketch, /data-no-timeline/);
    assert.match(job.hyperframes.compositionSketch, /Noto Sans CJK SC/);
    assert.doesNotMatch(job.hyperframes.compositionSketch, /<audio[\s>]/i);
    const composition = readFileSync(path.join(dir, "composition/index.html"), "utf8");
    assert.match(composition, /岚记 1\.4\.0/);
    assert.match(render.stdout, /画面草稿/);

    const badQuality = run(["render", "--project", dir, "--quality", "ultra"]);
    assert.notEqual(badQuality.status, 0);
    assert.match(badQuality.stderr, /quality/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("script fails when the changelog is missing and does not write a draft", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "releaseclip-missing-"));
  try {
    assert.equal(run(["init", dir]).status, 0);
    rmSync(path.join(dir, "changelog.md"));
    const result = run(["script", "--project", dir]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /找不到更新日志/);
    assert.equal(exists(path.join(dir, "script.md")), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("init refuses to write the scaffold into its own source tree", () => {
  const result = run(["init", root]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /源码仓库/);
});

test("checked-in render example is a handoff, not a finished video", () => {
  const example = JSON.parse(readFileSync(path.join(root, "templates", "render-job.example.json"), "utf8")) as {
    releaseclip: { status: string; executed: boolean };
    hyperframes: { producer: { createRenderJob: { entryFile: string } } };
    scenes: unknown[];
    nextSteps: unknown[];
    audio: { music: string };
  };
  assert.equal(example.releaseclip.status, "not-rendered");
  assert.equal(example.releaseclip.executed, false);
  assert.equal(example.audio.music, "none");
  assert.equal(example.hyperframes.producer.createRenderJob.entryFile, "index.html");
  assert.ok(example.scenes.length >= 2);
  assert.ok(example.nextSteps.length >= 1);
});

function exists(file: string): boolean {
  try {
    readFileSync(file);
    return true;
  } catch {
    return false;
  }
}
