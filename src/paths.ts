import path from "node:path";
import { fileURLToPath } from "node:url";

/** Directory that contains package.json. Works from src/ during tests and from dist/ at runtime. */
export function packageRoot(): string {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
}

export function templatesDir(): string {
  return path.join(packageRoot(), "templates");
}
