import type { Beat } from "./timing.js";

export function composeHtml(input: {
  title: string;
  beats: readonly Beat[];
  totalSec: number;
  width: number;
  height: number;
  disclaimer?: string;
  kicker?: string;
  eyebrow?: string;
}): string {
  const width = input.width;
  const height = input.height;
  const padX = Math.round(width * 0.09);
  const padTop = Math.round(height * 0.08);
  const padBottom = Math.round(height * 0.07);
  const points = input.beats.filter((beat) => beat.role === "point");
  const disclaimer = input.disclaimer?.trim() || "草稿画面。发布前核对更新日志。无背景音乐。";
  let pointIndex = 0;
  const clips = input.beats
    .map((beat, index) => {
      if (beat.role === "point") pointIndex += 1;
      return renderClip(beat, {
        first: index === 0,
        pointIndex,
        pointCount: points.length,
        kicker: input.kicker,
        eyebrow: input.eyebrow,
        disclaimer,
      });
    })
    .join("\n");

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=${width}, height=${height}" />
  <title>${escapeHtml(input.title)}</title>
  <style>
    :root {
      --bg: #12171c;
      --ink: #f3f0e8;
      --muted: #c5ced6;
      --dim: #8e9aa6;
      --line: rgba(243, 240, 232, 0.16);
      --brass: #c6a15a;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      width: ${width}px;
      height: ${height}px;
      overflow: hidden;
      background: var(--bg);
      color: var(--ink);
      font-family: "Noto Sans CJK SC", "Source Han Sans SC", "WenQuanYi Micro Hei", "Droid Sans Fallback", "PingFang SC", "Microsoft YaHei", sans-serif;
      font-weight: 400;
      -webkit-font-smoothing: antialiased;
      text-rendering: geometricPrecision;
    }
    #stage {
      position: relative;
      width: ${width}px;
      height: ${height}px;
      overflow: hidden;
      background: var(--bg);
    }
    .clip {
      position: absolute;
      inset: 0;
      visibility: hidden;
      padding: ${padTop}px ${padX}px ${padBottom}px;
      display: flex;
      flex-direction: column;
      background: transparent;
    }
    .clip.is-first { visibility: visible; }
    .sheet {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .kicker-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 24px;
      min-height: 40px;
    }
    .kicker {
      margin: 0;
      color: var(--brass);
      font-size: 28px;
      line-height: 1.2;
      font-weight: 700;
      letter-spacing: 0.06em;
    }
    .index {
      margin: 0;
      color: var(--dim);
      font-size: 26px;
      line-height: 1.2;
      font-weight: 500;
      letter-spacing: 0.06em;
      font-variant-numeric: tabular-nums;
    }
    .rule {
      width: 64px;
      height: 3px;
      margin: 36px 0 40px;
      background: var(--brass);
    }
    .title-slot {
      min-height: 230px;
      display: flex;
      align-items: flex-end;
    }
    h1 {
      margin: 0;
      max-width: ${width - padX * 2}px;
      font-weight: 700;
      line-height: 1.22;
      letter-spacing: 0;
    }
    .mid {
      margin-top: 40px;
      max-width: ${width - padX * 2}px;
      flex: 1;
    }
    .line {
      margin: 0;
      font-size: 34px;
      line-height: 1.7;
      font-weight: 400;
      color: var(--ink);
      white-space: nowrap;
    }
    .code {
      margin: 28px 0 0;
      font-family: "Noto Sans Mono", "DejaVu Sans Mono", ui-monospace, monospace;
      font-size: 30px;
      line-height: 1.4;
      color: var(--brass);
      white-space: nowrap;
    }
    .foot {
      padding-top: 28px;
      border-top: 1px solid var(--line);
      max-width: ${width - padX * 2}px;
    }
    .disclaimer {
      margin: 0;
      font-size: 26px;
      line-height: 1.45;
      color: var(--dim);
      white-space: nowrap;
    }
    .rise, .cascade { opacity: 0; }
    .clip.is-first .rise, .clip.is-first .cascade { opacity: 1; }
  </style>
</head>
<body>
  <!-- Original typography for a product-update card. No audio, no third-party logos. -->
  <div id="stage" data-composition-id="releaseclip" data-start="0" data-duration="${input.totalSec}" data-width="${width}" data-height="${height}">
