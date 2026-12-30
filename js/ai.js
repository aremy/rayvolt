// Les trois niveaux d'adversaires. Un cerveau est appelé à chaque case : il tourne ou non, et accélère ou non.
import { W, H, DIRS, CRATE } from './engine.js';

const free = (g, r, dir) => !g.blocked(r.x + DIRS[dir][0], r.z + DIRS[dir][1]);
const choices = (g, r) => [r.dir, (r.dir + 1) % 4, (r.dir + 3) % 4].filter((d) => free(g, r, d));

function ray(g, r, dir, max = 60) {
  const [dx, dz] = DIRS[dir];
  let n = 0;
  while (n < max && !g.blocked(r.x + dx * (n + 1), r.z + dz * (n + 1))) n++;
  return n;
}

const target = (g, r) => g.riders.find((o) => o.alive && o.team !== r.team);

// Parcours en largeur, tampons réutilisés pour ne rien allouer à chaque case.
const owner = new Int8Array(W * H);
const queue = new Int32Array(W * H);

/** Partage la grille entre les départs : chaque case va à celui qui l'atteint le premier. */
function territory(g, starts, cap = W * H) {
  owner.fill(-1);
  const count = new Array(starts.length).fill(0);
  count.touch = new Array(starts.length).fill(false); // ce territoire en rencontre-t-il un autre ?
  let head = 0, tail = 0;
  starts.forEach((s, k) => { const i = s.z * W + s.x; owner[i] = k; queue[tail++] = i; });
  while (head < tail && head < cap) {
    const i = queue[head++], k = owner[i], x = i % W, z = (i / W) | 0;
    for (const [dx, dz] of DIRS) {
      const nx = x + dx, nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
      const j = nz * W + nx;
      if (g.grid[j] && g.grid[j] !== CRATE) continue;
      if (owner[j] !== -1) { if (owner[j] !== k) count.touch[k] = count.touch[owner[j]] = true; continue; }
      owner[j] = k; count[k]++; queue[tail++] = j;
    }
  }
  return count;
}

const ahead = (r, dir) => ({ x: r.x + DIRS[dir][0], z: r.z + DIRS[dir][1] });
const walls = (g, p) => DIRS.reduce((n, [dx, dz]) => n + g.blocked(p.x + dx, p.z + dz), 0);

/** Risque de choc frontal : une tête adverse peut atteindre cette case, ou l'une de ses voisines, en même temps. */
function danger(g, r, p) {
  let risk = g.map && g.threat(p.x, p.z) ? 1 : 0;
  for (const o of g.riders) {
    if (o === r || !o.alive) continue;
    const [dx, dz] = DIRS[o.dir];
    const near = Math.abs(o.x + dx - p.x) + Math.abs(o.z + dz - p.z);
    if (near <= (g.tight ? 1 : 3)) risk += near <= 1 ? 1 : 0.35;
  }
  return risk;
}

/** Bombes et tirs : lâcher une bombe quand un ennemi est proche, tirer quand un mur ferme la route. */
function arms(g, r, foe, nerve) {
  if (!g.map) return;
  const room = g.tight ? 3 : 10;
  if (r.shots && ray(g, r, r.dir, 4) < (g.tight ? 1 : 4) && (choices(g, r).length < 2 || g.rng() < nerve)) g.fire(r);
  const near = foe ? Math.abs(foe.x - r.x) + Math.abs(foe.z - r.z) : 99;
  // Jamais dans une impasse : il faut de la place devant soi pour s'éloigner.
  if (g.time > 2 && r.out < r.bombs && ray(g, r, r.dir, room) === room && g.rng() < (near < (g.tight ? 6 : 16) ? nerve : nerve / 12)) g.drop(r);
}

/** Bonus proche, visible en ligne droite dans cette direction. */
function lure(g, r, d) {
  const [dx, dz] = DIRS[d];
  for (const it of g.items) {
    const ax = it.x - r.x, az = it.z - r.z, along = ax * dx + az * dz, off = Math.abs(ax * dz) + Math.abs(az * dx);
    if (along > 0 && along < 16 && off <= 1) return 25;
  }
  return 0;
}

