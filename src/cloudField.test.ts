import test from "node:test";
import assert from "node:assert/strict";
import { buildCloudField, cloudWidth, cloudLayers, conditions, skyBufferSize } from "./cloudField.ts";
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
