export interface ChangelogSection {
  heading: string;
  level: number;
  bullets: string[];
  body: string[];
  /** Leave the section in the changelog, but do not time it into the short. */
  omit: boolean;
  role: "point" | "outro";
  durationSec?: number;
  spoken: string[];
  constraints: string[];
  notes: string[];
  caption?: string;
  visual?: string;
  code?: string;
  /** On-screen lines, already broken to the card width. */
  lines: string[];
  /** True when an 口播 or 演示 line was written on purpose. */
  voiceAuthored: boolean;
}

export interface ChangelogDoc {
  title: string;
  preamble: string[];
  sections: ChangelogSection[];
  hookSec?: number;
  closingSec?: number;
  fit: boolean;
  disclaimer?: string;
  kicker?: string;
  eyebrow?: string;
  hookSpoken: string[];
  hookCaption?: string;
  hookVisual?: string;
  hookConstraints: string[];
  hookNotes: string[];
  hookCode?: string;
  hookLines: string[];
}

const HEADING = /^(#{1,6})\s+(.+?)\s*#*$/;
const BULLET = /^(?:[-*+]|\d+[.)])\s+(.+)$/;
const DIRECTIVE = /^<!--\s*releaseclip:\s*(.*?)\s*-->$/;
const LABEL =
  /^(口播|演示|字幕|画面|排版|规格及约束|交付形态|不支持|约束|规格|备注|代码)\s*[:：]\s*(.*)$/;

interface Pending {
  omit: boolean;
  outro: boolean;
  duration?: number;
}

interface Classified {
  plain: string[];
  authored: string[];
  constraints: string[];
  notes: string[];
  caption?: string;
  visual?: string;
  code?: string;
  lines: string[];
}

/**
 * Pull a title, the lines under it, and each later heading.
 * Fenced code blocks are ignored so a sample command cannot become a section.
 * HTML comments of the form `<!-- releaseclip: ... -->` are editor directives.
 * A markdown table whose header names a feature and a description becomes one section per row.
 */
