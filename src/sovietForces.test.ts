import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { stepAutonomousAircraft, type AutonomousAircraft } from "./autonomousAircraft.ts";
import { createBearPatrol } from "./bearPatrol.ts";
import { carrierPose } from "./carrier.ts";
import { FLEET, shipMotion } from "./fleet.ts";
import { liveBetweenFlights, newWorld, restoreWorld, saveWorld, type World } from "./morayWorld.ts";
import { createMeasures, fromResponse, judge, judgeExercise, MIDDLE, nervousness, readMeasures, settle, VERDICTS, type Heat, type Measures } from "./measures.ts";
import { createCruiser, sail, stepSurfaceShip, type SurfaceShip } from "./sovietCruiser.ts";
import { createSovietState, passTime, SEA_ROOM, seaRoom, stepSoviets, type SovietEvent, type SovietInput, type SovietState } from "./sovietForces.ts";
import { readSignals } from "./sovietSignals.ts";
import { createStores } from "./stores.ts";
import { createTerrainStore, type TerrainManifest } from "./terrain.ts";

const manifest = JSON.parse(readFileSync(new URL("./terrainManifest.json", import.meta.url), "utf8")) as TerrainManifest;
const bytes = readFileSync(new URL("../public/terrain/overview.bin", import.meta.url));
const terrain = createTerrainStore(manifest, new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2));

interface Scene { soviet: SovietState; measures: Measures; heat: Heat; bear: AutonomousAircraft; ship: SurfaceShip }
type Company = (s: Scene & { t: number }) => Partial<SovietInput>;
/** Runs only the Soviets, with whoever `company` sends to meet them. */
function run(seed: number, seconds: number, company: Company = () => ({}), change: (s: Scene) => void = () => {}, watch: (s: Scene & { t: number }) => void = () => {}, close = false) {
  const bear = createBearPatrol(0, seed), ship = createCruiser(close), soviet = createSovietState(seed, bear.route.map(w => ({ ...w })), bear.waypoint);
  const scene = { soviet, bear, ship, measures: createMeasures(), heat: { tension: 0 } }, events: (SovietEvent & { t: number })[] = [], aims: string[] = [];
  change(scene);
  for (let t = 1; t <= seconds; t++) {
    for (let i = 0; i < 4; i++) stepAutonomousAircraft(bear, 0.25);
    stepSurfaceShip(ship, 1, t);
    events.push(...stepSoviets(soviet, { time: t, seconds: 1, ...scene, fighters: [], ...company({ ...scene, t }) }).map(e => ({ ...e, t })));
    const now = `${soviet.bear.aim}/${soviet.ship.aim}`;
    if (aims.at(-1) !== now) aims.push(now);
    watch({ ...scene, t });
  }
  return { ...scene, events, aims };
}
const beside = (bear: AutonomousAircraft) => ({ north: bear.north, east: bear.east - 400, altitude: bear.altitude });
const near = (ship: SurfaceShip, metres: number, altitude: number) => ({ north: ship.motion.north + metres, east: ship.motion.east, altitude });
const share = (seeds: number, count: (seed: number) => boolean) => Array.from({ length: seeds }, (_, i) => count(i + 1)).filter(Boolean).length / seeds;

test("with nobody about, they start, change and finish things by themselves, and no two worlds go the same way", () => {
  const worlds = [1, 2, 3, 4, 5, 6].map(seed => run(seed, 5 * 3600));
  for (const { aims } of worlds) assert.ok(new Set(aims.map(a => a.split("/")[0])).size >= 3 && new Set(aims.map(a => a.split("/")[1])).size >= 2, aims.join(" "));
  assert.equal(new Set(worlds.map(w => w.aims.join())).size, worlds.length);
  assert.deepEqual(run(3, 5 * 3600).soviet, worlds[2].soviet, "the same seed repeats exactly");
});

