import type { ChangelogDoc } from "./changelog.js";
import type { BeatPlan } from "./timing.js";

export function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{([A-Z0-9_]+)\}\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : match,
  );
}

export function formatMediaList(media: readonly string[]): string {
  if (media.length === 0) {
    return "- [ ] （还没有登记本地素材。把截图或录屏放进 media/，或执行 `releaseclip script --media <路径>`。）";
  }
  return media.map((item) => `- [ ] \`${item}\``).join("\n");
}

/** Keep a box checked when the line text is unchanged, and keep a hand-written 复核记录. */
export function preserveChecks(previous: string, next: string): string {
  const checked = new Set(
    previous
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => /^- \[[xX]\] /.test(line))
      .map((line) => line.replace(/^- \[[xX]\] /, "")),
  );
  const body = next
    .split("\n")
    .map((line) => {
      const match = /^- \[ \] (.*)$/.exec(line);
      if (!match) return line;
      return checked.has(match[1]) ? `- [x] ${match[1]}` : line;
    })
    .join("\n");
  const review = extractReview(previous);
  if (!review) return body.endsWith("\n") ? body : `${body}\n`;
  const base = body.endsWith("\n") ? body : `${body}\n`;
  return `${base}\n${review.trim()}\n`;
}

export function formatClaimChecks(doc: ChangelogDoc, plan: BeatPlan): string {
  const lines: string[] = [];
  if (doc.hookSpoken.length > 0) {
    lines.push(`- [ ] 开场口播只使用这些句子：${safe(doc.hookSpoken.join(" "))}`);
  }
  for (const item of doc.hookConstraints) {
    lines.push(`- [ ] 开场不要超出这个范围：${safe(item)}`);
  }
  const timed = new Set(plan.beats.filter((beat) => beat.role === "point").map((beat) => beat.title));
  const deferred = new Set(plan.deferred);
  for (const section of doc.sections) {
    if (section.role === "outro") {
      if (section.spoken.length > 0) {
        lines.push(`- [ ] 结尾口播只使用这些句子：${safe(section.spoken.join(" "))}`);
      }
      for (const item of section.constraints) {
        lines.push(`- [ ] 结尾不要超出这个范围：${safe(item)}`);
      }
      continue;
    }
    if (section.omit) {
      lines.push(`- [ ] 未入片「${safe(section.heading)}」：口播和字幕都不要出现。`);
      for (const item of section.constraints) {
        lines.push(`- [ ] 未入片范围「${safe(section.heading)}」：${safe(item)}`);
      }
      continue;
    }
    if (deferred.has(section.heading)) {
      lines.push(`- [ ] 未排入 60 秒「${safe(section.heading)}」：当前草稿没有这一条。`);
      continue;
    }
    if (!timed.has(section.heading)) continue;
    const spoken = section.spoken.length > 0 ? section.spoken.join(" ") : "（这一节没有可念的句子）";
    lines.push(`- [ ] 入片「${safe(section.heading)}」：口播只保留这些事实：${safe(spoken)}`);
    for (const item of section.constraints) {
      lines.push(`- [ ] 范围「${safe(section.heading)}」：${safe(item)}`);
    }
    for (const item of section.notes) {
      lines.push(`- [ ] 备注「${safe(section.heading)}」：${safe(item)}`);
    }
  }
  if (lines.length === 0) return "- [ ] （更新日志里没有可拆开的核对项）";
  return lines.join("\n");
}

function safe(value: string): string {
  return value.replace(/\{\{/g, "{ {");
}

function extractReview(previous: string): string | null {
  const marker = "## 复核记录";
  const index = previous.indexOf(marker);
  if (index < 0) return null;
  return previous.slice(index);
}

export function localDate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
