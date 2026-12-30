// La carte « Ville » : des pâtés de maisons découpés au hasard par des rues d'une case de large.
// La moitié gauche est tirée au sort puis reflétée : personne n'est avantagé.
import { W, H, WALL, CRATE, SOLID } from './engine.js';

/** Quartier jouable, au centre ; tout autour, la ville continue mais ne se démolit pas. */
export const AREA = { x0: 28, z0: 17, x1: 68, z1: 43 };
const MID = 48;

const HERO_START = { x: AREA.x0, z: 30, dir: 3 };
const FOE_STARTS = [{ x: AREA.x1, z: 24, dir: 3 }, { x: AREA.x1, z: 36, dir: 1 }, { x: 58, z: AREA.z1, dir: 2 }];

export function createCity(rng) {
  const cells = new Uint8Array(W * H).fill(SOLID), height = new Float32Array(W * H);
  const { x0, z0, x1, z1 } = AREA;
  // Ville alentour : des îlots plus hauts vers le fond, bas devant la caméra.
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const n = (((x >> 2) * 73 + (z >> 2) * 151) % 17) / 17, far = Math.max(0, z0 - z) / 17 + Math.max(0, x0 - x, x - x1) / 28;
    height[z * W + x] = z > z1 ? 0.4 + n * 0.3 : 0.6 + n * 0.7 + far * (1 + n * 3);
  }
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) cells[z * W + x] = 0;

  const block = (a, b, c, d) => {
    if (c - a < 4 && d - b < 3 && rng() < 0.07) return; // une petite place
    const h = 0.45 + rng() * 0.4;
    for (let z = b; z <= d; z++) for (let x = a; x <= c; x++) for (const k of [x, 2 * MID - x]) { cells[z * W + k] = WALL; height[z * W + k] = h; }
  };
  /** Découpe un rectangle par une rue, jusqu'à obtenir des pâtés de taille variée. */
  const split = (a, b, c, d) => {
    const w = c - a + 1, h = d - b + 1;
    if (w <= 5 && h <= 4 && (w * h <= 9 || rng() < 0.3)) return block(a, b, c, d);
    const wide = w < 5 ? false : h < 5 ? true : w > h * (0.7 + rng() * 0.6);
    if (wide ? w < 5 : h < 5) return block(a, b, c, d);
    if (wide) { const s = a + 2 + Math.floor(rng() * (w - 4)); split(a, b, s - 1, d); split(s + 1, b, c, d); }
    else { const s = b + 2 + Math.floor(rng() * (h - 4)); split(a, b, c, s - 1); split(a, s + 1, c, d); }
  };
  split(x0 + 1, z0 + 1, MID - 1, z1 - 1);

  const free = [];
  for (let i = 0; i < cells.length; i++) if (!cells[i]) free.push(i);
  // Caisses : une case, jamais au ras d'un départ.
  const starts = [HERO_START, ...FOE_STARTS];
  for (let left = 34, tries = 0; left && tries < 900; tries++) {
    const i = free[Math.floor(rng() * free.length)], x = i % W, z = (i / W) | 0;
    if (cells[i] || starts.some((s) => Math.abs(s.x - x) + Math.abs(s.z - z) < 5)) continue;
    cells[i] = CRATE; height[i] = 0.42; left--;
  }
  return { cells, height, free, hero: HERO_START, foes: FOE_STARTS, tight: true, speed: 7, trail: 10, grow: 0.25, power: 2 };
}