${clips}
  </div>
  <script>
    (function () {
      var params = new URLSearchParams(window.location.search);
      var scene = params.get("scene");
      if (scene) {
        document.querySelectorAll(".clip").forEach(function (node) {
          node.style.visibility = node.id === scene ? "visible" : "hidden";
        });
        var shown = document.getElementById(scene);
        if (shown) {
          shown.querySelectorAll(".rise, .cascade").forEach(function (node) {
            node.style.opacity = "1";
            node.style.transform = "none";
          });
        }
        return;
      }
      var cues = ${JSON.stringify(input.beats.map((beat, index) => ({
        id: beat.id,
        start: beat.startSec,
        end: beat.endSec,
        last: index === input.beats.length - 1,
      })))};
      var duration = ${input.totalSec};
      var now = 0;
      function clamp01(value) { return value < 0 ? 0 : value > 1 ? 1 : value; }
      function easeOut(value) { return 1 - Math.pow(1 - value, 3); }
      function easeIn(value) { return value * value; }
      function place(node, opacity, y) {
        node.style.opacity = String(opacity);
        node.style.transform = "translateY(" + y.toFixed(2) + "px)";
      }
      var step = 1.55;
      function renderAt(time) {
        cues.forEach(function (cue) {
          var local = time - cue.start;
          document.querySelectorAll("#" + cue.id + " .rise").forEach(function (node, index) {
            var eased = easeOut(clamp01((local - index * 0.08) / 0.45));
            place(node, eased, 14 * (1 - eased));
          });
          document.querySelectorAll("#" + cue.id + " .cascade").forEach(function (node) {
            var beat = Number(node.getAttribute("data-beat"));
            var eased = easeOut(clamp01((local - (0.5 + beat * step)) / 0.4));
            place(node, eased, 12 * (1 - eased));
          });
          var rule = document.querySelector("#" + cue.id + " .draw");
          if (rule) {
            rule.style.transformOrigin = "left center";
            rule.style.transform = "scaleX(" + easeOut(clamp01(local / 2.6)).toFixed(3) + ")";
          }
          var sheet = document.querySelector("#" + cue.id + " .sheet");
          if (!sheet) return;
          if (cue.last || time < cue.end - 0.35) {
            sheet.style.opacity = "1";
            return;
          }
          var leave = easeIn(clamp01((time - (cue.end - 0.35)) / 0.35));
          sheet.style.opacity = String(1 - leave);
        });
      }
      function seek(time) {
        now = Number(time) || 0;
        renderAt(now);
        return timeline;
      }
      var timeline = {
        seek: seek,
        time: function (time) { return arguments.length ? seek(time) : now; },
        totalTime: function (time) { return arguments.length ? seek(time) : now; },
        duration: function () { return duration; },
        totalDuration: function () { return duration; },
        pause: function () { return timeline; },
        getChildren: function () { return []; }
      };
      window.__timelines = window.__timelines || {};
      window.__timelines["releaseclip"] = timeline;
      seek(0);
    })();
  </script>
</body>
</html>
`;
}

function renderClip(
  beat: Beat,
  ctx: {
    first: boolean;
    pointIndex: number;
    pointCount: number;
    kicker?: string;
    eyebrow?: string;
    disclaimer: string;
  },
): string {
  const title = visibleTitle(beat);
  const size = titleSize(title, beat.role);
  const lines = cardLines(beat);
  const body = lines
    .map((line, index) => `          <p class="line cascade" data-beat="${index}">${escapeHtml(line)}</p>`)
    .join("\n");
  const codeBeat = lines.length > 0 ? lines.length - 1 : 0;
  const code = beat.code
    ? `          <p class="code cascade" data-beat="${codeBeat}">${escapeHtml(beat.code)}</p>\n`
    : "";
  const side = sideLabel(beat, ctx);
  const kicker = ctx.kicker?.trim() || (beat.role === "outro" ? "说明" : "产品更新");
  const duration = beat.endSec - beat.startSec;
  const firstClass = ctx.first ? " is-first" : "";
  return `    <section id="${escapeHtml(beat.id)}" class="clip${firstClass}" data-start="${beat.startSec}" data-duration="${duration}" data-track-index="0">
      <div class="sheet">
        <div class="top">
          <div class="kicker-row rise">
            <p class="kicker">${escapeHtml(kicker)}</p>
            <p class="index">${escapeHtml(side)}</p>
          </div>
          <div class="rule${beat.role === "outro" ? " draw" : " rise"}"></div>
          <div class="title-slot">
            <h1 class="rise" style="font-size:${size}px">${titleHtml(title)}</h1>
          </div>
        </div>
        <div class="mid">
${body ? `${body}\n` : ""}${code}        </div>
        <div class="foot">
          <p class="disclaimer">${escapeHtml(ctx.disclaimer)}</p>
        </div>
      </div>
    </section>`;
}

function cardLines(beat: Beat): string[] {
  if (beat.lines.length > 0) return beat.lines;
  if (beat.role === "outro") return [];
  return screenLines(beat.spoken);
}

function visibleTitle(beat: Beat): string {
  if (beat.caption) return beat.caption;
  if (beat.role === "outro") return "详见更新日志";
  return beat.title;
}

function titleHtml(title: string): string {
  return title
    .split(/\s+\/\s+/)
    .map((part) => escapeHtml(part))
    .join("<br />");
}

function titleSize(title: string, role: Beat["role"]): number {
  const firstLine = title.split(/\s+\/\s+/)[0] ?? title;
  const chars = Array.from(firstLine);
  const ascii = chars.filter((char) => char.charCodeAt(0) < 128).length;
  if (role === "hook" && chars.length > 0 && ascii / chars.length > 0.6 && chars.length <= 18) return 104;
  const count = chars.length;
  if (count <= 8) return 80;
  if (count <= 12) return 64;
  if (count <= 18) return 52;
  return 44;
}

function sideLabel(
  beat: Beat,
  ctx: { pointIndex: number; pointCount: number; eyebrow?: string },
): string {
  if (beat.role === "point" && ctx.pointCount > 0) {
    const current = String(ctx.pointIndex).padStart(2, "0");
    const total = String(ctx.pointCount).padStart(2, "0");
    return `${current}  /  ${total}`;
  }
  return ctx.eyebrow?.trim() || "";
}

function screenLines(spoken: readonly string[]): string[] {
  const sentences = spoken.flatMap((line) => splitSentences(line));
  const total = sentences.reduce((sum, line) => sum + Array.from(line).length, 0);
  if (sentences.length <= 4 && total <= 120) return sentences;
  const kept: string[] = [];
  let count = 0;
  for (const sentence of sentences) {
    if (kept.length === 3) break;
    if (count > 0 && count + Array.from(sentence).length > 110) break;
    kept.push(sentence);
    count += Array.from(sentence).length;
  }
  return kept;
}

function splitSentences(line: string): string[] {
  const parts = line
    .split(/(?<=[。！？])/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return parts.length > 0 ? parts : [line.trim()].filter((part) => part.length > 0);
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
