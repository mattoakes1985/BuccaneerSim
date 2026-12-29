import { execFileSync } from "node:child_process";
import { lstatSync } from "node:fs";
import { join } from "node:path";
import { RELEASE_FOLDERS } from "../src/assetUrls.ts";

interface Inventory { objects: number; bytes: number }

export async function publishedReleaseUrl(
  base: string, version: string, inventory: Inventory, request: typeof fetch = fetch,
): Promise<string> {
  try {
    const url = new URL(base);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash ||
        !/^[0-9a-f]{40}$/.test(version) || inventory.objects <= 0 || inventory.bytes <= 0) return "";
    const root = `${url.href.replace(/\/+$/, "")}/releases/${version}`;
    const response = await request(`${root}/_ready.json`, { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) return "";
    const ready = await response.json();
    return ready?.version === version && ready.objects === inventory.objects && ready.bytes === inventory.bytes ? root : "";
  } catch {
    return "";
  }
}

export async function resolveBuildAssetRelease(base: string, cwd: string): Promise<string> {
  if (!base) return "";
  try {
    const git = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" });
    const folders = RELEASE_FOLDERS.map(folder => `public/${folder}`);
    // Only a checkout with the same asset bytes as HEAD can identify with its public tree.
    if (git("status", "--porcelain", "--untracked-files=all", "--", ...folders)) return "";
    const version = git("rev-parse", "HEAD:public").trim();
    const inventory = { objects: 0, bytes: 0 };
    for (const path of git("ls-files", "-z", "--", ...folders).split("\0").filter(Boolean)) {
      const file = lstatSync(join(cwd, path));
      if (!file.isFile()) continue;
      inventory.objects++;
      inventory.bytes += file.size;
    }
    return await publishedReleaseUrl(base, version, inventory);
  } catch {
    return "";
  }
}
