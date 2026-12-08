import { sectionFacts, type ChangelogDoc } from "./changelog.js";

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
}

export interface BeatPlan {
  beats: Beat[];
  totalSec: number;
  fitsTarget: boolean;
  note: string;
}

/** Even splits so a draft is editable. A finished cut should be retimed by hand. */
export function planBeats(doc: ChangelogDoc): BeatPlan {
  const beats: Beat[] = [];
  let cursor = 0;

  beats.push({
    id: "hook",
    role: "hook",
    title: doc.title,
    startSec: cursor,
    endSec: cursor + HOOK_SEC,
    sources: doc.preamble,
  });
  cursor += HOOK_SEC;

  doc.sections.forEach((section, index) => {
    beats.push({
      id: `point-${index + 1}`,
      role: "point",
      title: section.heading,
      startSec: cursor,
      endSec: cursor + SECTION_SEC,
      sources: sectionFacts(section),
    });
    cursor += SECTION_SEC;
  });

  beats.push({
    id: "outro",
    role: "outro",
    title: "结尾",
    startSec: cursor,
    endSec: cursor + OUTRO_SEC,
    sources: [],
  });
  cursor += OUTRO_SEC;

  const totalSec = cursor;
  const fitsTarget = totalSec >= TARGET_MIN_SEC && totalSec <= TARGET_MAX_SEC;
  return { beats, totalSec, fitsTarget, note: timingNote(doc, totalSec) };
}

function timingNote(doc: ChangelogDoc, totalSec: number): string {
  if (doc.sections.length === 0) {
    return "更新日志里没有可演示的小节。请先补标题，或直接改口播，不要靠空镜凑时长。";
  }
  if (totalSec < TARGET_MIN_SEC) {
    return `按固定节拍大约 ${totalSec} 秒，短于 30 秒。复核时补一个真实操作，不要用空镜凑时长。`;
  }
  if (totalSec > TARGET_MAX_SEC) {
    return `按固定节拍大约 ${totalSec} 秒，长于 60 秒。请删减功能点，不要靠加速或缩小字幕把内容塞进去。`;
  }
  return `按固定节拍大约 ${totalSec} 秒，落在 30–60 秒里。成片请以播放器计时为准。`;
}
