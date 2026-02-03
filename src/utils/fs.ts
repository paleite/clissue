import fs from "fs/promises";
import path from "path";

export async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

export async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function readText(filePath, encoding = "utf8") {
  return fs.readFile(filePath, encoding);
}

export async function writeText(filePath, content, encoding = "utf8") {
  await ensureDir(path.dirname(filePath));
  await fs.writeFile(filePath, content, encoding ?? undefined);
}

export async function readDirNames(dirPath) {
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

export async function copyFile(src, dest) {
  await ensureDir(path.dirname(dest));
  await fs.copyFile(src, dest);
}

export function nowIso() {
  return new Date().toISOString();
}
