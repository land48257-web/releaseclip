import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export interface ProjectPaths {
  changelog: string;
  script: string;
  checklist: string;
  provenance: string;
  renderJob: string;
  composition: string;
  mediaDir: string;
}

export interface ProjectConfig {
  schemaVersion: 1;
  name: string;
  aspect: "9:16";
  width: 1080;
  height: 1920;
  durationSec: { min: 30; max: 60 };
  language: "zh-CN";
  paths: ProjectPaths;
  media: string[];
}

export const DEFAULT_PATHS: ProjectPaths = {
  changelog: "changelog.md",
  script: "script.md",
  checklist: "review-checklist.md",
  provenance: "provenance.md",
  renderJob: "render-job.json",
  composition: "composition/index.html",
  mediaDir: "media",
};

export function projectConfigPath(projectDir: string): string {
  return path.join(projectDir, "releaseclip.json");
}

export function defaultConfig(name: string): ProjectConfig {
  return {
    schemaVersion: 1,
    name,
    aspect: "9:16",
    width: 1080,
    height: 1920,
    durationSec: { min: 30, max: 60 },
    language: "zh-CN",
    paths: { ...DEFAULT_PATHS },
    media: [],
  };
}

export async function fileExists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

export async function readProject(projectDir: string): Promise<ProjectConfig | null> {
  const configPath = projectConfigPath(projectDir);
  let raw: string;
  try {
    raw = await readFile(configPath, "utf8");
  } catch (error) {
    if (isEnoent(error)) return null;
    throw error;
  }

  let parsed: Partial<ProjectConfig>;
  try {
    parsed = JSON.parse(raw) as Partial<ProjectConfig>;
  } catch {
    throw new Error(`无法解析 ${configPath}。它需要是 JSON。`);
  }
  if (parsed.schemaVersion !== 1) {
    throw new Error(`不认识的 releaseclip.json schemaVersion：${String(parsed.schemaVersion)}`);
  }

  const name = typeof parsed.name === "string" && parsed.name.trim()
    ? parsed.name.trim()
    : path.basename(projectDir);
  return {
    ...defaultConfig(name),
    ...parsed,
    schemaVersion: 1,
    name,
    paths: { ...DEFAULT_PATHS, ...parsed.paths },
    media: Array.isArray(parsed.media) ? parsed.media.filter((item) => typeof item === "string") : [],
  };
}

export async function loadProject(projectDir: string): Promise<ProjectConfig> {
  const existing = await readProject(projectDir);
  if (existing) return existing;
  return defaultConfig(path.basename(path.resolve(projectDir)));
}

export async function saveProject(projectDir: string, config: ProjectConfig): Promise<void> {
  await mkdir(projectDir, { recursive: true });
  await writeFile(projectConfigPath(projectDir), `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

export function resolveInProject(projectDir: string, file: string): string {
  return path.resolve(projectDir, file);
}

/** Keep paths inside the project relative, so the workdir can be moved. */
export function toProjectPath(projectDir: string, inputPath: string): string {
  const absolute = path.resolve(projectDir, inputPath);
  const relative = path.relative(projectDir, absolute);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return absolute;
  return relative.split(path.sep).join("/");
}

export function mergeMedia(existing: readonly string[], added: readonly string[]): string[] {
  const seen = new Set(existing);
  const next = [...existing];
  for (const item of added) {
    if (seen.has(item)) continue;
    seen.add(item);
    next.push(item);
  }
  return next;
}

function isEnoent(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "ENOENT");
}