export function parseChangelog(markdown: string): ChangelogDoc {
  const lines = markdown.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").split("\n");
  let title = "未命名更新";
  let usedH1AsTitle = false;
  const preamble: string[] = [];
  const sections: ChangelogSection[] = [];
  let current: ChangelogSection | null = null;
  let inFence = false;
  const beforeHeadings: string[] = [];
  const pending: Pending = { omit: false, outro: false };
  let hookSec: number | undefined;
  let closingSec: number | undefined;
  let fit = false;
  let disclaimer: string | undefined;
  let kicker: string | undefined;
  let eyebrow: string | undefined;

  const pushText = (text: string, asBullet: boolean) => {
    if (current) {
      if (asBullet) current.bullets.push(text);
      else current.body.push(text);
    } else if (usedH1AsTitle) {
      preamble.push(text);
    } else {
      beforeHeadings.push(text);
    }
  };

  for (let index = 0; index < lines.length; index += 1) {
    const trimmed = lines[index].trim();
    if (trimmed.startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    if (inFence || trimmed.length === 0) continue;

    const directive = DIRECTIVE.exec(trimmed);
    if (directive) {
      applyDirective(directive[1], pending, {
        setHook: (value) => {
          hookSec = value;
        },
        setClosing: (value) => {
          closingSec = value;
        },
        setFit: () => {
          fit = true;
        },
        setDisclaimer: (value) => {
          disclaimer = value;
        },
        setKicker: (value) => {
          kicker = value;
        },
        setEyebrow: (value) => {
          eyebrow = value;
        },
      });
      continue;
    }

    if (trimmed.startsWith("|")) {
      const tableLines: string[] = [];
      while (index < lines.length && lines[index].trim().startsWith("|")) {
        tableLines.push(lines[index].trim());
        index += 1;
      }
      index -= 1;
      const rows = featureRows(tableLines);
      if (!rows) {
        for (const row of tableLines) {
          if (isSeparator(parseRow(row) ?? [])) continue;
          pushText(row, false);
        }
        continue;
      }
      if (current && current.bullets.length === 0 && current.body.length === 0) {
        sections.pop();
        current = null;
      }
      rows.forEach((row, rowIndex) => {
        if (rowIndex === 0) applyPending(row, pending);
        sections.push(row);
        current = row;
      });
      continue;
    }

    const heading = HEADING.exec(trimmed);
    if (heading) {
      const level = heading[1].length;
      const text = cleanHeading(heading[2]);
      if (beforeHeadings.length > 0) {
        preamble.push(...beforeHeadings);
        beforeHeadings.length = 0;
      }
      if (level === 1 && !usedH1AsTitle && sections.length === 0) {
        title = text;
        usedH1AsTitle = true;
        current = null;
        continue;
      }
      current = emptySection(text, level);
      applyPending(current, pending);
      sections.push(current);
      continue;
    }

    const bullet = BULLET.exec(trimmed);
    pushText(bullet ? bullet[1].trim() : trimmed, Boolean(bullet));
  }

  if (sections.length === 0 && beforeHeadings.length > 0) {
    const section = emptySection("更新内容", 2);
    section.body.push(...beforeHeadings);
    applyPending(section, pending);
    sections.push(section);
    beforeHeadings.length = 0;
  } else if (beforeHeadings.length > 0) {
    preamble.push(...beforeHeadings);
  }

  for (const section of sections) finishSection(section);
  const hook = classifyLines(preamble);

  return {
    title,
    preamble: hook.plain,
    sections,
    hookSec,
    closingSec,
    fit,
    disclaimer,
    kicker,
    eyebrow,
    hookSpoken: hook.authored,
    hookCaption: hook.caption,
    hookVisual: hook.visual,
    hookConstraints: hook.constraints,
    hookNotes: hook.notes,
    hookCode: hook.code,
    hookLines: hook.lines,
  };
}

export function sectionFacts(section: ChangelogSection): string[] {
  return section.bullets.length > 0 ? section.bullets : section.body;
}

function emptySection(heading: string, level: number): ChangelogSection {
  return {
    heading,
    level,
    bullets: [],
    body: [],
    omit: false,
    role: "point",
    spoken: [],
    constraints: [],
    notes: [],
    lines: [],
    voiceAuthored: false,
  };
}

function cleanHeading(value: string): string {
  return value
    .trim()
    .replace(/^\*\*(.+)\*\*$/, "$1")
    .replace(/^`(.+)`$/, "$1")
    .trim();
}

function applyPending(section: ChangelogSection, pending: Pending): void {
  if (pending.omit) section.omit = true;
  if (pending.outro) section.role = "outro";
  if (pending.duration !== undefined) section.durationSec = pending.duration;
  pending.omit = false;
  pending.outro = false;
  pending.duration = undefined;
}

function finishSection(section: ChangelogSection): void {
  const fromBullets = classifyLines(section.bullets);
  const fromBody = classifyLines(section.body);
  const authored = [...fromBullets.authored, ...fromBody.authored];
  section.voiceAuthored = authored.length > 0;
  if (authored.length > 0) section.spoken = authored;
  else if (section.bullets.length > 0) section.spoken = fromBullets.plain;
  else section.spoken = fromBody.plain;
  section.constraints = [...fromBullets.constraints, ...fromBody.constraints];
  section.notes = [...fromBullets.notes, ...fromBody.notes];
  section.caption = fromBullets.caption ?? fromBody.caption;
  section.visual = fromBullets.visual ?? fromBody.visual;
  section.code = fromBullets.code ?? fromBody.code;
  section.lines = [...fromBullets.lines, ...fromBody.lines];
}

function classifyLines(lines: readonly string[]): Classified {
  const plain: string[] = [];
  const authored: string[] = [];
  const constraints: string[] = [];
  const notes: string[] = [];
  let caption: string | undefined;
  let visual: string | undefined;
  let code: string | undefined;
  const layout: string[] = [];
  for (const line of lines) {
    const match = LABEL.exec(line.trim());
    if (!match) {
      plain.push(line.trim());
      continue;
    }
    const kind = match[1];
    const rest = match[2].trim();
    if (!rest) continue;
    switch (kind) {
      case "口播":
      case "演示":
        authored.push(rest);
        break;
      case "字幕":
        caption = rest;
        break;
      case "画面":
        visual = visual ? `${visual}${/[。！？]$/.test(visual) ? "" : "。"}${rest}` : rest;
        break;
      case "备注":
        notes.push(rest);
        break;
      case "代码":
        code = code ? `${code} ${rest}` : rest;
        break;
      case "排版":
        layout.push(rest);
        break;
      default:
        constraints.push(rest);
        break;
    }
  }
  return { plain, authored, constraints, notes, caption, visual, code, lines: layout };
}

function applyDirective(
  body: string,
  pending: Pending,
  sinks: {
    setHook: (value: number) => void;
    setClosing: (value: number) => void;
    setFit: () => void;
    setDisclaimer: (value: string) => void;
    setKicker: (value: string) => void;
    setEyebrow: (value: string) => void;
  },
): void {
  const text = body.trim();
  if (text === "omit") {
    pending.omit = true;
    return;
  }
  if (text === "outro") {
    pending.outro = true;
    return;
  }
  if (text === "fit") {
    sinks.setFit();
    return;
  }
  const hook = /^hook\s+(\d+)$/.exec(text);
  if (hook) {
    sinks.setHook(parseSeconds(hook[1], "hook"));
    return;
  }
  const closing = /^closing\s+(\d+)$/.exec(text);
  if (closing) {
    sinks.setClosing(parseSeconds(closing[1], "closing"));
    return;
  }
  const duration = /^duration\s+(\d+)$/.exec(text);
  if (duration) {
    pending.duration = parseSeconds(duration[1], "duration");
    return;
  }
  const disclaimer = /^disclaimer\s+(\S.*)$/.exec(text);
  if (disclaimer) {
    sinks.setDisclaimer(disclaimer[1].trim());
    return;
  }
  const kicker = /^kicker\s+(\S.*)$/.exec(text);
  if (kicker) {
    sinks.setKicker(kicker[1].trim());
    return;
  }
  const eyebrow = /^eyebrow\s+(\S.*)$/.exec(text);
  if (eyebrow) {
    sinks.setEyebrow(eyebrow[1].trim());
    return;
  }
  throw new Error(`不认识的 releaseclip 指令：${text}`);
}

function parseSeconds(raw: string, label: string): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 120) {
    throw new Error(`releaseclip 指令 ${label} 的秒数要在 1 到 120 之间，收到：${raw}`);
  }
  return value;
}

