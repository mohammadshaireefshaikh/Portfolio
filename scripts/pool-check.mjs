import assert from 'node:assert/strict';
import { PoolSim } from '../src/components/poolSim.js';

function settle(s) {
  for (let i = 0; i < 120 * 30 && s.moving; i++) s.step(1 / 120);
  assert.equal(s.moving, false, 'shot must settle');
  assert(s.balls.every(b => Number.isFinite(b.x) && Number.isFinite(b.y)), 'finite positions');
}
const rack = new PoolSim();
assert.equal(rack.balls.length, 16);
assert.equal(new Set(rack.balls.map(b => b.id)).size, 16);
assert.equal(rack.balls.find(b => b.id === 8).x, 752.4);
assert(rack.shoot(0, 1));
assert.equal(rack.shoot(0, 1), false, 'no shots during motion');
settle(rack);
assert.equal(rack.firstHit, 1, 'break hits apex');
assert(rack.balls.filter(b => b.id && (b.sunk || Math.abs(b.y - 250) > 80)).length > 0, 'break spreads rack');

const collision = new PoolSim();
collision.balls.slice(2).forEach(b => b.sunk = true);
Object.assign(collision.balls[1], { x: 350, y: 250 });
collision.shoot(0, 0.1);
for (let i = 0; i < 40; i++) collision.step(1 / 120);
assert(collision.balls[1].vx > 0, 'cue transfers momentum');

const scratch = new PoolSim();
scratch.balls[0].x = 80; scratch.balls[0].y = 80;
scratch.shoot(-Math.PI * 0.75, 0.3); settle(scratch);
assert(scratch.inHand, 'scratch allows placement');
assert.equal(scratch.placeCue(710, 250), false, 'reject overlap');
assert.equal(scratch.placeCue(2, 2), false, 'reject pocket');
assert.equal(scratch.shoot(0, 1), false, 'must place before shooting');
assert(scratch.placeCue(250, 250));

const rail = new PoolSim();
rail.balls.slice(1).forEach(b => b.sunk = true);
rail.shoot(Math.PI, 0.1);
for (let i = 0; i < 180; i++) rail.step(1 / 120);
assert(rail.balls[0].vx > 0, 'cushion reflects velocity');

const rules = new PoolSim('versus');
rules.shoot(0, 0.5); rules.firstHit = 1; rules.potted = [1]; rules.balls[1].sunk = true; rules.finishShot();
assert.deepEqual(rules.groups, ['solids', 'stripes']);
assert.equal(rules.player, 0, 'legal pot keeps turn');
rules.shoot(0, 0.5); rules.firstHit = 9; rules.potted = []; rules.railAfterHit = true; rules.finishShot();
assert.equal(rules.player, 1); assert(rules.inHand, 'wrong first contact is foul');

const early = new PoolSim('versus');
early.shots = 1; early.shoot(0, 0.5); early.firstHit = 1; early.potted = [8]; early.finishShot();
assert.equal(early.winner, 1, 'early 8 loses');

const win = new PoolSim('versus');
win.groups = ['solids', 'stripes'];
win.balls.filter(b => b.id > 0 && b.id < 8).forEach(b => b.sunk = true);
win.shoot(0, 0.5); win.firstHit = 8; win.potted = [8]; win.finishShot();
assert.equal(win.winner, 0, 'legal 8 wins');

const foulEight = new PoolSim('versus');
foulEight.groups = ['solids', 'stripes'];
foulEight.balls.filter(b => b.id > 0 && b.id < 8).forEach(b => b.sunk = true);
foulEight.shoot(0, 0.5); foulEight.firstHit = 8; foulEight.potted = [8, 0]; foulEight.finishShot();
assert.equal(foulEight.winner, 1, 'scratch on 8 loses');

const solo = new PoolSim();
solo.balls.slice(1).forEach(b => b.sunk = true);
solo.shoot(0, 0.5); solo.finishShot(); assert.equal(solo.winner, 0);
assert.equal(solo.shoot(0, 1), false, 'cannot shoot after result');
console.log('Pool checks passed: rack, break, collisions, cushions, scratch, placement, turn rules, early/legal/foul 8, solo completion.');
