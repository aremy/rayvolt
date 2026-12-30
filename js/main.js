// Écrans, commandes et boucle de jeu.
import { View } from './view.js';
import { arena, MAPS } from './modes.js';
import { store, save } from './store.js';
import { t } from './strings.js';
import * as sound from './sound.js';

const $ = (id) => document.getElementById(id);
const body = document.body, query = new URLSearchParams(location.search);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mode = arena;
const view = new View($('view'), { adaptive: !query.has('essai') });

let screen = 'boot', game, score = [0, 0], phase = 'demo', clock = 0, count = 0, pace = 1, bank = 0, shown = '';

// ---------- Listes de menu : flèches, manette, doigt ou souris ----------
let list = null;
function menu(box, rows) {
  box.replaceChildren(...rows.map((row, i) => {
    const el = document.createElement('div');
    el.className = 'row' + (row.main ? ' main' : '');
    el.setAttribute('role', 'menuitem');
    const name = document.createElement('span');
    name.textContent = row.name;
    el.append(name);
    if (row.values) el.append(document.createElement('b'));
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') pick(i); });
    el.addEventListener('click', (e) => {
      pick(i);
      const value = e.target.closest('i');
      if (value) set(row, [...value.parentNode.children].indexOf(value)); else enter();
    });
    row.el = el;
    return el;
  }));
  list = { rows, at: 0 };
  rows.forEach(paint);
  pick(0, true);
}
function paint(row) {
  if (!row.values) return;
  row.el.lastChild.replaceChildren(...row.values.map((v, i) => {
    const el = document.createElement('i');
    el.textContent = v;
    el.className = i === row.get() ? 'is' + (row.red ? ' red' : '') : '';
    return el;
  }));
}
function pick(i, silent) {
  const n = list.rows.length, at = (i + n) % n;
  if (at !== list.at && !silent) sound.play('move');
  list.at = at;
  list.rows.forEach((r, k) => r.el.classList.toggle('on', k === at));
}
function set(row, i) {
  const n = row.values.length;
  row.set((i + n) % n); save(); paint(row); sound.levels(); sound.play('move');
}
function enter() {
  const row = list.rows[list.at];
  if (row.values) set(row, row.get() + 1); else { sound.play('pick'); row.act(); }
}

// ---------- Écrans ----------
const show = (name) => { screen = name; body.dataset.screen = name; };
const say = (text, kind = '', stay = false) => {
  const el = $('call');
  el.className = ''; void el.offsetWidth;
  el.textContent = text;
  el.className = `${stay ? 'stay' : 'go'} ${kind} ${text.length > 5 ? 'long' : ''}`;
};
const hush = () => { $('call').className = ''; $('call').textContent = ''; };

function home() {
  hush(); show('home'); view.want = 0; view.reveal = 0; sound.drive(false);
  demo();
  const toggle = (name, key) => ({ name: t(name), values: t('onoff'), get: () => store[key], set: (v) => { store[key] = v; } });
  menu($('menu'), [
    { name: t('start'), main: true, act: start },
    { name: t('map'), values: t('maps'), get: () => store.map, set: (v) => { store.map = v; view.reveal = 0; demo(); } },
    { name: t('ai'), red: true, values: t('levels'), get: () => store.level, set: (v) => { store.level = v; } },
    { name: t('rivals'), red: true, values: ['1', '2', '3'], get: () => store.rivals - 1, set: (v) => { store.rivals = v + 1; } },
    toggle('music', 'music'), toggle('sound', 'sound'),
  ]);
}
function demo() {
  phase = 'demo'; clock = 0;
  game = mode.createRound({ level: 1, rivals: 3, auto: 1, map: MAPS[store.map] });
  view.load(game);
}

