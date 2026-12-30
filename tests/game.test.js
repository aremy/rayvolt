import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { Game, W, H, mulberry } from '../js/engine.js';
import { arena } from '../js/modes.js';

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

test("accélérer dépense l'énergie", () => {
  const g = pair({ x: 5, z: 5, dir: 0 }, far), r = g.riders[0];
  r.wantBoost = true; run(g, 0.5);
  assert.ok(r.energy < 0.4); assert.ok(r.x > 12);
});

function rate(auto, level, rivals, n = 40) {
  let won = 0;
  for (let s = 0; s < n; s++) {
    const g = run(arena.createRound({ level, rivals, auto, rng: mulberry(s * 7919 + 1) }), 400);
    assert.ok(g.over, 'une manche se termine toujours');
    won += g.over === 'win';
  }
  return won / n;
}

test("les trois niveaux d'IA sont vraiment gradués", () => {
  const [a, b, c] = [0, 1, 2].map((level) => rate(1, level, 3));
  console.log('joueur « Pilote » contre Novice, Pilote, As :', a, b, c);
  assert.ok(a > b + 0.1 && b > c + 0.1);
});

test('le service worker liste tous les fichiers du jeu', () => {
  const root = new URL('../', import.meta.url).pathname;
  const walk = (d) => readdirSync(root + d).flatMap((f) => statSync(root + d + '/' + f).isDirectory() ? walk(d + '/' + f) : [d + '/' + f]);
  const files = ['js', 'css', 'assets', 'vendor'].flatMap(walk).filter((f) => !/LICENSE|share\.png/.test(f));
  const sw = readFileSync(root + 'sw.js', 'utf8');
  for (const f of files) assert.ok(sw.includes(`'${f}'`), f + ' manque dans sw.js');
  for (const [, f] of sw.matchAll(/^\s+'([^']+)',$/gm)) if (f !== './') assert.ok(statSync(root + f).isFile());
});
