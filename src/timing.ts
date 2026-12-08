import type { ChangelogDoc, ChangelogSection } from "./changelog.js";

export const TARGET_MIN_SEC = 30;
export const TARGET_MAX_SEC = 60;
export const HOOK_SEC = 5;
export const OUTRO_SEC = 5;
export const SECTION_SEC = 8;

export interface Beat {
  id: string;
  role: "hook" | "point" | "outro";
  title: string;
  startSec: number;
  endSec: number;
  sources: string[];
  spoken: string[];
  constraints: string[];
  notes: string[];
  caption?: string;
  visual?: string;
  code?: string;
  lines: string[];
  voiceAuthored: boolean;
}

export interface BeatPlan {
  beats: Beat[];
  totalSec: number;
  fitsTarget: boolean;
  note: string;
  /** Headings left out because `<!-- releaseclip: fit -->` could not give them 8 seconds. */
  deferred: string[];
  explicit: boolean;
}

/** Even splits so a draft is editable. A finished cut should be retimed by hand. */
export function planBeats(doc: ChangelogDoc): BeatPlan {
  const hookSec = doc.hookSec ?? HOOK_SEC;
  const closingSec = doc.closingSec ?? OUTRO_SEC;
  const outros = doc.sections.filter((section) => !section.omit && section.role === "outro");
  const outroSection = outros[0];
  const outroSec = outroSection?.durationSec ?? closingSec;
  let points = doc.sections.filter((section) => !section.omit && section.role !== "outro");
  const explicit =
    doc.hookSec !== undefined ||
    doc.closingSec !== undefined ||
    points.some((section) => section.durationSec !== undefined) ||
    outroSection?.durationSec !== undefined;

  const deferredSections: ChangelogSection[] = [];
  if (!explicit && doc.fit) {
    const overhead = hookSec + outroSec;
    const budget = TARGET_MAX_SEC - overhead;
    const maxPoints = budget >= SECTION_SEC ? Math.floor(budget / SECTION_SEC) : 0;
    if (points.length > maxPoints) {
      deferredSections.push(...points.slice(maxPoints));
      points = points.slice(0, maxPoints);
    }
  }
  for (const extra of outros.slice(1)) deferredSections.push(extra);

  const beats: Beat[] = [];
  let cursor = 0;
  beats.push({
    id: "hook",
    role: "hook",
    title: doc.title,
    startSec: cursor,
    endSec: cursor + hookSec,
    sources: doc.preamble,
    spoken: doc.hookSpoken,
    constraints: doc.hookConstraints,
    notes: doc.hookNotes,
    caption: doc.hookCaption,
    visual: doc.hookVisual,
    code: doc.hookCode,
    lines: doc.hookLines,
    voiceAuthored: doc.hookSpoken.length > 0,
  });
  cursor += hookSec;

  points.forEach((section, index) => {
    const duration = section.durationSec ?? SECTION_SEC;
    beats.push(pointBeat(section, index + 1, cursor, cursor + duration));
    cursor += duration;
  });

  if (outroSection) {
    beats.push(pointBeat(outroSection, 0, cursor, cursor + outroSec, "outro"));
  } else {
    beats.push({
      id: "outro",
      role: "outro",
      title: "结尾",
      startSec: cursor,
      endSec: cursor + outroSec,
      sources: [],
      spoken: [],
      constraints: [],
      notes: [],
      lines: [],
      voiceAuthored: false,
    });
  }
  cursor += outroSec;

  const deferred = deferredSections.map((section) => section.heading);
  const totalSec = cursor;
  const fitsTarget = totalSec >= TARGET_MIN_SEC && totalSec <= TARGET_MAX_SEC && deferred.length === 0;
  return {
    beats,
    totalSec,
    fitsTarget,
    deferred,
    explicit,
    note: timingNote({
      pointCount: points.length,
      totalSec,
      deferred,
      explicit,
    }),
  };
}

function pointBeat(
  section: ChangelogSection,
  index: number,
  startSec: number,
  endSec: number,
  role: Beat["role"] = "point",
): Beat {
  return {
    id: role === "outro" ? "outro" : `point-${index}`,
    role,
    title: section.heading,
    startSec,
    endSec,
    sources: [
      ...section.spoken,
      ...section.constraints.map((item) => `约束：${item}`),
      ...section.notes.map((item) => `备注：${item}`),
    ],
    spoken: section.spoken,
    constraints: section.constraints,
    notes: section.notes,
    caption: section.caption,
    visual: section.visual,
    code: section.code,
    lines: section.lines,
    voiceAuthored: section.voiceAuthored,
  };
}

function timingNote(input: {
  pointCount: number;
  totalSec: number;
  deferred: string[];
  explicit: boolean;
}): string {
  const mode = input.explicit ? "按标注节拍" : "按固定节拍";
  if (input.pointCount === 0 && input.deferred.length === 0) {
    return "更新日志里没有可演示的小节。请先补标题，或直接改口播，不要靠空镜凑时长。";
  }
  if (input.deferred.length > 0) {
    return `${mode}会超过 60 秒，已只排入前 ${input.pointCount} 条，大约 ${input.totalSec} 秒。未排入：${input.deferred.join("、")}。要换条目就调整顺序，或给不需要的小节加上 <!-- releaseclip: omit -->。`;
  }
  if (input.totalSec < TARGET_MIN_SEC) {
    return `${mode}大约 ${input.totalSec} 秒，短于 30 秒。复核时补一个真实操作，不要用空镜凑时长。`;
  }
  if (input.totalSec > TARGET_MAX_SEC) {
    return `${mode}大约 ${input.totalSec} 秒，长于 60 秒。请删减功能点，不要靠加速或缩小字幕把内容塞进去。`;
  }
  return `${mode}大约 ${input.totalSec} 秒，落在 30–60 秒里。成片请以播放器计时为准。`;
}