function immerse() {
  if (!matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches && body.classList.contains('touch')) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
  navigator.wakeLock?.request('screen').catch(() => {});
}
function start() {
  immerse();
  score = [0, 0];
  sound.play('dive'); sound.drive(true);
  view.want = 1;
  round(1.5);
}
function round(wait = 0.9) {
  hush(); show('play'); pips();
  game = mode.createRound({ level: store.level, rivals: store.rivals, map: MAPS[store.map] });
  body.classList.toggle('armed', !!game.map); shown = '';
  view.load(game); view.reveal = 0;
  phase = 'count'; clock = wait; count = 3; pace = 1; bank = 0;
  if (store.played < 3) { $('hint').textContent = t(body.classList.contains('touch') ? (game.map ? 'touchCity' : 'touch') : game.map ? 'keysCity' : 'keys'); $('hint').classList.add('on'); }
}
function pips() {
  score.forEach((n, side) => {
    const box = $(side ? 'theirs' : 'mine');
    box.replaceChildren(...Array.from({ length: mode.roundsToWin }, (_, i) => { const e = document.createElement('i'); e.classList.toggle('won', i < n); return e; }));
  });
}
function finish() {
  phase = 'after'; clock = 1.9; boost(false);
  if (game.over === 'win') score[0]++;
  if (game.over === 'lose') score[1]++;
  pips();
  const ended = Math.max(...score) >= mode.roundsToWin;
  const [text, kind] = { win: [ended ? 'victory' : 'won', 'good'], lose: [ended ? 'defeat' : 'lost', 'bad'], draw: ['draw', ''] }[game.over];
  setTimeout(() => { if (phase === 'after' && screen === 'play') { say(t(text), kind, true); if (game.over !== 'draw') sound.play(game.over); } }, 550);
}
function end() {
  phase = 'end'; show('end'); sound.drive(false);
  store.played++; save();
  menu($('panel').firstElementChild, [{ name: t('again'), main: true, act: start }, { name: t('quit'), act: home }]);
}
function pause() {
  if (screen !== 'play') return;
  show('pause'); say(t('pause'), '', true); boost(false); sound.engine(false); sound.drive(false);
  menu($('panel').firstElementChild, [{ name: t('resume'), main: true, act: resume }, { name: t('quit'), act: home }]);
}
function resume() { hush(); show('play'); sound.drive(true); immerse(); }

// ---------- Commandes ----------
const hero = () => game.riders[0];
const flying = () => screen === 'play' && (phase === 'play' || phase === 'count');
function boost(on) {
  $('touchBoost').classList.toggle('on', on);
  if (game) hero().wantBoost = on && flying();
}
/** Une direction de l'écran (0 droite, 1 bas, 2 gauche, 3 haut), convertie selon l'orientation de la grille. */
const steer = (dir) => { if (flying()) game.steer(hero(), view.turned ? (dir + 1) % 4 : dir); };
const bomb = () => { if (screen === 'play' && phase === 'play') game.drop(hero()); };
const fire = () => { if (screen === 'play' && phase === 'play' && game.map) game.fire(hero()); };
const KEYS = { ArrowRight: 0, KeyD: 0, ArrowDown: 1, KeyS: 1, ArrowLeft: 2, KeyA: 2, ArrowUp: 3, KeyW: 3 };

/** Une direction : tourne en jeu, se déplace dans les menus. */
function direction(dir) {
  if (screen === 'play') return steer(dir);
  if (!list || screen === 'boot') return;
  const row = list.rows[list.at];
  if (dir === 1) pick(list.at + 1);
  if (dir === 3) pick(list.at - 1);
  if (row.values && dir === 0) set(row, row.get() + 1);
  if (row.values && dir === 2) set(row, row.get() - 1);
}
const back = () => { if (screen === 'play') pause(); else if (screen === 'pause') resume(); else if (screen === 'end') home(); };

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  sound.wake();
  body.classList.remove('touch');
  const gas = e.code === 'Space' || e.key === 'Shift';
  const confirm = e.code === 'Enter' || e.code === 'Space';
  if (screen === 'play' && gas) { if (!e.repeat) boost(true); }
  else if (screen === 'play' && (e.code === 'KeyX' || e.code === 'KeyK')) { if (!e.repeat) bomb(); }
  else if (screen === 'play' && (e.code === 'KeyC' || e.code === 'KeyL')) { if (!e.repeat) fire(); }
  else if (e.code in KEYS) { if (!e.repeat || screen !== 'play') direction(KEYS[e.code]); }
  else if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) back(); }
  else if (confirm && screen !== 'play') { if (!e.repeat) enter(); }
  else return;
  e.preventDefault();
});
addEventListener('keyup', (e) => { if (e.code === 'Space' || e.key === 'Shift') boost(false); });

