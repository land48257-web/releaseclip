import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fillTemplate, formatClaimChecks, formatMediaList, localDate, preserveChecks } from "./checklist.js";
import { parseChangelog } from "./changelog.js";
import { planBeats } from "./timing.js";
import { assertHttpBaseUrl, createScript, resolveModelEnv } from "./draft.js";
import { packageRoot, templatesDir } from "./paths.js";
import {
  defaultConfig,
  fileExists,
  loadProject,
  mergeMedia,
  projectConfigPath,
  readProject,
  resolveInProject,
  saveProject,
  toProjectPath,
  type ProjectConfig,
} from "./project.js";
import { addMediaToProvenance } from "./provenance.js";
import { buildRenderJob, parseFps, parseQuality, sha256Text, type InputRecord } from "./render-job.js";

export interface CommandResult {
  lines: string[];
}

export async function initProject(options: {
  dir: string;
  name?: string;
  force: boolean;
  now?: Date;
}): Promise<CommandResult> {
  const projectDir = path.resolve(options.dir);
  if (await isCliSourceTree(projectDir)) {
    throw new Error(
      "这个目录是 releaseclip 的源码仓库。请指定一个新目录，例如：releaseclip init ./demo",
    );
  }

  const configPath = projectConfigPath(projectDir);
  if ((await fileExists(configPath)) && !options.force) {
    throw new Error(`目录里已有 ${configPath}。要覆盖模板请加 --force。`);
  }

  await mkdir(projectDir, { recursive: true });
  const existing = await readProject(projectDir);
  const name = options.name?.trim() || existing?.name || path.basename(projectDir);
  const config = defaultConfig(name);
  if (existing) config.media = existing.media;
  const wrote: string[] = [];
  const skipped: string[] = [];

  const copy = async (templateName: string, targetName: string, contents?: string) => {
    const target = path.join(projectDir, targetName);
    const body = contents ?? (await readFile(path.join(templatesDir(), templateName), "utf8"));
    await writeProjectFile(target, body, options.force, wrote, skipped);
  };

  await copy("changelog.md", config.paths.changelog);
  await copy("provenance.md", config.paths.provenance);
  await copy("script.example.md", "script.example.md");
  await copy("render-job.example.json", "render-job.example.json");

  const changelogText = await readFile(path.join(projectDir, config.paths.changelog), "utf8");
  const checklist = fillTemplate(
    await readFile(path.join(templatesDir(), "review-checklist.md"), "utf8"),
    checklistVars(config.name, config, changelogText, config.media, options.now),
  );
  await copy("review-checklist.md", config.paths.checklist, checklist);

  const mediaDir = path.join(projectDir, config.paths.mediaDir);
  await mkdir(mediaDir, { recursive: true });
  await writeProjectFile(
    path.join(mediaDir, ".gitkeep"),
    "本地截图和录屏放在这里。不要提交含有客户数据或密钥的文件。\n",
    options.force,
    wrote,
    skipped,
  );

  await saveProject(projectDir, config);
  wrote.push(configPath);

  const lines = [
    `已创建项目：${projectDir}`,
    `写入：${wrote.map((file) => path.relative(projectDir, file) || file).join("、")}`,
  ];
  if (skipped.length > 0) {
    lines.push(`已存在，未覆盖：${skipped.map((file) => path.relative(projectDir, file)).join("、")}`);
  }
  if (options.force) {
    lines.push("使用了 --force，同名模板已覆盖。");
  }
  lines.push(
    "示例更新日志写的是虚构产品「岚记」。换成你自己的 changelog.md 后再生成口播。",
    `下一步：releaseclip script --project ${projectDir}`,
  );
  return { lines };
}