test("the cruiser keeps to open water and out of everyone's way, whatever she is doing", () => {
  const done = new Set<string>();
  for (let seed = 1; seed <= 10; seed++) run(seed, 8 * 3600, undefined, undefined, ({ ship: { motion: m }, soviet, t }) => {
    done.add(soviet.ship.aim);
    if (t % 10) return;
    for (const [n, e] of [[0, 0], [1500, 0], [-1500, 0], [0, 1500], [0, -1500]]) assert.equal(terrain.coarseHeight(m.east + e, m.north + n), 0);
    // Caithness is not in the overview terrain. Its east coast is no farther east than this.
    assert.ok(m.north < 60_000 || m.east > 20_000);
    const ark = carrierPose(t);
    assert.ok(Math.hypot(m.north - ark.north, m.east - ark.east) > 2000, `seed ${seed}, ${t} s, ${soviet.ship.aim}: Ark Royal`);
    for (const other of FLEET) { const at = shipMotion(other, t); assert.ok(Math.hypot(m.north - at.north, m.east - at.east) > 1000, `seed ${seed}, ${t} s: ${other.id}`); }
  }, seed > 8);
  assert.equal(done.size, 4);
  for (const p of SEA_ROOM) { const q = seaRoom(p); assert.ok(Math.hypot(p.north - q.north, p.east - q.east) < 1); }
  assert.ok(seaRoom({ north: 0, east: 30_000 }).north > 15_999);
});

test("being met turns some Bears back but not others, and sure crews press on more often", () => {
  const met: Company = ({ bear, t }) => ({ fighters: t > 60 ? [beside(bear)] : [] });
  const turned = (confidence: number) => share(40, seed => run(seed, 400, met, s => { s.measures.confidence = confidence; }).events.some(e => e.type === "turnedBack"));
  const timid = turned(0.1), sure = turned(0.9);
  assert.ok(timid > 0.4 && timid < 0.95 && sure > 0 && sure < timid - 0.2, `${timid} ${sure}`);
});

test("the Bear never comes over the coast", () => {
  for (let seed = 1; seed <= 6; seed++) run(seed, 6 * 3600, undefined, undefined, ({ bear, t }) =>
    assert.ok(t % 5 || terrain.coarseHeight(bear.east, bear.north) === 0, `seed ${seed}, ${t} s: ${bear.north} ${bear.east}`));
});

test("a Bear nobody meets may stay longer, and gets bolder; one that is met does not", () => {
  const alone = Array.from({ length: 30 }, (_, i) => run(i + 1, 1700));
  const stayed = alone.filter(r => r.soviet.notes.some(n => n.note === "arkStayed")).length;
  assert.ok(stayed > 5 && stayed < 28, `${stayed}`);
  assert.ok(alone.every(r => r.events.filter(e => e.type === "unanswered" && e.who.startsWith("aircraft")).length <= 1) && alone.some(r => r.measures.confidence > MIDDLE));
  assert.ok(alone.every(r => r.measures.trust === MIDDLE), "nobody blames the player");
});

test("a Bear that comes in closer and is then met makes one story, not two that contradict each other", () => {
  const seen = new Set<string>();
  for (let seed = 1; seed <= 40; seed++) {
    let closer = false, story = "";
    run(seed, 3 * 3600, ({ bear }) => closer ? { fighters: [beside(bear)] } : {}, undefined, ({ soviet: { notes, bear } }) => {
      const probes = notes.map(n => n.note).filter(n => /^probe|^deeper/.test(n));
      closer ||= probes.includes("probeDeeper");
      if (closer && !story && bear.decided) story = probes.filter(n => n !== "probeUnmet").join();
    });
    // One that was already leaving when they came has nothing to decide.
    if (story) seen.add(story);
  }
  assert.deepEqual([...seen].sort(), ["deeperMet", "deeperTurned"]);
});

test("what a meeting does to their confidence depends on how long Britain took, whoever came", () => {
  const after = (from: number, who: "fighters" | "player") => run(2, 4000, ({ bear, soviet }) => {
    const there = soviet.bear.here >= from && soviet.bear.waypoint < soviet.bear.route.length - 1;
    return who === "player" ? { player: there ? beside(bear) : undefined } : { fighters: there ? [beside(bear)] : [] };
  }).measures;
  const quick = after(200, "fighters"), slow = after(700, "fighters");
  assert.deepEqual([quick, slow].map(m => m.encounters[0].verdict), ["calm", "calm"]);
  assert.ok(quick.confidence < MIDDLE - 0.05 && slow.confidence > MIDDLE + 0.05, `${quick.confidence} ${slow.confidence}`);
  assert.equal(slow.trust, MIDDLE);
  const mine = after(700, "player");
  assert.ok(mine.trust > MIDDLE && mine.encounters[0].player, "late, but well handled");
  assert.ok(fromResponse(60, false) < 0 && fromResponse(1e5, false) > 0 && fromResponse(780, true) < 0);
});