/** Novice : voit court, tourne un peu au hasard et a des absences. */
function novice() {
  let absent = 0;
  return (g, r) => {
    if (absent > 0) { absent--; return; }
    arms(g, r, null, 0.03);
    if (g.time > 3 && g.rng() < 0.022) { absent = 5; return; }
    const opts = choices(g, r);
    if (!opts.length) return;
    const sight = 1 + Math.floor(g.rng() * 4);
    if (ray(g, r, r.dir, sight) >= sight && g.rng() > 0.035) return;
    const sides = opts.filter((d) => d !== r.dir);
    if (!sides.length) return;
    sides.sort((a, b) => ray(g, r, b) - ray(g, r, a));
    g.turn(r, sides[sides.length > 1 && g.rng() < 0.2 ? 1 : 0]);
  };
}

/** Pilote : garde de la place devant lui et vient couper la route du joueur. */
function pilot() {
  let wait = 0;
  return (g, r) => {
    let opts = choices(g, r);
    if (!opts.length && g.fire(r)) opts = choices(g, r);
    if (!opts.length) return;
    if (--wait > 0 && ray(g, r, r.dir, 2) === 2) return;
    wait = 3;
    // Un seul chasseur à la fois : les autres occupent le terrain.
    const hunter = g.riders.find((o) => o.alive && o.team === r.team) === r;
    const foe = hunter ? target(g, r) : null;
    arms(g, r, target(g, r), g.tight ? 0.05 : 0.12);
    const lead = 5 + r.id * 3;
    const [fx, fz] = foe ? DIRS[foe.dir] : [0, 0];
    let best = r.dir, top = -Infinity;
    for (const d of opts) {
      const p = ahead(r, d);
      const room = territory(g, [p], 260)[0];
      let score = Math.min(room, 260) + (d === r.dir ? 6 : 0) + g.rng() * 8 - danger(g, r, p) * 160 + lure(g, r, d);
      if (foe) score -= 1.4 * (Math.abs(p.x + DIRS[d][0] * 4 - foe.x - fx * lead) + Math.abs(p.z + DIRS[d][1] * 4 - foe.z - fz * lead));
      if (score > top) { top = score; best = d; }
    }
    g.turn(r, best);
    r.wantBoost = r.wantBoost ? r.energy > 0.15 && ray(g, r, r.dir, 6) === 6
      : r.energy > 0.8 && ray(g, r, r.dir, 14) === 14 && g.rng() < 0.15;
  };
}

/** As : raisonne en territoire, réduit celui du joueur et accélère pour fermer la porte. */
function ace() {
  return (g, r) => {
    let opts = choices(g, r);
    if (!opts.length && g.fire(r)) opts = choices(g, r);
    if (!opts.length) return;
    const foe = target(g, r);
    arms(g, r, foe, 0.2);
    const others = g.riders.filter((o) => o.alive && o !== r && o !== foe);
    let best = opts[0], top = -Infinity;
    for (const d of opts) {
      const p = ahead(r, d);
      const starts = foe ? [foe, p, ...others] : [p, ...others];
      const areas = territory(g, starts);
      const me = foe ? 1 : 0, own = areas[me], theirs = foe ? areas[0] : 0;
      const sealed = !areas.touch[me];
      // Place totale accessible : recalculée seulement si elle risque d'être petite.
      const alone = sealed || own >= 90 ? own : territory(g, [p])[0];
      let score = own - 1.1 * theirs + (d === r.dir ? 1.5 : 0);
      score -= danger(g, r, p) * 500 - lure(g, r, d);
      const tiny = g.tight ? 45 : 90;
      if (alone < tiny) score += alone * 6 - tiny * 8;      // ne pas s'enfermer
      if (sealed) score += walls(g, p) * 2.5; // seul dans sa poche : la remplir serré
      if (score > top) { top = score; best = d; }
    }
    g.turn(r, best);
    const near = foe ? Math.abs(foe.x - r.x) + Math.abs(foe.z - r.z) : 99;
    const clear = ray(g, r, r.dir, 7) === 7;
    r.wantBoost = clear && near < 20 && r.energy > (r.wantBoost ? 0.05 : 0.45);
  };
}

export const LEVELS = [novice, pilot, ace];