export async function writeScript(options: {
  projectDir: string;
  changelog?: string;
  out?: string;
  media: readonly string[];
  env: NodeJS.ProcessEnv;
  now?: Date;
  fetchImpl?: typeof fetch;
}): Promise<CommandResult> {
  const projectDir = path.resolve(options.projectDir);
  const config = await loadProject(projectDir);
  const changelogPath = resolveInProject(projectDir, options.changelog ?? config.paths.changelog);
  const outPath = resolveInProject(projectDir, options.out ?? config.paths.script);
  const provenancePath = resolveInProject(projectDir, config.paths.provenance);

  let changelogText: string;
  try {
    changelogText = await readFile(changelogPath, "utf8");
  } catch (error) {
    if (isEnoent(error)) {
      throw new Error(
        `找不到更新日志：${changelogPath}\n可以先运行 releaseclip init <目录>，或用 --changelog 指定文件。`,
      );
    }
    throw error;
  }

  const doc = parseChangelog(changelogText);
  const modelEnv = resolveModelEnv(options.env);
  if (modelEnv.apiKey) {
    assertHttpBaseUrl(modelEnv.baseUrl);
    console.error(`正在调用模型：${modelEnv.baseUrl}（模型 ${modelEnv.model}）。失败时不会写入口播稿。`);
  }
  const media = mergeMedia(
    config.media,
    options.media.map((item) => toProjectPath(projectDir, item)),
  );
  config.media = media;
  if (await fileExists(projectConfigPath(projectDir))) {
    await saveProject(projectDir, config);
  }

  if (await fileExists(provenancePath)) {
    const provenance = await readFile(provenancePath, "utf8");
    await writeFile(provenancePath, addMediaToProvenance(provenance, media), "utf8");
  }

  const draft = await createScript({
    doc,
    sourceLabel: path.basename(changelogPath),
    media,
    env: options.env,
    now: options.now,
    fetchImpl: options.fetchImpl,
  });
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, draft.markdown.endsWith("\n") ? draft.markdown : `${draft.markdown}\n`, "utf8");

  if (draft.mode === "placeholder") {
    return {
      lines: [
        draft.authored ? `已写入口播稿：${outPath}` : `已写入口播占位稿：${outPath}`,
        "未设置 RELEASECLIP_API_KEY 或 OPENAI_API_KEY，没有调用模型。",
        `下一步：releaseclip checklist --project ${projectDir}`,
      ],
    };
  }
  return {
    lines: [
      `已按模型草稿写入口播：${outPath}`,
      `模型：${draft.model ?? ""}`,
      "请人工对照更新日志核对事实。模型稿不是复核结果。",
      `下一步：releaseclip checklist --project ${projectDir}`,
    ],
  };
}

export async function writeChecklist(options: {
  projectDir: string;
  out?: string;
  now?: Date;
}): Promise<CommandResult> {
  const projectDir = path.resolve(options.projectDir);
  const config = await loadProject(projectDir);
  const changelogPath = resolveInProject(projectDir, config.paths.changelog);
  let changelogText: string;
  try {
    changelogText = await readFile(changelogPath, "utf8");
  } catch (error) {
    if (isEnoent(error)) {
      throw new Error(`找不到更新日志：${changelogPath}`);
    }
    throw error;
  }

  const media = mergeMedia(config.media, await listMediaDir(projectDir, config));
  const template = await readFile(path.join(templatesDir(), "review-checklist.md"), "utf8");
  const filled = fillTemplate(template, checklistVars(config.name, config, changelogText, media, options.now));
  const outPath = resolveInProject(projectDir, options.out ?? config.paths.checklist);
  let previous = "";
  if (await fileExists(outPath)) previous = await readFile(outPath, "utf8");
  const markdown = preserveChecks(previous, filled.endsWith("\n") ? filled : `${filled}\n`);
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, markdown.endsWith("\n") ? markdown : `${markdown}\n`, "utf8");
  return {
    lines: [
      `已写入复核清单：${outPath}`,
      "清单不会自动打勾。事实、字幕、素材来源和音乐授权都要人看。",
    ],
  };
}

