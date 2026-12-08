import type { ChangelogDoc } from "./changelog.js";
import { planBeats, type Beat } from "./timing.js";

export interface ModelEnv {
  apiKey?: string;
  baseUrl: string;
  model: string;
}

export interface ScriptDraft {
  markdown: string;
  mode: "placeholder" | "model";
  model?: string;
  /** Placeholder copy was taken from lines the editor marked 口播 or 演示. */
  authored?: boolean;
}

export interface CreateScriptInput {
  doc: ChangelogDoc;
  sourceLabel: string;
  media: readonly string[];
  env: NodeJS.ProcessEnv;
  now?: Date;
  fetchImpl?: typeof fetch;
}

const DEFAULT_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_MODEL = "gpt-4o-mini";

export function nonempty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/** Prefer RELEASECLIP_* so a shared OPENAI_API_KEY is not required. */
export function resolveModelEnv(env: NodeJS.ProcessEnv): ModelEnv {
  const apiKey = nonempty(env.RELEASECLIP_API_KEY) ?? nonempty(env.OPENAI_API_KEY);
  const baseUrl = (
    nonempty(env.RELEASECLIP_BASE_URL) ??
    nonempty(env.OPENAI_BASE_URL) ??
    DEFAULT_BASE_URL
  ).replace(/\/+$/, "");
  const model = nonempty(env.RELEASECLIP_MODEL) ?? nonempty(env.OPENAI_MODEL) ?? DEFAULT_MODEL;
  return { apiKey, baseUrl, model };
}

