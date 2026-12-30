// Tous les textes, [français, anglais].
const T = {
  start: ['Démarrer', 'Start'],
  ai: ['Adversaires', 'Rivals'],
  levels: [['Novice', 'Pilote', 'As'], ['Rookie', 'Pilot', 'Ace']],
  rivals: ['Nombre', 'Count'],
  music: ['Musique', 'Music'],
  sound: ['Sons', 'Sound'],
  onoff: [['Non', 'Oui'], ['Off', 'On']],
  go: ['Roulez', 'Ride'],
  won: ['Manche gagnée', 'Round won'],
  lost: ['Manche perdue', 'Round lost'],
  draw: ['Égalité', 'Draw'],
  victory: ['Victoire', 'Victory'],
  defeat: ['Défaite', 'Defeat'],
  pause: ['Pause', 'Paused'],
  resume: ['Reprendre', 'Resume'],
  again: ['Rejouer', 'Play again'],
  quit: ['Menu', 'Menu'],
  touch: ['Touchez à gauche ou à droite pour tourner', 'Tap left or right to turn'],
  keys: ['← → pour tourner, ↑ ou Espace pour accélérer', '← → to turn, ↑ or Space to boost'],
};
const lang = navigator.language?.startsWith('fr') ? 0 : 1;
document.documentElement.lang = ['fr', 'en'][lang];
export const t = (key) => T[key][lang];