export async function writeRenderHandoff(options: {
  projectDir: string;
  out?: string;
  fps: string;
  quality: string;
}): Promise<CommandResult> {
  const projectDir = path.resolve(options.projectDir);
  const config = await loadProject(projectDir);
  const fps = parseFps(options.fps);
  const quality = parseQuality(options.quality);
  const changelogPath = resolveInProject(projectDir, config.paths.changelog);
  let changelogText: string;
  try {
    changelogText = await readFile(changelogPath, "utf8");
  } catch (error) {
    if (isEnoent(error)) throw new Error(`找不到更新日志：${changelogPath}`);
    throw error;
  }

  const scriptPath = resolveInProject(projectDir, config.paths.script);
  const provenancePath = resolveInProject(projectDir, config.paths.provenance);
  const job = buildRenderJob({
    config,
    doc: parseChangelog(changelogText),
    fps,
    quality,
    changelog: await inputRecord(config.paths.changelog, changelogPath),
    script: await inputRecord(config.paths.script, scriptPath),
    provenance: await inputRecord(config.paths.provenance, provenancePath),
    externalEncode: await readExternalEncode(projectDir),
  });
  const outPath = resolveInProject(projectDir, options.out ?? config.paths.renderJob);
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(job, null, 2)}\n`, "utf8");
  const compositionPath = resolveInProject(projectDir, config.paths.composition);
  await mkdir(path.dirname(compositionPath), { recursive: true });
  const sketch = job.hyperframes.compositionSketch;
  await writeFile(compositionPath, sketch.endsWith("\n") ? sketch : `${sketch}\n`, "utf8");

  return {
    lines: [
      `已写入交接配置（未渲染）：${outPath}`,
      `已写入画面草稿：${compositionPath}`,
      job.externalEncode
        ? `本命令没有调用 HyperFrames，也没有生成 MP4。另行核验的成片见 ${job.externalEncode.file}。`
        : "本命令没有调用 HyperFrames，也没有生成 MP4。",
      "下一步：",
      ...job.nextSteps.map((step, index) => `${index + 1}. ${step}`),
    ],
  };
}

async function readExternalEncode(projectDir: string): Promise<
  | { file: string; producer: string; quality: string; note: string }
  | undefined
> {
  let raw: string;
  try {
    raw = await readFile(path.join(projectDir, "encode.json"), "utf8");
  } catch (error) {
    if (isEnoent(error)) return undefined;
    throw error;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("encode.json 不是合法 JSON。");
  }
  if (!parsed || typeof parsed !== "object") return undefined;
  const record = parsed as { file?: unknown; producer?: unknown; quality?: unknown; note?: unknown };
  if (typeof record.file !== "string" || typeof record.producer !== "string") return undefined;
  return {
    file: record.file,
    producer: record.producer,
    quality: typeof record.quality === "string" ? record.quality : "high",
    note:
      typeof record.note === "string"
        ? record.note
        : "另行渲染的成片。releaseclip 命令本身没有编码。",
  };
}

function checklistVars(
  projectName: string,
  config: ProjectConfig,
  changelogText: string,
  media: readonly string[],
  now?: Date,
): Record<string, string> {
  const doc = parseChangelog(changelogText);
  const plan = planBeats(doc);
  return {
    PROJECT: projectName,
    DATE: localDate(now),
    CHANGELOG: config.paths.changelog,
    SCRIPT: config.paths.script,
    PROVENANCE: config.paths.provenance,
    SECTION_COUNT: String(doc.sections.length),
    TIMED_COUNT: String(plan.beats.filter((beat) => beat.role === "point").length),
    TIMING_NOTE: plan.note,
    CLAIM_CHECKS: formatClaimChecks(doc, plan),
    MEDIA_LIST: formatMediaList(media),
  };
}

async function inputRecord(relativePath: string, absolutePath: string): Promise<InputRecord> {
  try {
    const text = await readFile(absolutePath, "utf8");
    return { path: relativePath, present: true, sha256: sha256Text(text) };
  } catch (error) {
    if (isEnoent(error)) return { path: relativePath, present: false, sha256: null };
    throw error;
  }
}

async function listMediaDir(projectDir: string, config: ProjectConfig): Promise<string[]> {
  const dir = resolveInProject(projectDir, config.paths.mediaDir);
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (error) {
    if (isEnoent(error)) return [];
    throw error;
  }
  return names
    .filter((name) => name !== ".gitkeep" && !name.startsWith("."))
    .sort()
    .map((name) => toProjectPath(projectDir, path.join(dir, name)));
}

async function writeProjectFile(
  target: string,
  contents: string,
  force: boolean,
  wrote: string[],
  skipped: string[],
): Promise<void> {
  if (!force && (await fileExists(target))) {
    skipped.push(target);
    return;
  }
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, contents, "utf8");
  wrote.push(target);
}

async function isCliSourceTree(dir: string): Promise<boolean> {
  if (path.resolve(dir) !== path.resolve(packageRoot())) return false;
  try {
    const pkg = JSON.parse(await readFile(path.join(dir, "package.json"), "utf8")) as {
      name?: string;
      bin?: { releaseclip?: string };
    };
    return pkg.name === "releaseclip" && Boolean(pkg.bin?.releaseclip);
  } catch {
    return false;
  }
}

function isEnoent(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "ENOENT");
}
