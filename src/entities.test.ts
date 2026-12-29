import assert from "node:assert/strict";
import test from "node:test";
import { createEntityRegistry } from "./entities.ts";

test("entities retain independent state and can be queried by kind", () => {
  const world = createEntityRegistry();
  const a = world.register({id:"aircraft:1",kind:"aircraft",state:{north:0}});
  const b = world.register({id:"aircraft:2",kind:"aircraft",state:{north:10}});
  const ship = world.register({id:"ship:alpha",kind:"ship",state:{speed:6}});
  a.state.north = 20;
  assert.equal(b.state.north,10);
  assert.equal(world.get(ship.id),ship);
  assert.deepEqual(world.list("aircraft"),[a,b]);
  assert.equal(world.size,3);
});
test("removal is independent and identifiers cannot be reused within a theatre", () => {
  const world = createEntityRegistry();
  const a = world.register({id:"aircraft:1",kind:"aircraft",state:{}});
  const ship = world.register({id:"ship:1",kind:"ship",state:{}});
  assert.throws(() => world.register(a), /previously issued/);
  assert.equal(world.remove(a.id),true);
  assert.equal(world.remove(a.id),false);
  assert.equal(world.get(a.id),undefined);
  assert.equal(world.get(ship.id),ship);
  assert.throws(() => world.register(a), /previously issued/);
  assert.equal(world.size,1);
});
test("identity is protected and registry instances are isolated", () => {
  const a = createEntityRegistry(), b = createEntityRegistry();
  const entity = {id:"ship:1",kind:"ship" as const,state:{speed:5}};
  const record = a.register(entity);
  entity.id = "changed";
  assert.equal(record.id,"ship:1");
  assert.ok(Object.isFrozen(record));
  assert.equal(b.size,0);
  b.register({ ...entity, id:"ship:1" });
  assert.throws(() => a.register({...entity,id:" "}), /Invalid/);
});
