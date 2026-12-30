// Réglages gardés dans le navigateur (clé « voltige »).
const KEY = 'voltige';
const base = { level: 1, rivals: 3, music: 1, sound: 1, played: 0 };
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* stockage indisponible */ }
export const store = { ...base, ...saved };
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* idem */ }
}
