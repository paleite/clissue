import fs from "node:fs/promises";
import path from "node:path";

export async function ensureDir(dirPath: string) {
  await fs.mkdir(dirPath, { recursive: true });
}

export async function fileExists(filePath: string) {
  try {
    await fs.access(filePath);

    return true;
  } catch {
    return false;
  }
}

export async function readText(
  filePath: string,
  encoding: BufferEncoding = "utf8",
): Promise<string> {
  return fs.readFile(filePath, { encoding });
}

export async function writeText(
  filePath: string,
  content: string | Uint8Array,
  encoding: BufferEncoding = "utf8",
) {
  await ensureDir(path.dirname(filePath));
  await fs.writeFile(filePath, content, { encoding });
}

export async function readDirNames(dirPath: string) {
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });

    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

export async function copyFile(src: string, dest: string) {
  await ensureDir(path.dirname(dest));
  await fs.copyFile(src, dest);
}

export function nowIso() {
  return new Date().toISOString();
}
