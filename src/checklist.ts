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

export function localDate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
