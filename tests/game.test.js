import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { Game } from '../js/engine.js';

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

test("les trois niveaux d'IA sont vraiment gradués", async () => {
  // Un fil par niveau : beaucoup de manches, sans attendre longtemps.
  const [a, b, c] = await Promise.all([0, 1, 2].map((level) => new Promise((ok, ko) => {
    new Worker(new URL('./duel.js', import.meta.url), { workerData: { auto: 1, level, rivals: 3, rounds: 60 } }).on('message', ok).on('error', ko);
  })));
  console.log('joueur « Pilote » contre Novice, Pilote, As :', a, b, c);
  assert.ok(a > b + 0.08 && b > c + 0.08);
});

test('le service worker liste tous les fichiers du jeu', () => {
  const root = new URL('../', import.meta.url).pathname;
  const walk = (d) => readdirSync(root + d).flatMap((f) => statSync(root + d + '/' + f).isDirectory() ? walk(d + '/' + f) : [d + '/' + f]);
  const files = ['js', 'css', 'assets', 'vendor'].flatMap(walk).filter((f) => !/LICENSE|share\.png/.test(f));
  const sw = readFileSync(root + 'sw.js', 'utf8');
  for (const f of files) assert.ok(sw.includes(`'${f}'`), f + ' manque dans sw.js');
  for (const [, f] of sw.matchAll(/^\s+'([^']+)',$/gm)) if (f !== './') assert.ok(statSync(root + f).isFile());
});
