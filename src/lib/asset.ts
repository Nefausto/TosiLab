import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Adds a version taken from the file's content, so browsers fetch it again only when it changes. */
export function asset(path: string): string {
  const content = readFileSync(join(process.cwd(), path));
  return `${path}?v=${createHash("sha256").update(content).digest("hex").slice(0, 10)}`;
}
