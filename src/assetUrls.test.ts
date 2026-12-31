import assert from "node:assert/strict";
import test from "node:test";
import { assetUrls, loadAsset } from "./assetUrls.ts";
import { publishedReleaseUrl, releaseWaitMs, waitForRelease } from "../scripts/asset-release.ts";

const version = "a".repeat(40);
const base = "https://assets.example.test";
const release = `${base}/releases/${version}`;
const inventory = { objects: 2, bytes: 42 };

test("only synced public roots resolve to the immutable release", () => {
  for (const path of ["/models/a.glb", "/cockpit/a.json", "/terrain/c.bin", "/terrain-glens/overview.bin", "/sound/a.mp3"]) {
    assert.deepEqual(assetUrls(path, release + "/"), [release + path, path]);
    assert.deepEqual(assetUrls(path, ""), [path]);
  }
  for (const path of ["/mediapipe/model.task", "/models/../index.html", "/models/%2e%2e/index.html", "https://example.com/model.glb"]) {
    assert.deepEqual(assetUrls(path, release), [path]);
  }
});

test("a successful remote load avoids local IO and a failed one retries locally", async () => {
  const path = "/models/a.glb";
  const attempts: string[] = [];
  const read = async (url: string) => { attempts.push(url); return url; };
  assert.equal(await loadAsset(path, read, release), release + path);
  assert.deepEqual(attempts.splice(0), [release + path]);
  const value = await loadAsset(path, async url => {
    attempts.push(url);
    if (url !== path) throw new Error("remote parse failure");
    return "local model";
  }, release);
  assert.equal(value, "local model");
  assert.deepEqual(attempts, [release + path, path]);
});

test("local failure is surfaced and a local-only build makes one attempt", async () => {
  const path = "/sound/a.mp3";
  const attempts: string[] = [];
  const read = async (url: string) => { attempts.push(url); throw new Error(url); };
  await assert.rejects(loadAsset(path, read, ""), { message: path });
  assert.deepEqual(attempts.splice(0), [path]);
  await assert.rejects(loadAsset(path, read, release), { message: path });
  assert.deepEqual(attempts, [release + path, path]);
});

test("the build enables R2 only for a matching version and verified inventory", async () => {
  const ready = (data: unknown, status = 200): typeof fetch => async url => {
    assert.equal(url, release + "/_ready.json");
    return Response.json(data, { status });
  };
  assert.equal(await publishedReleaseUrl(base, version, inventory, ready({ version, ...inventory })), release);
  for (const data of [{ version: "b".repeat(40), ...inventory }, { version, objects: 1, bytes: 42 }, { version, objects: 2, bytes: 41 }]) {
    assert.equal(await publishedReleaseUrl(base, version, inventory, ready(data)), "");
  }
  assert.equal(await publishedReleaseUrl(base, version, inventory, ready({}, 404)), "");
  assert.equal(await publishedReleaseUrl(base, version, inventory, async () => new Response("invalid JSON")), "");
  assert.equal(await publishedReleaseUrl(base, version, inventory, async () => { throw new Error("offline"); }), "");
});

test("invalid version or endpoint never requests a readiness marker", async () => {
  let calls = 0;
  const request: typeof fetch = async () => { calls++; return Response.json({ version, ...inventory }); };
  assert.equal(await publishedReleaseUrl("http://assets.example.test", version, inventory, request), "");
  assert.equal(await publishedReleaseUrl(base, "latest", inventory, request), "");
  assert.equal(calls, 0);
});

/** A clock that only moves when the build sleeps. */
function fakeClock() {
  let time = 0;
  return { now: () => time, sleep: async (ms: number) => { time += ms; } };
}

test("a build waits for an upload that is still running", async () => {
  const clock = fakeClock();
  let calls = 0;
  const request: typeof fetch = async () => ++calls < 4
    ? new Response("", { status: 404 })
    : Response.json({ version, ...inventory });
  assert.equal(await waitForRelease(base, version, inventory, { waitMs: 480_000, request, ...clock }), release);
  assert.equal(calls, 4);
  assert.equal(clock.now(), 45_000);
});

test("a build gives up on a missing upload and uses local assets", async () => {
  const clock = fakeClock();
  const offline: typeof fetch = async () => { throw new Error("offline"); };
  assert.equal(await waitForRelease(base, version, inventory, { waitMs: 40_000, request: offline, ...clock }), "");
  assert.equal(clock.now(), 40_000);
});

test("only Render waits unless a wait is set", () => {
  assert.equal(releaseWaitMs({}), 0);
  assert.equal(releaseWaitMs({ RENDER: "true" }), 480_000);
  assert.equal(releaseWaitMs({ RENDER: "true", ASSET_RELEASE_WAIT_SECONDS: "0" }), 0);
  assert.equal(releaseWaitMs({ RENDER: "true", ASSET_RELEASE_WAIT_SECONDS: "soon" }), 480_000);
  assert.equal(releaseWaitMs({ ASSET_RELEASE_WAIT_SECONDS: "30" }), 30_000);
});