test("shadowing the cruiser calmly can send her away; buzzing her never does", () => {
  const calm: Company = ({ ship, t }) => ({ player: t < 500 ? near(ship, 4000, 1000) : undefined });
  // In and out over her mast every two minutes, for as long.
  const rough: Company = ({ ship, t }) => ({ player: t < 500 ? near(ship, t % 120 < 20 ? 200 : 4000, 100) : undefined });
  const gone = (company: Company) => share(40, seed => run(seed, 600, company).events.some(e => e.type === "left" && e.player));
  const calmly = gone(calm);
  assert.ok(calmly > 0.25 && calmly < 0.9, `${calmly}`);
  assert.equal(gone(rough), 0);
  const { events, soviet, measures, heat } = run(1, 700, rough);
  assert.deepEqual(measures.encounters.filter(e => e.who.startsWith("ship")).map(e => e.verdict), ["aggressive"], "one verdict however many passes");
  assert.ok(heat.tension > 5 && measures.trust < MIDDLE);
  assert.equal(events.filter(e => e.type === "pressed").length, 1);
  assert.ok(soviet.notes.some(n => n.note === "shipStubborn"));
});

test("a passing look and one low pass do not count as pressing her", () => {
  assert.ok(!run(1, 300, ({ ship, t }) => ({ player: near(ship, Math.abs(t - 100) * 200, 100) })).events.some(e => e.type === "pressed" || e.type === "left"));
});

test("a bomb makes her withdraw, and another ship comes in place of a sunk one, from far out", () => {
  const { events, soviet, ship, measures, heat } = run(1, 200, ({ ship, t }) => { if (t === 50) ship.nearMisses++; return {}; });
  assert.ok(events.some(e => e.type === "left" && !e.player) && soviet.ship.aim === "away" && soviet.notes.at(-1)!.note === "shipBombed");
  const minds = { measures, heat };
  assert.deepEqual(measures.encounters.map(e => e.verdict), ["attacked"]);
  const wreck = { ...ship.motion };
  ship.disabledAt = ship.sunkAt = 200;
  stepSoviets(soviet, { time: 201, seconds: 1, ship, fighters: [], ...minds });
  passTime(soviet, 1, 210, minds, undefined, ship);
  assert.deepEqual(ship.motion, wreck, "a wreck goes nowhere");
  ship.disabledAt = ship.sunkAt = Infinity;
  passTime(soviet, 0.01, 220, minds, undefined, ship);
  assert.ok(ship.motion.north > 100_000 && !soviet.ship.lost);
});

test("crowding a Bear is noticed once, raises tension and costs trust", () => {
  const { events, measures, heat } = run(1, 4000, ({ bear, soviet, t }) => ({ player: t > 60 && t < 300 && soviet.bear.aim === "ark" ? { north: bear.north + 50, east: bear.east, altitude: bear.altitude } : undefined }));
  assert.equal(events.filter(e => e.type === "pressed").length, 1);
  assert.equal(measures.encounters[0].verdict, "aggressive");
  assert.ok(heat.tension > 10 && measures.trust < MIDDLE);
});

test("each measure moves without the others, stays in bounds and fades", () => {
  const moved = (verdict: (typeof VERDICTS)[number], player: boolean, waited = 0) => {
    const measures = createMeasures(), heat = { tension: 20 };
    judge(measures, heat, { who: "aircraft:x", verdict, player, waited, at: 0 }, 1);
    const now = readMeasures({ measures, theatre: heat });
    return [now.confidence - MIDDLE, now.tension - 0.2, now.trust - MIDDLE].map(x => Math.sign(Math.round(x * 1000)));
  };
  assert.deepEqual(moved("calm", false), [-1, 0, 0]);
  assert.deepEqual(moved("calm", true, 540), [0, 0, 1]);
  assert.deepEqual(moved("unanswered", false), [1, 0, 0]);
  assert.deepEqual(moved("abandoned", true), [0, 0, -1]);
  assert.deepEqual(moved("warnedOff", true), [1, -1, 1]);
  const measures = createMeasures(), heat = { tension: 0 };
  for (let i = 0; i < 40; i++) judge(measures, heat, { who: "x", verdict: "aggressive", player: true, at: i });
  assert.deepEqual([measures.confidence, measures.trust, heat.tension, measures.encounters.length], [0, 0, 100, 20]);
  settle(measures, 24 * 3600);
  assert.ok(measures.confidence > measures.trust && measures.trust > 0, "trust is slowest to recover");
  const before = { ...measures };
  judgeExercise(measures, { met: 4, judged: 4, lost: false });
  assert.ok(measures.trust > before.trust && measures.confidence === before.confidence && heat.tension === 100);
  assert.ok(nervousness(0.1, 0.9) > nervousness(0.9, 0.9) && nervousness(0.1, 0) === 0);
  assert.deepEqual(readMeasures(undefined), { confidence: 0.5, tension: 0, trust: 0.5 });
});

