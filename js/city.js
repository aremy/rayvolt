// La carte « Ville » : des pâtés de maisons irréguliers, des rues, et des caisses qui cachent des bonus.
import { W, H, WALL, CRATE } from './engine.js';

const COLS = [[6, 17], [24, 33], [40, 55], [62, 71], [78, 89]];
const ROWS = [[6, 13], [20, 26], [33, 39], [46, 53]];
export const AVENUES = [2.5, 20.5, 36.5, 58.5, 74.5, 92.5];   // axes des rues nord-sud
export const STREETS = [2.5, 16.5, 29.5, 42.5, 56.5];         // axes des rues est-ouest

/** Départs dans l'axe des rues est-ouest. */
export const LANES = { 1: [30], 2: [16, 43], 3: [16, 30, 43] };

export function createCity(rng) {
  const cells = new Uint8Array(W * H), height = new Float32Array(W * H);
  const fill = (x0, z0, x1, z1, value, h) => {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { cells[z * W + x] = value; height[z * W + x] = h; }
  };
  const tall = (a, b) => 1.5 + ((a * 7 + b * 5) % 6) * 0.36;
  ROWS.forEach(([z0, z1], b) => {
    const m = Math.min(b, 3 - b); // haut et bas en miroir : personne n'est avantagé
    COLS.forEach(([x0, x1], a) => {
      if (m === 1 && a === 2) { // la place centrale : quatre angles, une cour ouverte
        fill(x0, z0, x0 + 3, z1, WALL, 2.6); fill(x1 - 3, z0, x1, z1, WALL, 2.6);
        return;
      }
      if (m === 0 && a % 2 === 0) { // pâté coupé par une ruelle
        const cut = Math.floor((x0 + x1) / 2) - 1;
        fill(x0, z0, cut - 1, z1, WALL, tall(a, m)); fill(cut + 4, z0, x1, z1, WALL, tall(a + 1, m));
        return;
      }
      fill(x0, z0, x1, z1, WALL, tall(a, m));
      const n = b < 2 ? z0 : z1 - 1; // un décrochement, plus bas
      fill(x0, n, x0 + 3, n + 1, WALL, 1.1);
    });
  });
  // Caisses de 2 × 2, hors des lignes de départ.
  let left = 26;
  for (let tries = 0; left && tries < 900; tries++) {
    const x = 1 + Math.floor(rng() * (W - 3)), z = 1 + Math.floor(rng() * (H - 3));
    if ((x < 30 || x > 64) && LANES[3].some((l) => Math.abs(l - z) < 4)) continue;
    let clear = true;
    for (let b = -1; b <= 2; b++) for (let a = -1; a <= 2; a++) if (cells[(z + b) * W + x + a] === CRATE) clear = false;
    for (let b = 0; b <= 1; b++) for (let a = 0; a <= 1; a++) if (cells[(z + b) * W + x + a]) clear = false;
    if (clear) { fill(x, z, x + 1, z + 1, CRATE, 0.9); left--; }
  }
  return { cells, height };
}
