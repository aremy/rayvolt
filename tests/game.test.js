import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { Game, W, WALL, CRATE, BLAST } from '../js/engine.js';

const DT = 1 / 120;
const run = (g, s) => { for (let t = 0; t < s && !g.over; t += DT) g.step(DT); return g; };
const pair = (a, b) => new Game([{ team: 0, ...a }, { team: 1, ...b }]);
const far = { x: 50, z: 30, dir: 2 };

test('le bord élimine', () => {
  const g = run(pair({ x: 3, z: 5, dir: 2 }, far), 3);
  assert.equal(g.over, 'lose');
});

test('un virage laisse un coin et change de direction', () => {
  const g = pair({ x: 5, z: 5, dir: 0 }, far);
  run(g, 0.3); g.steer(g.riders[0], 1); run(g, 0.3);
  assert.equal(g.riders[0].dir, 1);
  assert.equal(g.riders[0].points.length, 2);
  assert.ok(g.riders[0].z > 5);
});

test('le demi-tour direct est ignoré, le demi-tour en deux virages passe', () => {
  const g = pair({ x: 20, z: 5, dir: 0 }, far), r = g.riders[0];
  run(g, 0.2); g.steer(r, 2);
  assert.equal(r.queue.length, 0);
  g.steer(r, 1); g.steer(r, 2); run(g, 0.4);
  assert.equal(r.dir, 2); assert.ok(r.alive);
});

test('le sursis laisse tourner au dernier moment', () => {
  const g = pair({ x: 1, z: 5, dir: 2 }, far), r = g.riders[0];
  while (r.x > 0 || r.t < 0.35) g.step(DT);
  g.steer(r, 1); run(g, 0.5);
  assert.ok(r.alive);
});

test('face à face : égalité', () => {
  const brain = () => {};
  const g = run(pair({ x: 10, z: 5, dir: 0, brain }, { x: 21, z: 5, dir: 2, brain }), 5);
  assert.equal(g.over, 'draw');
});

test("le ruban d'un éliminé libère la grille", () => {
  const g = new Game([{ x: 5, z: 20, dir: 0, team: 0 }, { x: 3, z: 2, dir: 2, team: 1 }, { x: 55, z: 30, dir: 2, team: 1 }]);
  run(g, 1.5);
  assert.ok(!g.riders[1].alive);
  assert.equal(g.grid.includes(2), false);
});

test('le ruban s\'efface par la queue', () => {
  const g = pair({ x: 2, z: 5, dir: 0 }, { x: 90, z: 50, dir: 2 }), r = g.riders[0];
  run(g, 5.5);
  assert.ok(r.alive && r.tail > 0);
  assert.equal(g.blocked(2, 5), false);
  assert.equal(g.blocked(r.x - 5, 5), true);
});

test("accélérer dépense l'énergie", () => {
  const g = pair({ x: 5, z: 5, dir: 0 }, far), r = g.riders[0];
  r.wantBoost = true; run(g, 0.5);
  assert.ok(r.energy < 0.4); assert.ok(r.x > 12);
});

const empty = () => ({ cells: new Uint8Array(W * 60), height: new Float32Array(W * 60) });
const armed = (a, b, map = empty()) => new Game([{ team: 0, ...a }, { team: 1, ...b }], () => 0.5, map);
const away = { x: 80, z: 50, dir: 2 };

test('une bombe laisse une croix de lumière, puis la libère', () => {
  const g = armed({ x: 10, z: 20, dir: 0 }, away), r = g.riders[0];
  assert.ok(g.drop(r)); assert.equal(g.drop(r), false);
  run(g, 1.6);
  assert.equal(g.grid[17 * W + 10], BLAST);
  assert.equal(r.out, 0); assert.ok(r.alive);
  run(g, 1.5);
  assert.equal(g.grid[17 * W + 10], 0);
});

test('le souffle élimine, et un mur l\'arrête', () => {
  const map = empty();
  map.cells[20 * W + 14] = WALL;
  const g = armed({ x: 10, z: 30, dir: 0 }, away, map);
  g.riders[0].x = 40; g.bombs.push({ x: 10, z: 20, id: 1, power: 8, at: 0 }, { x: 42, z: 30, id: 1, power: 8, at: 0 });
  g.step(DT);
  assert.equal(g.grid[20 * W + 14], BLAST + 1); // la case du mur est tombée
  assert.equal(g.grid[20 * W + 15], 0);
  assert.equal(g.over, 'lose');
});

