// Tous les textes, [français, anglais].
const T = {
  start: ['Démarrer', 'Start'],
  map: ['Carte', 'Map'],
  maps: [['Grille', 'Ville'], ['Grid', 'City']],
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
  touch: ['Glissez pour tourner', 'Swipe to turn'],
  touchCity: ['Glissez pour tourner, à gauche : bombe et tir', 'Swipe to turn, left side: bomb and shot'],
  keysCity: ['Flèches, Espace : accélérer, X : bombe, C : tir', 'Arrows, Space: boost, X: bomb, C: shoot'],
  keys: ['Flèches pour tourner, Espace pour accélérer', 'Arrows to turn, Space to boost'],
};
const lang = navigator.language?.startsWith('fr') ? 0 : 1;
document.documentElement.lang = ['fr', 'en'][lang];
export const t = (key) => T[key][lang];
