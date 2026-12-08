/** Append local media paths that are not already a cell in the table. */
export function addMediaToProvenance(markdown: string, media: readonly string[]): string {
  const base = markdown.endsWith("\n") ? markdown : `${markdown}\n`;
  const additions: string[] = [];
  for (const item of media) {
    if (alreadyListed(base, item) || additions.some((line) => line.includes(`| ${escapeCell(item)} |`))) {
      continue;
    }
    additions.push(
      `| ${escapeCell(item)} | 待填写 | 本地路径，由 script --media 登记 | 待核实 | 待填写 | 未核实前不要放进成片 |`,
    );
  }
  if (additions.length === 0) return base;
  return `${base}${additions.join("\n")}\n`;
}

function alreadyListed(markdown: string, item: string): boolean {
  return markdown.split("\n").some((line) => line.split("|").map((cell) => cell.trim()).includes(item));
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}