test('le tir ouvre un passage dans un mur et dans un ruban', () => {
  const map = empty();
  for (let z = 10; z < 30; z++) for (let x = 20; x < 23; x++) map.cells[z * W + x] = WALL;
  const g = armed({ x: 10, z: 20, dir: 0 }, away, map), r = g.riders[0];
  assert.ok(g.fire(r)); assert.equal(g.fire(r), false);
  run(g, 1.5);
  assert.ok(r.alive && r.x > 24);
});

test('une caisse tombe entière et donne un seul bonus, ramassé au passage', () => {
  const map = empty();
  for (const [x, z] of [[20, 20], [21, 20], [20, 21], [21, 21]]) map.cells[z * W + x] = CRATE;
  const g = armed({ x: 10, z: 20, dir: 0 }, away, map), r = g.riders[0];
  g.fire(r);
  assert.equal(g.grid.includes(CRATE), false); assert.equal(g.items.length, 1);
  const before = r.bombs + r.power + r.shots;
  run(g, 1);
  assert.ok(r.bombs + r.power + r.shots > before);
});

const alley = () => { // un couloir vers l'est, un coude, puis un carrefour en T
  const cells = new Uint8Array(W * 60).fill(WALL), open = (x, z) => { cells[z * W + x] = 0; };
  for (let x = 5; x <= 15; x++) open(x, 10);
  for (let z = 10; z <= 20; z++) open(15, z);
  for (let x = 8; x <= 22; x++) open(x, 20);
  open(80, 50); for (let x = 40; x < 80; x++) open(x, 50);
  return { cells, height: new Float32Array(W * 60), tight: true, speed: 7, trail: 12, power: 2, free: [10 * W + 5] };
};

test('rue étroite : un virage demandé trop tôt attend, un coude se suit, un carrefour attend le joueur', () => {
  const g = armed({ x: 5, z: 10, dir: 0 }, { ...away, brain: () => {} }, alley()), r = g.riders[0];
  g.steer(r, 1); run(g, 0.5);
  assert.ok(r.alive && r.dir === 0);
  g.steer(r, 0); // annule la demande
  run(g, 2.6);
  assert.ok(r.alive); assert.equal(r.dir, 1);
  assert.deepEqual([r.x, r.z], [15, 20]);
  g.steer(r, 2); run(g, 0.3);
  assert.equal(r.dir, 2); assert.ok(r.alive);
});

test('rouler dans une caisse la brise et donne le bonus', () => {
  const map = alley();
  map.cells[10 * W + 8] = CRATE;
  const g = armed({ x: 5, z: 10, dir: 0 }, { ...away, brain: () => {} }, map), r = g.riders[0], before = r.bombs + r.power + r.shots;
  run(g, 0.8);
  assert.ok(r.alive && r.x > 8); assert.ok(r.bombs + r.power + r.shots > before);
});

test('chaque ville est connectée et ses départs sont libres', async () => {
  const { createCity } = await import('../js/city.js');
  const { mulberry } = await import('../js/engine.js');
  for (let s = 0; s < 40; s++) {
    const c = createCity(mulberry(s)), seen = new Set([c.free[0]]), todo = [c.free[0]];
    while (todo.length) { const i = todo.pop(); for (const j of [i + 1, i - 1, i + W, i - W]) if ((c.cells[j] === 0 || c.cells[j] === CRATE) && !seen.has(j)) { seen.add(j); todo.push(j); } }
    assert.equal(seen.size, c.free.length);
    for (const p of [c.hero, ...c.foes]) assert.equal(c.cells[p.z * W + p.x], 0);
  }
});

for (const map of ['grid', 'city']) test("les trois niveaux d'IA sont vraiment gradués : " + map, async () => {
  const [a, b, c] = await Promise.all([0, 1, 2].map((level) => new Promise((ok, ko) => {
    new Worker(new URL('./duel.js', import.meta.url), { workerData: { map, auto: 1, level, rivals: 3, rounds: 60 } }).on('message', ok).on('error', ko);
  })));
  console.log(map, ': joueur « Pilote » contre Novice, Pilote, As :', a, b, c);
  assert.ok(a > b + 0.05 && b > c);
});

test('le service worker liste tous les fichiers du jeu', () => {
  const root = new URL('../', import.meta.url).pathname;
  const walk = (d) => readdirSync(root + d).flatMap((f) => statSync(root + d + '/' + f).isDirectory() ? walk(d + '/' + f) : [d + '/' + f]);
  const files = ['js', 'css', 'assets', 'vendor'].flatMap(walk).filter((f) => !/LICENSE|share\.png/.test(f));
  const sw = readFileSync(root + 'sw.js', 'utf8');
  for (const f of files) assert.ok(sw.includes(`'${f}'`), f + ' manque dans sw.js');
  for (const [, f] of sw.matchAll(/^\s+'([^']+)',$/gm)) if (f !== './') assert.ok(statSync(root + f).isFile());
});
