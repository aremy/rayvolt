// Les règles du jeu, sans affichage ni son. Une case = une unité.
// Chaque pilote avance de case en case et laisse un ruban ; toucher un ruban ou le bord l'élimine.

export const W = 96, H = 60;
export const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // est, sud (vers la caméra), ouest, nord
export const SPEED = 15;      // cases par seconde
export const BOOST = 1.75;    // multiplicateur en accélération
const DRAIN = 0.6;            // énergie dépensée par seconde d'accélération
const REGEN = 0.05;           // énergie regagnée par seconde
const GRAZE = 0.035;          // énergie gagnée par case longée contre un ruban ou un bord
const HIT = 0.35;             // avancée dans la case bloquée avant le choc
const GRACE = 0.11;           // sursis du joueur humain pour tourner au dernier moment
const FADE = 0.45;            // délai avant que le ruban d'un éliminé libère la grille

const TRAIL = 60;             // longueur du ruban au départ, en cases
const GROW = 1.5;             // cases gagnées par seconde : la grille se resserre, la manche finit toujours

// Contenu d'une case : 0 libre, 1 à 9 ruban d'un pilote, puis :
export const BLAST = 100;     // + numéro du pilote : mur de lumière laissé par une bombe
export const SOLID = 253;     // décor indestructible
export const CRATE = 254;     // se brise au passage et donne un bonus
export const WALL = 255;
const FUSE = 1.5, LINGER = 1.3;
const REACH = 38;             // portée du tir
const MAX = { bombs: 5, power: 20, shots: 6 };
const KINDS = ['bombs', 'power', 'shots'];

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Game {
  /** riders : [{ x, z, dir, team, brain }] ; team 0 = joueur, 1 = adversaires ; brain = null pour un humain. */
  /**
   * map : { cells, height } pour une carte à murs ; elle active bombes, tirs et bonus.
   * map.tight : rues d'une case. Un virage demandé attend le prochain carrefour, un mur arrête sans tuer.
   */
  constructor(riders, rng = Math.random, map = null) {
    this.rng = rng;
    this.time = 0;
    this.grid = new Uint8Array(W * H); // 0 = libre, sinon numéro du pilote + 1
    this.map = map;
    this.tight = !!map?.tight;
    this.speed = map?.speed ?? SPEED; this.trail = map?.trail ?? TRAIL; this.grow = map?.grow ?? GROW;
    if (map) this.grid.set(map.cells);
    this.bombs = []; this.blasts = []; this.items = [];
    this.nextItem = 4;
    this.events = [];
    this.over = null; // 'win' | 'lose' | 'draw'
    this.riders = riders.map((r, id) => ({
      id, team: r.team, brain: r.brain ?? null, x: r.x, z: r.z, dir: r.dir, t: 0,
      alive: true, energy: 0.6, wantBoost: false, boosting: false, queue: [], grace: GRACE,
      points: [{ x: r.x, z: r.z, dir: r.dir }], cells: [], tail: 0, clearAt: 0, cleared: false,
      bombs: 1, power: map?.power ?? 5, stall: 0, shots: map ? 1 : 0, out: 0,
    }));
    for (const r of this.riders) this.claim(r);
  }

  blocked(x, z) {
    if (x < 0 || z < 0 || x >= W || z >= H) return true;
    const v = this.grid[z * W + x];
    return v !== 0 && v !== CRATE;
  }

  claim(r) {
    const i = r.z * W + r.x;
    this.grid[i] = r.id + 1;
    r.cells.push(i);
    // Le ruban s'efface par la queue : r.tail est la première case encore dangereuse.
    while (r.cells.length - r.tail > this.trail + this.time * this.grow) {
      const c = r.cells[r.tail++];
      if (c >= 0) this.grid[c] = 0;
    }
  }

  /** Demande un virage. Les demandes s'empilent pour permettre un demi-tour rapide. */
  steer(r, dir) {
    if (!r.alive) return;
    if (this.tight) { // la dernière demande compte ; redire la direction actuelle annule
      r.queue = dir % 2 === r.dir % 2 ? [] : [dir];
      return;
    }
    const last = r.queue.length ? r.queue[r.queue.length - 1] : r.dir;
    if (dir === last || dir === (last + 2) % 4 || r.queue.length >= 2) return;
    r.queue.push(dir);
  }

  turn(r, dir) {
    if (dir === r.dir || dir === (r.dir + 2) % 4) return;
    r.dir = dir;
    r.points.push({ x: r.x, z: r.z, dir });
    this.events.push({ type: 'turn', id: r.id, x: r.x, z: r.z });
  }

  // ---------- Bombes, tirs, bonus ----------

  /** Retire une case de ruban, sans toucher au reste. */
  cut(i) {
    const r = this.riders[this.grid[i] - 1];
    r.cells[r.cells.lastIndexOf(i)] = -1; // une case trouée n'appartient plus au ruban
    this.grid[i] = 0;
  }

  /** Démolit un mur ou une caisse entière ; une caisse libère souvent un bonus. */
  raze(i) {
    const kind = this.grid[i];
    if (kind !== WALL && kind !== CRATE) return;
    this.grid[i] = 0;
    this.events.push({ type: 'raze', i });
    if (kind === WALL) return;
    const x = i % W, z = (i / W) | 0;
    let first = true;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = x + dx, b = z + dz;
      if (a >= 0 && b >= 0 && a < W && b < H && this.grid[b * W + a] === CRATE) { this.raze(b * W + a); first = false; }
    }
    if (first) this.offer(x, z); // une seule fois par caisse
  }

  offer(x, z) {
    this.items.push({ x, z, kind: KINDS[Math.floor(this.rng() * KINDS.length)] });
  }

  drop(r) {
    if (!this.map || this.over || !r.alive || r.out >= r.bombs) return false;
    if (this.bombs.some((b) => b.x === r.x && b.z === r.z)) return false;
    r.out++;
    this.bombs.push({ x: r.x, z: r.z, id: r.id, power: r.power, at: this.time + FUSE });
    this.events.push({ type: 'bomb', id: r.id });
    return true;
  }

  explode(b) {
    this.riders[b.id].out--;
    const cells = [b.z * W + b.x], arms = [0, 0, 0, 0];
    DIRS.forEach(([dx, dz], d) => {
      for (let n = 1; n <= b.power; n++) {
        const x = b.x + dx * n, z = b.z + dz * n;
        if (x < 0 || z < 0 || x >= W || z >= H) break;
        const i = z * W + x, solid = this.grid[i] >= SOLID;
        if (solid) this.raze(i);
        cells.push(i); arms[d] = n;
        if (solid) break; // un mur arrête le souffle et y perd une case
      }
    });
    const hit = new Set(cells);
    for (const r of this.riders) if (r.alive && hit.has(r.z * W + r.x)) this.crash(r);
    for (const i of cells) {
      if (this.grid[i] > 0 && this.grid[i] < BLAST) this.cut(i);
      if (this.grid[i] < SOLID) this.grid[i] = BLAST + b.id;
    }
    for (const o of this.bombs) if (hit.has(o.z * W + o.x)) o.at = Math.min(o.at, this.time + 0.06); // réaction en chaîne
    this.blasts.push({ x: b.x, z: b.z, id: b.id, cells, arms, start: this.time, at: this.time + LINGER });
    this.events.push({ type: 'blast', id: b.id, x: b.x, z: b.z, power: b.power });
  }

  /** Une case bientôt soufflée par une bombe ? */
  threat(x, z) {
    return this.bombs.some((b) => {
      if (b.at - this.time > 0.75 || (b.x !== x && b.z !== z)) return false;
      const n = Math.abs(b.x - x) + Math.abs(b.z - z), dx = Math.sign(x - b.x), dz = Math.sign(z - b.z);
      if (n > b.power) return false;
      for (let k = 1; k < n; k++) if (this.grid[(b.z + dz * k) * W + b.x + dx * k] >= SOLID) return false; // à l'abri
      return true;
    });
  }

  /** Tire droit devant : désintègre le premier mur ou ruban rencontré, sur une largeur suffisante pour passer. */
  fire(r) {
    if (!r.alive || this.over || r.shots <= 0) return false;
    r.shots--;
    const [dx, dz] = DIRS[r.dir];
    let x = r.x + dx, z = r.z + dz, n = 1;
    const inside = () => x >= 0 && z >= 0 && x < W && z < H;
    while (n < REACH && inside() && !this.grid[z * W + x]) { x += dx; z += dz; n++; }
    this.events.push({ type: 'shot', id: r.id, x: r.x, z: r.z, tx: x, tz: z });
    if (!inside() || !this.grid[z * W + x]) return true;
    const heads = new Set(this.riders.filter((o) => o.alive).map((o) => o.z * W + o.x));
    const deepest = this.tight ? 3 : 5, half = this.tight ? 0 : 1;
    for (let deep = 0; deep < deepest; deep++) for (let side = -half; side <= half; side++) {
      const a = x + dx * deep + dz * side, b = z + dz * deep + dx * side;
      if (a < 0 || b < 0 || a >= W || b >= H) continue;
      const i = b * W + a, v = this.grid[i];
      if (v >= CRATE) this.raze(i);
      else if (v > 0 && v < BLAST && !heads.has(i)) { this.cut(i); this.events.push({ type: 'raze', i, id: v - 1 }); }
    }
    return true;
  }

  /** Mèches, murs de souffle, apparition et ramassage des bonus. */
  arsenal() {
    for (const b of this.bombs.filter((o) => this.time >= o.at)) {
      this.bombs.splice(this.bombs.indexOf(b), 1);
      this.explode(b);
    }
    this.blasts = this.blasts.filter((b) => {
      if (this.time < b.at) return true;
      for (const i of b.cells) {
        // Un souffle plus récent du même pilote peut encore occuper la case.
        const newer = this.blasts.some((o) => o !== b && o.id === b.id && o.at > this.time && o.cells.includes(i));
        if (this.grid[i] === BLAST + b.id && !newer) this.grid[i] = 0;
      }
      return false;
    });
    if (this.time >= this.nextItem) {
      this.nextItem = this.time + 4;
      const free = this.map.free, at = Math.floor(this.rng() * (free ? free.length : W * H)), i = free ? free[at] : at;
      const x = i % W, z = (i / W) | 0;
      if (this.items.length < 7 && !this.grid[z * W + x]) this.offer(x, z);
    }
  }

  collect(r) {
    this.items = this.items.filter((it) => {
      if (Math.abs(it.x - r.x) + Math.abs(it.z - r.z) > (this.tight ? 0 : 2)) return true;
      r[it.kind] = Math.min(MAX[it.kind], r[it.kind] + (it.kind === 'power' ? (this.tight ? 1 : 3) : it.kind === 'shots' ? 2 : 1));
      this.events.push({ type: 'take', id: r.id, kind: it.kind, x: it.x, z: it.z });
      return false;
    });
  }

  decide(r) {
    if (r.brain) r.brain(this, r);
    if (r.queue.length && (!this.tight || this.open(r, r.queue[0]))) this.turn(r, r.queue.shift());
  }

  open(r, dir) { return !this.blocked(r.x + DIRS[dir][0], r.z + DIRS[dir][1]); }

  step(dt) {
    if (this.over) return;
    if (this.time === 0) for (const r of this.riders) this.decide(r);
    this.time += dt;
    if (this.map) this.arsenal();
    this.flip = !this.flip; // ordre alterné : personne n'est toujours servi en premier
    for (const r of this.flip ? this.riders : this.riders.toReversed()) {
      if (r.alive) this.move(r, dt);
      else if (!r.cleared && this.time >= r.clearAt) {
        r.cleared = true;
        for (const i of r.cells) if (i >= 0 && this.grid[i] === r.id + 1) this.grid[i] = 0;
        this.events.push({ type: 'clear', id: r.id });
      }
    }
    const hero = this.riders.some((r) => r.alive && r.team === 0);
    const foes = this.riders.some((r) => r.alive && r.team === 1);
    if (!hero || !foes) this.over = hero ? 'win' : foes ? 'lose' : 'draw';
  }

  move(r, dt) {
    const boosting = r.wantBoost && r.energy > 0;
    if (boosting && !r.boosting) this.events.push({ type: 'boost', id: r.id });
    r.boosting = boosting;
    r.energy = Math.min(1, Math.max(0, r.energy + (boosting ? -DRAIN : REGEN) * dt));
    if (r.energy === 0) r.wantBoost = false;

    const step = this.speed * (boosting ? BOOST : 1) * dt;
    let [dx, dz] = DIRS[r.dir];
    if (this.tight && this.blocked(r.x + dx, r.z + dz)) return this.junction(r, dt);
    if (this.blocked(r.x + dx, r.z + dz)) {
      if (r.queue.length) { // virage de dernière chance, depuis le centre de la case
        this.turn(r, r.queue.shift());
        r.t = 0;
        return;
      }
      if (r.t < HIT) { r.t = Math.min(HIT, r.t + step); return; }
      r.grace -= dt;
      if (r.brain || r.grace <= 0) this.crash(r);
      return;
    }
    r.t += step;
    if (r.t < 1) return;
    r.t -= 1;
    r.x += dx; r.z += dz;
    r.grace = GRACE; r.stall = 0;
    if (this.grid[r.z * W + r.x] === CRATE) this.raze(r.z * W + r.x);
    this.claim(r);
    if (this.map) this.collect(r);
    if (this.blocked(r.x + dz, r.z + dx) || this.blocked(r.x - dz, r.z - dx)) {
      r.energy = Math.min(1, r.energy + GRAZE);
      this.events.push({ type: 'graze', id: r.id });
    }
    this.decide(r);
  }

  /** Rue barrée : suivre le coude, attendre au carrefour, ou s'écraser contre un ruban. */
  junction(r, dt) {
    const from = r.dir, [dx, dz] = DIRS[from], x = r.x + dx, z = r.z + dz;
    const wall = this.grid[z * W + x] >= SOLID;
    if (r.brain) r.brain(this, r);
    else if (r.queue.length && this.open(r, r.queue[0])) this.turn(r, r.queue.shift());
    if (r.dir !== from) { r.t = 0; return; }
    if (!this.blocked(x, z)) return; // un tir vient d'ouvrir la voie
    const exits = [(from + 1) % 4, (from + 3) % 4].filter((d) => this.open(r, d));
    r.t = Math.max(0, r.t - this.speed * dt); // recule au centre de la case
    if (wall && exits.length === 1) { this.turn(r, exits[0]); r.t = 0; return; }
    r.stall += dt;
    if (r.brain || r.stall > (wall && exits.length ? 2 : 0.3)) this.crash(r);
  }

  crash(r) {
    r.alive = false;
    r.boosting = false;
    r.clearAt = this.time + FADE;
    const [dx, dz] = DIRS[r.dir];
    this.events.push({ type: 'crash', id: r.id, x: r.x + dx * r.t, z: r.z + dz * r.t });
  }
}