export function assertHttpBaseUrl(baseUrl: string): void {
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error(`接口地址不是合法 URL：${baseUrl}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`接口地址只支持 http 或 https：${baseUrl}`);
  }
}

export async function createScript(input: CreateScriptInput): Promise<ScriptDraft> {
  const modelEnv = resolveModelEnv(input.env);
  const generatedAt = (input.now ?? new Date()).toISOString();
  if (!modelEnv.apiKey) {
    const authored =
      input.doc.hookSpoken.length > 0 || input.doc.sections.some((section) => section.voiceAuthored);
    return {
      mode: "placeholder",
      authored,
      markdown: buildPlaceholder({
        doc: input.doc,
        sourceLabel: input.sourceLabel,
        media: input.media,
        generatedAt,
      }),
    };
  }

  assertHttpBaseUrl(modelEnv.baseUrl);
  const markdown = await requestModelDraft({
    doc: input.doc,
    sourceLabel: input.sourceLabel,
    media: input.media,
    modelEnv: { ...modelEnv, apiKey: modelEnv.apiKey },
    fetchImpl: input.fetchImpl ?? fetch,
  });
  const banner = `<!-- releaseclip: model draft from ${modelEnv.model}. Facts still need human review. -->\n\n`;
  return { mode: "model", model: modelEnv.model, markdown: `${banner}${markdown}\n` };
}

export function buildPlaceholder(input: {
  doc: ChangelogDoc;
  sourceLabel: string;
  media: readonly string[];
  generatedAt: string;
}): string {
  const plan = planBeats(input.doc);
  const mediaBlock =
    input.media.length > 0
      ? input.media.map((item) => `- ${item}`).join("\n")
      : "- （本次没有传入 --media，项目里也还没有登记素材）";

  const sectionTitles = plan.beats.filter((beat) => beat.role === "point").map((beat) => beat.title);
  const beats = plan.beats.map((beat) => formatBeat(beat, sectionTitles)).join("\n\n");
  const authored =
    input.doc.hookSpoken.length > 0 || input.doc.sections.some((section) => section.voiceAuthored);
  const intro = authored
    ? "没有调用大模型。旁白是更新日志里标成「口播」的句子，约束留在稿外，不进画面。发布前仍要人核对事实。这不是成片，也不能直接发布。"
    : "未设置 `RELEASECLIP_API_KEY` 或 `OPENAI_API_KEY`，所以没有调用大模型。下面按更新日志铺成可以先念一遍的句子。旁白草稿等于日志原文，发布前要改成口语。这不是成片，也不能直接发布。";
  const timingExplain = plan.explicit
    ? "秒数来自更新日志里的 `releaseclip` 时长标注。改口播时可以一并改标注。"
    : "秒数是均分的草稿。人对着产品改完以后，节奏通常会变，见 `script.example.md`。";
  const status = authored ? "口播稿（未调用模型）" : "占位稿（未调用模型）";
  const readThrough = authored ? `\n## 口播连读\n\n${readAloud(plan.beats, sectionTitles)}\n` : "";
  const omitted = input.doc.sections.filter((section) => section.omit).map((section) => section.heading);
  const heldBack = [...omitted.map((heading) => `${heading}（标注为不入片）`), ...plan.deferred.map((heading) => `${heading}（未排入 60 秒）`)];
  const heldBackBlock =
    heldBack.length > 0 ? `\n## 未排入画面\n\n${heldBack.map((item) => `- ${item}`).join("\n")}\n` : "";
  return `# 短视频口播草稿

- 状态：${status}
- 来源：${input.sourceLabel}
- 目标：竖屏 9:16，30–60 秒，只做产品演示
- 生成时间：${input.generatedAt}

${intro}

不要写进视频：日志里没有的数字和客户、未发布的承诺、竞品对比、未授权音乐。
${readThrough}
## 节拍

${beats}

## 时长

${plan.note}

${timingExplain}

## 本地素材

${mediaBlock}
${heldBackBlock}
## 下一步

1. 把旁白改成你能在产品里当场演示的句子，删掉做不到的承诺
2. 运行 \`releaseclip checklist\`，按清单核对事实、字幕、素材和音乐授权
3. 运行 \`releaseclip render\` 得到 HyperFrames 交接文件和画面草稿。这一步不会出片
`;
}

export function joinSpoken(lines: readonly string[]): string {
  const cleaned = lines.map((line) => line.trim()).filter((line) => line.length > 0);
  if (cleaned.length === 0) return "（没有可念的原文）";
  return cleaned.map((line) => (/[。！？…]$/.test(line) ? line : `${line}。`)).join("");
}

function spokenFor(beat: Beat, sectionTitles: readonly string[]): string {
  if (beat.spoken.length > 0) return joinSpoken(beat.spoken);
  if (beat.role === "hook") {
    return sectionTitles.length > 0
      ? `${beat.title}。这次要演示：${sectionTitles.join("、")}。`
      : `${beat.title}。更新日志里还没有可讲的小节。`;
  }
  if (beat.role === "outro") return "具体说明以更新日志为准。";
  return "（没有可念的原文）";
}

function readAloud(beats: readonly Beat[], sectionTitles: readonly string[]): string {
  return beats.map((beat) => spokenFor(beat, sectionTitles)).join("\n\n");
}

function formatBeat(beat: Beat, sectionTitles: readonly string[]): string {
  const range = `${beat.startSec}–${beat.endSec} 秒`;
  const spoken = spokenFor(beat, sectionTitles);
  if (beat.role === "hook") {
    const extra =
      beat.sources.length > 0
        ? beat.sources.map((line) => `  - ${line}`).join("\n")
        : "  - （标题下没有补充说明）";
    const visual = beat.visual ?? `产品名与版本「${beat.title}」`;
    return `### 开场（建议 ${range}）

- 画面：${visual}
- 旁白草稿：${spoken}
- 字幕：${beat.caption ?? beat.title}
${aside(beat)}- 日志里的补充说明：
${extra}
- 素材：待指定，见 provenance.md`;
  }

  if (beat.role === "outro") {
    const visual = beat.visual ?? "停在产品界面，不要加音乐";
    return `### 结尾（建议 ${range}）

- 旁白草稿：${spoken}
- 字幕：${beat.caption ?? "保留版本号"}
- 画面：${visual}
${aside(beat)}`.replace(/\n$/, "");
  }

  const visual = beat.visual ?? "对着产品把这一条做一遍。截图或录屏路径记在 provenance.md";
  const showSource = !beat.voiceAuthored && beat.constraints.length === 0;
  const facts = showSource
    ? beat.sources.length > 0
      ? beat.sources.map((line) => `  - ${line}`).join("\n")
      : "  - （这一节没有列出事实。请按标题写成一句能演示的话，不要编造细节）"
    : "";
  return `### ${beat.title}（建议 ${range}）

- 画面：${visual}
- 旁白草稿：${spoken}
- 字幕：${beat.caption ?? beat.title}
${aside(beat)}${showSource ? `- 日志原文：\n${facts}` : ""}`.replace(/\n$/, "");
}

function aside(beat: Beat): string {
  const blocks: string[] = [];
  if (beat.code) blocks.push(`- 画面中的名称：\`${beat.code}\``);
  if (beat.constraints.length > 0) {
    blocks.push(`- 不要讲出范围外的话：`, ...beat.constraints.map((item) => `  - ${item}`));
  }
  if (beat.notes.length > 0) {
    blocks.push(`- 备注（不必念出来）：`, ...beat.notes.map((item) => `  - ${item}`));
  }
  if (blocks.length === 0) return "";
  return `${blocks.join("\n")}\n`;
}

const SYSTEM_PROMPT = `你是产品更新短视频的口播编辑。只根据用户给的更新日志写 30–60 秒竖屏（9:16）产品演示草稿。

规则：
- 用简体中文，Markdown。
- 每个功能点必须能在日志原文里找到。不要编造数字、客户、性能或未发布功能。
- 标成约束、不支持、交付形态的内容不要说成无条件可用。标注为不入片的小节不要写进节拍。
- 这是产品界面演示，不是人物出镜，不要写带货口吻。
- 默认无背景音乐。不要推荐具体歌曲，不要建议从视频网站提取音轨。
- 开头标出「状态：模型草稿（需人工复核）」。
- 按节拍写画面、旁白、字幕。秒数加总要落在 30–60 秒；做不到就删减功能点并说明。
- 不要声称视频已经生成或可以发布。
- 不要用代码围栏包裹全文。`;

async function requestModelDraft(input: {
  doc: ChangelogDoc;
  sourceLabel: string;
  media: readonly string[];
  modelEnv: ModelEnv & { apiKey: string };
  fetchImpl: typeof fetch;
}): Promise<string> {
  const url = `${input.modelEnv.baseUrl}/chat/completions`;
  let response: Response;
  try {
    response = await input.fetchImpl(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.modelEnv.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: input.modelEnv.model,
        temperature: 0.2,
        max_tokens: 2500,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt(input.doc, input.sourceLabel, input.media) },
        ],
      }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`模型调用失败，没有写入口播稿。${reason}`);
  }

  if (!response.ok) {
    const body = (await response.text()).slice(0, 500);
    throw new Error(`模型调用失败（HTTP ${response.status}），没有写入口播稿。${body}`);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("模型调用失败，返回的不是 JSON，没有写入口播稿。");
  }
  const text = stripWrappingFence(messageText(payload));
  if (!text) {
    throw new Error("模型没有返回口播正文，没有写入口播稿。");
  }
  return text;
}