function parseRow(line: string): string[] | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|")) return null;
  const core = trimmed.replace(/^\|/, "").replace(/\|$/, "");
  return core.split("|").map((cell) =>
    cell
      .trim()
      .replace(/\\\|/g, "|")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/\s+/g, " "),
  );
}

function isSeparator(cells: string[]): boolean {
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function findColumn(headers: string[], names: string[]): number {
  let best = -1;
  let bestLength = -1;
  headers.forEach((header, index) => {
    for (const name of names) {
      if (header === name || (name.length >= 2 && header.includes(name))) {
        if (name.length > bestLength) {
          best = index;
          bestLength = name.length;
        }
      }
    }
  });
  return best;
}

/** A bulletin-style feature table, or null when the pipes are not that shape. */
function featureRows(raw: string[]): ChangelogSection[] | null {
  if (raw.length < 3) return null;
  const header = parseRow(raw[0]);
  const separator = parseRow(raw[1]);
  if (!header || !separator || !isSeparator(separator)) return null;
  const nameIndex = findColumn(header, ["需求名称", "功能名称", "变更项", "功能", "特性", "标题"]);
  const descIndex = findColumn(header, ["描述", "更新说明", "说明", "内容"]);
  if (nameIndex < 0 || descIndex < 0) return null;
  const specIndex = findColumn(header, ["规格及约束", "规格与约束", "关键规格", "约束", "限制"]);
  const sections: ChangelogSection[] = [];
  for (const line of raw.slice(2)) {
    const cells = parseRow(line);
    if (!cells || isSeparator(cells)) continue;
    const heading = cleanHeading(cells[nameIndex] ?? "");
    if (!heading) continue;
    const section = emptySection(heading, 2);
    const description = (cells[descIndex] ?? "").trim();
    const spec = specIndex >= 0 ? (cells[specIndex] ?? "").trim() : "";
    if (description) section.body.push(description);
    if (spec) section.body.push(`约束：${spec}`);
    sections.push(section);
  }
  return sections.length > 0 ? sections : null;
}
