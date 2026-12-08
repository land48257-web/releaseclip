import { createHash } from "node:crypto";
import type { ChangelogDoc } from "./changelog.js";
import type { ProjectConfig } from "./project.js";
import { planBeats, type Beat } from "./timing.js";

export interface InputRecord {
  path: string;
  present: boolean;
  sha256: string | null;
}

export interface RenderJob {
  schemaVersion: 1;
  releaseclip: {
    tool: "releaseclip";
    kind: "hyperframes-handoff";
    status: "not-rendered";
    executed: false;
    hyperframesInvoked: false;
    note: string;
  };
  inputs: {
    changelog: InputRecord;
    script: InputRecord;
    provenance: InputRecord;
  };
  video: {
    aspect: "9:16";
    width: number;
    height: number;
    fps: number;
    quality: "draft" | "standard" | "high";
    durationHintSec: number;
    durationTargetSec: { min: number; max: number };
    fitsTarget: boolean;
    timingNote: string;
  };
  audio: {
    music: "none";
    voiceover: "unspecified";
    reason: string;
  };
  hyperframes: {
    repository: string;
    docs: string;
    requiredByHyperframes: string;
    invoked: false;
    suggestedCommands: string[];
    producer: {
      package: "@hyperframes/producer";
      createRenderJob: {
        fps: number;
        quality: "draft" | "standard" | "high";
        format: "mp4";
        entryFile: "index.html";
        videoFrameFormat: "png";
      };
      fieldNotes: Record<string, string>;
    };
    compositionAttributes: string[];
    compositionSketch: string;
  };
  scenes: Array<{
    id: string;
    role: Beat["role"];
    title: string;
    startSec: number;
    endSec: number;
    sources: string[];
  }>;
  nextSteps: string[];
}

export function sha256Text(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export function buildRenderJob(input: {
  config: ProjectConfig;
  doc: ChangelogDoc;
  fps: number;
  quality: "draft" | "standard" | "high";
  changelog: InputRecord;
  script: InputRecord;
  provenance: InputRecord;
}): RenderJob {
  const plan = planBeats(input.doc);
  const scenes = plan.beats.map((beat) => ({
    id: beat.id,
    role: beat.role,
    title: beat.title,
    startSec: beat.startSec,
    endSec: beat.endSec,
    sources: beat.sources,
  }));

  return {
    schemaVersion: 1,
    releaseclip: {
      tool: "releaseclip",
      kind: "hyperframes-handoff",
      status: "not-rendered",
      executed: false,
      hyperframesInvoked: false,
      note: "交接说明。releaseclip 没有渲染帧，没有调用 HyperFrames，也没有上传。",
    },
    inputs: {
      changelog: input.changelog,
      script: input.script,
      provenance: input.provenance,
    },
    video: {
      aspect: "9:16",
      width: input.config.width,
      height: input.config.height,
      fps: input.fps,
      quality: input.quality,
      durationHintSec: plan.totalSec,
      durationTargetSec: input.config.durationSec,
      fitsTarget: plan.fitsTarget,
      timingNote: plan.note,
    },
    audio: {
      music: "none",
      voiceover: "unspecified",
      reason: "默认不配背景音乐，避免使用未授权曲库。要加音乐或音效时，先写入来源记录。",
    },
    hyperframes: {
      repository: "https://github.com/heygen-com/hyperframes",
      docs: "https://hyperframes.heygen.com/introduction",
      requiredByHyperframes: "Node.js 22.19+ 和 FFmpeg。这是 HyperFrames 的要求，不是 releaseclip 的要求。",
      invoked: false,
      suggestedCommands: [
        "npx hyperframes init release-short",
        "npx hyperframes preview",
        "npx hyperframes render",
      ],
      producer: {
        package: "@hyperframes/producer",
        createRenderJob: {
          fps: input.fps,
          quality: input.quality,
          format: "mp4",
          entryFile: "index.html",
          videoFrameFormat: "png",
        },
        fieldNotes: {
          fps: "整数，或 HyperFrames 支持的 { num, den } 分数帧率。本文件只写整数。",
          quality: "draft、standard、high 之一。默认 draft，因为这是草稿交接，不是终版母带。",
          format: "mp4、webm、mov、gif、png-sequence、hls。短视频草稿用 mp4。",
          entryFile: "相对 HyperFrames 项目目录的入口 HTML，默认 index.html。",
          videoFrameFormat: "界面录屏建议 png，减少文字边缘的压缩脏边。取值 auto、jpg、png。",
          dimensions:
            "1080×1920 写在下方 HTML 的 data-width / data-height 里。HyperFrames 以合成文件为准，不读取本 JSON 的 width 去改画布。",
        },
      },
      compositionAttributes: [
        "data-composition-id",
        "data-start",
        "data-duration",
        "data-width",
        "data-height",
        "data-track-index",
      ],
      compositionSketch: compositionSketch(input.doc.title, plan.beats, plan.totalSec, input.config.width, input.config.height),
    },
    scenes,
    nextSteps: [
      input.script.present
        ? "先改口播稿，再逐项完成复核清单。"
        : "还没有口播稿。先运行 releaseclip script，再填写复核清单。",
      "素材只用已写入来源记录、并且授权已核实的本地文件。",
      "另建 HyperFrames 项目，把 compositionSketch 当作 index.html 的起点。本命令没有安装或调用 HyperFrames。",
      "在那个项目里运行 npx hyperframes preview，确认后再运行 npx hyperframes render。",
      "releaseclip 不上传、不代发。",
    ],
  };
}

function compositionSketch(
  title: string,
  beats: readonly Beat[],
  totalSec: number,
  width: number,
  height: number,
): string {
  const clips = beats
    .map((beat) => {
      const duration = beat.endSec - beat.startSec;
      const label = beat.role === "outro" ? "详见更新日志" : beat.title;
      return `  <p class="clip" data-start="${beat.startSec}" data-duration="${duration}" data-track-index="1">${escapeHtml(label)}</p>`;
    })
    .join("\n");
  return `<div id="stage" data-composition-id="releaseclip" data-start="0" data-duration="${totalSec}" data-width="${width}" data-height="${height}">
  <!-- Replace copy with the reviewed script. Use only files listed in provenance.md. Do not add an audio element unless that license is recorded. -->
${clips}
</div>`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function parseFps(value: string): number {
  if (!/^\d+$/.test(value)) {
    throw new Error(`--fps 需要正整数，收到：${value}`);
  }
  const fps = Number(value);
  if (fps < 1 || fps > 120) {
    throw new Error(`--fps 需要在 1 到 120 之间，收到：${fps}`);
  }
  return fps;
}

export function parseQuality(value: string): "draft" | "standard" | "high" {
  if (value === "draft" || value === "standard" || value === "high") return value;
  throw new Error(`--quality 只能是 draft、standard 或 high，收到：${value}`);
}