const save = (world: World) => saveWorld(world, { time: world.time, aircraft: world.aircraft, ships: createStores().ships, cruiser: world.cruiser!, stocks: { fuelStockKg: 1000, storeStock: 4 }, ...world.saved! });

test("between flights they get on with it, so the same save never opens on the same scene twice", () => {
  const first = newWorld(1);
  liveBetweenFlights(first, 0.4);
  first.time += 600;
  const text = save(first), scenes = [0.1, 0.35, 0.6, 0.85].map(luck => {
    const world = restoreWorld(text)!;
    world.saved!.radio = { known: ["aircraft:bear-patrol-1"], reported: { "ship:sverdlov-1": 5 } };
    liveBetweenFlights(world, luck);
    assert.equal(world.time, first.time, "the world clock stands still");
    assert.deepEqual([world.saved!.radio, world.saved!.theatre.contacts], [{ known: [], reported: {} }, {}], "whatever turns up is new");
    const again = restoreWorld(text)!;
    liveBetweenFlights(again, luck);
    assert.deepEqual(again.saved!.soviet, world.saved!.soviet, "the same luck repeats");
    return `${Math.round(world.cruiser!.motion.north)} ${world.saved!.soviet.bear.aim} ${Math.round(world.aircraft[4].state.north)}`;
  });
  assert.equal(new Set(scenes).size, 4);
  // A false start carries straight on.
  const soon = restoreWorld(text)!, before = structuredClone(soon.saved!.soviet);
  soon.time = before.caughtUp! + 60;
  liveBetweenFlights(soon, 0.5);
  assert.deepEqual(soon.saved!.soviet, before);
});

test("their plans, and the cruiser's place, are kept with the world, and older worlds gain them", () => {
  const world = newWorld(2);
  liveBetweenFlights(world, 0.7);
  const text = save(world), next = restoreWorld(text)!;
  assert.deepEqual(next.saved!.soviet, world.saved!.soviet);
  assert.ok(Math.hypot(next.cruiser!.motion.north - world.cruiser!.motion.north, next.cruiser!.motion.east - world.cruiser!.motion.east) < 1e-6);
  assert.deepEqual(next.saved!.measures, world.saved!.measures);
  assert.deepEqual(next.aircraft[4].state.route, world.saved!.soviet.bear.route);
  const old = JSON.parse(text);
  delete old.soviet; delete old.cruiserAt; delete old.measures;
  Object.assign(old.theatre, { visit: 1, waypoint: 2, sought: { north: 30_000, east: 5_000 } });
  old.aircraft["aircraft:bear-patrol-1"].waypoint = 2;
  assert.equal(restoreWorld(JSON.stringify(old))!.saved!.soviet.bear.aim, "ark");
});

test("the start menu says what they did and why, and survives a damaged save", () => {
  const { soviet } = run(4, 4 * 3600), lines = readSignals(soviet).map(s => `${s.text} ${s.ago}`);
  const seen = { encounters: [{ who: "x", verdict: "calm", player: true, at: soviet.age - 9000 }] };
  assert.match(readSignals(soviet, seen)[0].text, /^Command is pleased/);
  assert.equal(readSignals(soviet, seen).length, 3);
  assert.equal(lines.length, 3);
  for (const line of lines) assert.match(line, /^[A-Z].+\. \d+ (min|h) ago$/);
  for (const bad of [undefined, null, 7, {}, { age: 5, notes: [null, { note: "x", at: 1 }] }]) assert.deepEqual(readSignals(bad), []);
});

test("she sails smoothly from her circle into her own course", () => {
  const ship = createCruiser();
  for (let i = 0; i < 100; i++) sail(ship, 1);
  ship.helm = { heading: ship.motion.heading + 2, speed: 13 };
  for (let i = 0; i < 600; i++) {
    const { north, east, heading } = ship.motion;
    sail(ship, 0.5);
    assert.ok(Math.hypot(ship.motion.north - north, ship.motion.east - east) < 7 && Math.abs(ship.motion.heading - heading) < 0.01);
  }
  assert.ok(Math.abs(Math.hypot(ship.motion.northMps, ship.motion.eastMps) - 13) < 0.01);
});
