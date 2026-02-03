import fs from "fs/promises";
import path from "path";

export async function ensureDir(dirPath: $TSFixMe) {
  await fs.mkdir(dirPath, { recursive: true });
}

export async function fileExists(filePath: $TSFixMe) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function readText(filePath: $TSFixMe, encoding = "utf8") {
  // @ts-expect-error TS(2769) FIXME: No overload matches this call.
  return fs.readFile(filePath, encoding);
}

export async function writeText(
  filePath: $TSFixMe,
  content: $TSFixMe,
  encoding = "utf8",
) {
  await ensureDir(path.dirname(filePath));
  // @ts-expect-error TS(2345) FIXME: Argument of type 'string' is not assignable to par... Remove this comment to see the full error message
  await fs.writeFile(filePath, content, encoding ?? undefined);
}

export async function readDirNames(dirPath: $TSFixMe) {
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

export async function copyFile(src: $TSFixMe, dest: $TSFixMe) {
  await ensureDir(path.dirname(dest));
  await fs.copyFile(src, dest);
}

export function nowIso() {
  return new Date().toISOString();
}
