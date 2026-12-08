export interface ChangelogSection {
  heading: string;
  level: number;
  bullets: string[];
  body: string[];
}

export interface ChangelogDoc {
  title: string;
  preamble: string[];
  sections: ChangelogSection[];
}

const HEADING = /^(#{1,6})\s+(.+?)\s*#*$/;
const BULLET = /^(?:[-*+]|\d+[.)])\s+(.+)$/;

/**
 * Pull a title, the lines under it, and each later heading.
 * Fenced code blocks are ignored so a sample command cannot become a section.
 */
export function parseChangelog(markdown: string): ChangelogDoc {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  let title = "未命名更新";
  let usedH1AsTitle = false;
  const preamble: string[] = [];
  const sections: ChangelogSection[] = [];
  let current: ChangelogSection | null = null;
  let inFence = false;
  const beforeHeadings: string[] = [];

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (trimmed.startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    if (inFence || trimmed.length === 0) continue;

    const heading = HEADING.exec(trimmed);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2].trim();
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
      current = { heading: text, level, bullets: [], body: [] };
      sections.push(current);
      continue;
    }

    const bullet = BULLET.exec(trimmed);
    const text = bullet ? bullet[1].trim() : trimmed;
    if (current) {
      if (bullet) current.bullets.push(text);
      else current.body.push(text);
    } else if (usedH1AsTitle) {
      preamble.push(text);
    } else {
      beforeHeadings.push(text);
    }
  }

  if (sections.length === 0 && beforeHeadings.length > 0) {
    sections.push({ heading: "更新内容", level: 2, bullets: [], body: beforeHeadings });
  } else if (beforeHeadings.length > 0) {
    preamble.push(...beforeHeadings);
  }

  return { title, preamble, sections };
}

export function sectionFacts(section: ChangelogSection): string[] {
  return section.bullets.length > 0 ? section.bullets : section.body;
}
