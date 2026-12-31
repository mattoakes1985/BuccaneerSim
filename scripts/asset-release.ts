import { execFileSync } from "node:child_process";
import { lstatSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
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

/** How long a Render build waits for the upload of its own assets. Uploads take about two minutes. */
const RENDER_WAIT_SECONDS = 480;

/** Only Render deploys wait: a commit on main can be building before its upload has finished. */
export function releaseWaitMs(env: Record<string, string | undefined>): number {
  const set = env.ASSET_RELEASE_WAIT_SECONDS?.trim();
  const seconds = set && Number.isFinite(Number(set)) ? Number(set) : env.RENDER === "true" ? RENDER_WAIT_SECONDS : 0;
  return Math.max(0, seconds) * 1_000;
}

export interface Wait {
  waitMs: number;
  intervalMs?: number;
  request?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<unknown>;
}

/** Ask again until the release is published or the time is up. An empty result means use local assets. */
export async function waitForRelease(
  base: string, version: string, inventory: Inventory,
  { waitMs, intervalMs = 15_000, request = fetch, now = Date.now, sleep = delay }: Wait,
): Promise<string> {
  const deadline = now() + waitMs;
  for (;;) {
    const release = await publishedReleaseUrl(base, version, inventory, request);
    const left = deadline - now();
    if (release || left <= 0) return release;
    console.info(`Waiting for asset release ${version} (up to ${Math.ceil(left / 1_000)} s more)`);
    await sleep(Math.min(intervalMs, left));
  }
}

export async function resolveBuildAssetRelease(base: string, cwd: string, wait: Wait = { waitMs: 0 }): Promise<string> {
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
    return await waitForRelease(base, version, inventory, wait);
  } catch {
    return "";
  }
}
