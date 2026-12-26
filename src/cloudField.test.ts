import test from "node:test";
import assert from "node:assert/strict";
import { buildCloudField, cloudWidth, cloudLayers, conditions, skyBufferSize, cloudAtlas, cloudAtlasSize, cloudStep } from "./cloudField.ts";
import { landscapeTexel } from "./airLight.ts";
import { defaultWeather, readPlan, setPlan, setWeather } from "./missions.ts";

test("both banks fade out at their boundaries and receive unobstructed light from above", () => {
  const data = buildCloudField((u,v) => landscapeTexel(u,v)[0] / 255);
  const stride = cloudWidth ** 2 * 4;
  assert.equal(data.length, stride * cloudLayers);
  let hasGap = false, hasShadow = false, hasBillow = false;
  for (let i = 0; i < stride; i += 4) {
    const top = data.length - stride + i;
    assert.equal(data[i] + data[i+2], 0);
    assert.deepEqual([...data.subarray(top, top+4)], [0, 255, 0, 255]);
    hasGap ||= data[i+1] === 255;
    hasShadow ||= data[i+1] < 32;
    hasBillow ||= data[i + stride * Math.floor(cloudLayers / 2)] > 200;
  }
  assert.ok(hasGap && hasShadow && hasBillow);
  for (let i = 0; i < data.length; i += 4) {
    assert.ok(data[i] <= data[i+2], "mist has at least as much cloud at the same relative height");
    assert.ok(data[i+1] >= data[i+3], "mist transmits no more direct light");
  }
});

test("weather survives a Moray or Glens restart without leaking Moray options into Glens", () => {
  for (const weather of ["clear", "mist", "broken"] as const) {
    const plan = { start: "approach", objective: "ark", weather, sea: "rough" } as const;
    const url = new URL("https://example.org/?region=moray");
    setPlan(url, plan);
    assert.deepEqual(readPlan(url.searchParams), plan);
    const glens = new URL("https://example.org/?region=glens");
    setWeather(glens, plan);
    assert.equal(glens.search, "?region=glens&weather=" + weather);
    setWeather(glens, { start: "airborne", objective: "target" });
    assert.equal(glens.search, "?region=glens");
  }
});

test("missing and unknown weather resolve to the broken cloud preset", () => {
  for (const value of ["", "rain", "constructor", "__proto__"]) {
    assert.equal(readPlan(new URLSearchParams({ weather: value })).weather ?? defaultWeather, "broken");
  }
  assert.equal(conditions.clear.cover, 0);
  assert.ok(conditions.mist.base < conditions.broken.base);
});

test("the sky target stays below full resolution and keeps the camera aspect on resize", () => {
  for (const [width, height] of [[1266, 585], [585, 1266], [1280, 720], [3840, 2160], [5120, 1440]]) {
    const sky = skyBufferSize(width, height);
    assert.ok(sky.width <= 1080 && sky.height <= 640);
    assert.ok(sky.width * sky.height < width * height * .4);
    // Each dimension may round by half a pixel.
    assert.ok(Math.abs(sky.width * height - sky.height * width) <= (width + height) / 2);
  }
  assert.deepEqual(skyBufferSize(0, 0), { width: 1, height: 1 });
});

test("cloud slices cover the full ray with finer spacing on nearby slopes", () => {
  const { columns, rows, near, reach } = cloudAtlas;
  const samples = Array.from({ length: columns * rows }, (_, i) => near * (2 ** (i * cloudStep) - 1));
  assert.equal(samples[0], 0);
  assert.ok(Math.abs(samples.at(-1)! - reach) < 1e-6);
  assert.ok(samples[1] < 40); // Characterise near-field spacing in metres.
  for (let i = 2; i < samples.length; i++) {
    assert.ok(samples[i] - samples[i-1] > samples[i-1] - samples[i-2]);
  }
});

test("cloud tiles stay aligned through orientation changes and bound the ray count", () => {
  for (const [w, h] of [[1266, 585], [585, 1266], [1280, 720], [3840, 2160], [5120, 1440]]) {
    const { width, height } = cloudAtlasSize(w, h);
    const x = width / cloudAtlas.columns, y = height / cloudAtlas.rows;
    assert.ok(Number.isInteger(x) && Number.isInteger(y));
    assert.ok(Math.abs(x * h - y * w) <= (w + h) / 2);
    // Characterisation of the GPU work budget, independent of terrain overdraw.
    assert.ok(width * height <= 345600 && width * height < w * h * .18);
  }
  assert.deepEqual(cloudAtlasSize(0, 0), { width: cloudAtlas.columns, height: cloudAtlas.rows });
});