function userPrompt(doc: ChangelogDoc, sourceLabel: string, media: readonly string[]): string {
  const mediaLines = media.length > 0 ? media.map((item) => `- ${item}`).join("\n") : "- （没有本地素材路径）";
  return `来源文件：${sourceLabel}

更新日志如下，只能使用其中的事实：

---
# ${doc.title}

${doc.preamble.map((line) => line).join("\n")}

${doc.sections
  .map((section) => {
    const lines = [
      ...section.spoken.map((line) => `- ${line}`),
      ...section.constraints.map((line) => `- 约束：${line}`),
      ...section.notes.map((line) => `- 备注：${line}`),
    ];
    const flag = section.omit ? "（不入片）" : "";
    return `## ${section.heading}${flag}\n${lines.join("\n")}`;
  })
  .join("\n\n")}
---

可用的本地素材路径：
${mediaLines}

请输出 Markdown 口播草稿。`;
}

function messageText(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return "";
  const first = choices[0];
  if (!first || typeof first !== "object") return "";
  const content = (first as { message?: { content?: unknown } }).message?.content;
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && "text" in part && typeof part.text === "string") return part.text;
      return "";
    })
    .join("\n")
    .trim();
}

export function stripWrappingFence(text: string): string {
  const match = /^```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/.exec(text.trim());
  return match ? match[1].trim() : text.trim();
}
