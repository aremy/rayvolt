// Un mode décrit une partie : qui est sur la grille à chaque manche et quand la partie s'arrête.
// Le mode campagne viendra ici, à côté de « arena », sans toucher au moteur.
import { Game, W, H } from './engine.js';
import { LEVELS } from './ai.js';

export const arena = {
  id: 'arena',
  roundsToWin: 3,
  /** auto : un niveau d'IA pilote aussi le joueur (accueil, tests). */
  createRound({ level, rivals, auto = null, rng }) {
    const mid = H / 2;
    const rows = { 1: [mid], 2: [mid - 8, mid + 8], 3: [mid - 11, mid, mid + 11] }[rivals];
    return new Game([
      { x: 7, z: mid, dir: 0, team: 0, brain: auto === null ? null : LEVELS[auto]() },
      ...rows.map((z) => ({ x: W - 8, z, dir: 2, team: 1, brain: LEVELS[level]() })),
    ], rng);
  },
};
