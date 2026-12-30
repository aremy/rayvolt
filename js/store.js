// Réglages gardés dans le navigateur (clé « rayvolt »).
const KEY = 'rayvolt';
const base = { level: 0, rivals: 3, map: 1, music: 1, sound: 1, played: 0 };
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* stockage indisponible */ }
export const store = { ...base, ...saved };
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* idem */ }
}
