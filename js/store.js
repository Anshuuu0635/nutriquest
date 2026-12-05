// All data lives in this browser's localStorage. Multiple profiles let
// roommates / family members share one device.
const KEY = 'nutriquest:v1';

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function newProfile(name = 'Me') {
  return {
    id: uid(), name, sex: 'male', age: 21, heightCm: 170, weightKg: 65,
    gymDays: 3, goal: 'maintain', dietType: 'veg',
    avoid: ['soft drink', 'jalebi'],
    logs: {}, // { 'YYYY-MM-DD': [entry] }
    setupDone: false,
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* corrupted storage: start fresh */ }
  const p = newProfile();
  return { profiles: { [p.id]: p }, activeId: p.id, settings: { theme: 'system', apiKey: '' } };
}

export const state = load();

export function save() {
  localStorage.setItem(KEY, JSON.stringify(state));
}

export const profile = () => state.profiles[state.activeId];

export function addProfile(name) {
  const p = newProfile(name);
  state.profiles[p.id] = p;
  state.activeId = p.id;
  save();
  return p;
}

export function deleteProfile(id) {
  delete state.profiles[id];
  const ids = Object.keys(state.profiles);
  if (!ids.length) { const p = newProfile(); state.profiles[p.id] = p; ids.push(p.id); }
  state.activeId = ids[0];
  save();
}

export function entriesFor(date) {
  return profile().logs[date] || [];
}

export function addEntries(date, entries) {
  const p = profile();
  p.logs[date] = [...(p.logs[date] || []), ...entries.map((e) => ({ ...e, id: uid() }))];
  save();
}

export function removeEntry(date, id) {
  const p = profile();
  p.logs[date] = (p.logs[date] || []).filter((e) => e.id !== id);
  save();
}

export function dateKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseKey(k) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
}
