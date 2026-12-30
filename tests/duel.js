// Joue des manches sans affichage et renvoie la part gagnée par le joueur automatique.
import { parentPort, workerData } from 'node:worker_threads';
import { mulberry } from '../js/engine.js';
import { arena } from '../js/modes.js';

const { map, auto, level, rivals, rounds } = workerData;
let won = 0;
for (let s = 0; s < rounds; s++) {
  const g = arena.createRound({ level, rivals, auto, map, rng: mulberry(s * 7919 + 1) });
  while (!g.over && g.time < 400) g.step(1 / 120);
  if (!g.over) throw new Error('une manche ne se termine pas');
  won += g.over === 'win';
}
parentPort.postMessage(won / rounds);
