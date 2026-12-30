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
  constructor(riders, rng = Math.random) {
    this.rng = rng;
    this.time = 0;
    this.grid = new Uint8Array(W * H); // 0 = libre, sinon numéro du pilote + 1
    this.events = [];
    this.over = null; // 'win' | 'lose' | 'draw'
    this.riders = riders.map((r, id) => ({
      id, team: r.team, brain: r.brain ?? null, x: r.x, z: r.z, dir: r.dir, t: 0,
      alive: true, energy: 0.6, wantBoost: false, boosting: false, queue: [], grace: GRACE,
      points: [{ x: r.x, z: r.z, dir: r.dir }], cells: [], tail: 0, clearAt: 0, cleared: false,
    }));
    for (const r of this.riders) this.claim(r);
  }

  blocked(x, z) {
    return x < 0 || z < 0 || x >= W || z >= H || this.grid[z * W + x] !== 0;
  }

  claim(r) {
    const i = r.z * W + r.x;
    this.grid[i] = r.id + 1;
    r.cells.push(i);
    // Le ruban s'efface par la queue : r.tail est la première case encore dangereuse.
    while (r.cells.length - r.tail > TRAIL + this.time * GROW) this.grid[r.cells[r.tail++]] = 0;
  }

  /** Demande un virage. Les demandes s'empilent pour permettre un demi-tour rapide. */
  steer(r, dir) {
    if (!r.alive) return;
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

  decide(r) {
    if (r.brain) r.brain(this, r);
    if (r.queue.length) this.turn(r, r.queue.shift());
  }

  step(dt) {
    if (this.over) return;
    if (this.time === 0) for (const r of this.riders) this.decide(r);
    this.time += dt;
    this.flip = !this.flip; // ordre alterné : personne n'est toujours servi en premier
    for (const r of this.flip ? this.riders : this.riders.toReversed()) {
      if (r.alive) this.move(r, dt);
      else if (!r.cleared && this.time >= r.clearAt) {
        r.cleared = true;
        for (const i of r.cells) if (this.grid[i] === r.id + 1) this.grid[i] = 0;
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

    const step = SPEED * (boosting ? BOOST : 1) * dt;
    let [dx, dz] = DIRS[r.dir];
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
    r.grace = GRACE;
    this.claim(r);
    if (this.blocked(r.x + dz, r.z + dx) || this.blocked(r.x - dz, r.z - dx)) {
      r.energy = Math.min(1, r.energy + GRAZE);
      this.events.push({ type: 'graze', id: r.id });
    }
    this.decide(r);
  }

  crash(r) {
    r.alive = false;
    r.boosting = false;
    r.clearAt = this.time + FADE;
    const [dx, dz] = DIRS[r.dir];
    this.events.push({ type: 'crash', id: r.id, x: r.x + dx * r.t, z: r.z + dz * r.t });
  }
}