// Doigt : chaque glissé tourne, sans lever le pouce entre deux virages.
const SWIPE = 18, fingers = new Map();
addEventListener('pointerdown', (e) => {
  sound.wake();
  body.classList.toggle('touch', e.pointerType !== 'mouse');
  if (e.target.closest('#touchPause')) return pause();
  if (e.target.closest('#touchBomb')) return bomb();
  if (e.target.closest('#touchFire')) return fire();
  if (e.target.closest('#touchBoost')) { fingers.set(e.pointerId, null); return boost(true); }
  if (e.pointerType !== 'mouse') fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
});
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') { body.classList.add('mouse'); return; }
  const from = fingers.get(e.pointerId);
  if (!from) return;
  const dx = e.clientX - from.x, dy = e.clientY - from.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
  steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : dy > 0 ? 1 : 3);
  from.x = e.clientX; from.y = e.clientY;
});
const lift = (e) => { if (fingers.get(e.pointerId) === null) boost(false); fingers.delete(e.pointerId); };
addEventListener('pointerup', lift);
addEventListener('pointercancel', lift);
for (const type of ['contextmenu', 'gesturestart', 'dblclick', 'dragstart']) addEventListener(type, (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); sound.sleep(); } else sound.wake(); });

// Manette : croix ou stick, A pour valider et accélérer, Start pour la pause.
let pad = {};
function gamepad() {
  const p = navigator.getGamepads?.().find((g) => g?.connected);
  if (!p) return;
  const b = (i) => !!p.buttons[i]?.pressed, [ax = 0, ay = 0] = p.axes, side = Math.abs(ax) > Math.abs(ay);
  const now = {
    0: b(15) || (side && ax > 0.55), 1: b(13) || (!side && ay > 0.55), 2: b(14) || (side && ax < -0.55), 3: b(12) || (!side && ay < -0.55),
    a: b(0) || b(7) || b(5), start: b(9), b: b(1), x: b(2),
  };
  const hit = (k) => now[k] && !pad[k];
  for (let d = 0; d < 4; d++) if (hit(d)) direction(d);
  if (screen === 'play') { if (now.a !== !!pad.a) boost(now.a); } else if (hit('a') && list) { sound.wake(); enter(); }
  if (screen === 'play' && hit('x')) bomb();
  if (screen === 'play' && hit('b')) fire();
  if (hit('start') || (hit('b') && screen !== 'play')) back();
  pad = now;
}

// ---------- Boucle ----------
const TICK = 1 / 120;
function advance(dt) {
  bank = Math.min(bank + dt, 0.1);
  while (bank >= TICK) {
    bank -= TICK;
    game.step(TICK);
    for (const e of game.events.splice(0)) {
      view.on(e);
      if (phase === 'demo') continue;
      const mine = e.id === 0;
      if (e.type === 'crash') { sound.play(mine ? 'crash' : 'far'); if (mine) navigator.vibrate?.(90); }
      else if (e.type === 'blast' || e.type === 'shot') sound.play(e.type);
      else if (mine && e.type in { turn: 1, boost: 1, graze: 1, bomb: 1, take: 1 }) sound.play(e.type);
    }
  }
}
function tick(real) {
  clock -= real;
  if (phase === 'demo') {
    if (view.reveal > 64) advance(real);
    if (!game.over) clock = 2;
    else if (clock <= 0) { demo(); view.reveal = 0; }
  } else if (phase === 'count') {
    if (clock <= 0) {
      if (count) { say(String(count--)); sound.play('count'); clock = 0.5; }
      else { say(t('go'), 'good'); sound.play('go'); phase = 'play'; $('hint').classList.remove('on'); }
    }
  } else if (phase === 'play') {
    advance(real);
    if (game.over) { finish(); pace = calm ? 1 : 0.22; }
  } else if (phase === 'after') {
    pace = Math.min(1, pace + real * 0.7);
    if (clock <= 0) { if (Math.max(...score) >= mode.roundsToWin) end(); else round(); }
  }
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  gamepad();
  if (screen === 'pause') return;
  tick(real);
  const h = hero();
  sound.engine(phase === 'play' && h.alive, h.boosting);
  const bar = $('boostbar');
  bar.firstElementChild.style.transform = `scaleX(${h.energy})`;
  bar.classList.toggle('burn', h.boosting);
  if (game.map) { // équipement : bombes prêtes, portée, tirs
    const kit = [h.bombs - h.out + '/' + h.bombs, h.power, h.shots].join(' ');
    if (kit !== shown) { shown = kit; kit.split(' ').forEach((v, i) => { $('kit').children[i].lastChild.textContent = v; }); body.classList.toggle('empty', !h.shots); }
  }
  view.render(phase === 'after' || phase === 'end' ? real * pace : real, real);
}

if (matchMedia('(pointer: coarse)').matches) body.classList.add('touch');
document.fonts.load('800 20px Tektur').finally(() => { home(); requestAnimationFrame((n) => { last = n; frame(n); }); });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
// Pour les essais : ouvrir /?essai
if (query.has('essai')) window.essai = { view, get game() { return game; }, get phase() { return phase; }, get screen() { return screen; }, tick, start, home };
