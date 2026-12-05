import { FOODS, GENERIC_UNITS } from './foods.js';

const NUMBER_WORDS = {
  a: 1, an: 1, one: 1, single: 1, two: 2, couple: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, half: 0.5, quarter: 0.25, few: 3, some: 1, dozen: 12,
};
const SIZE_WORDS = { small: 0.7, medium: 1, large: 1.4, big: 1.4, bada: 1.4, chota: 0.7, full: 1 };
const UNIT_ALIASES = {
  cups: 'cup', glasses: 'glass', bowls: 'bowl', katoris: 'katori', plates: 'plate',
  pieces: 'piece', pcs: 'piece', pc: 'piece', slices: 'slice', scoops: 'scoop', handfuls: 'handful',
  packs: 'pack', packet: 'pack', packets: 'pack', cans: 'can', bottles: 'bottle', bars: 'bar', cubes: 'cube',
  tablespoons: 'tbsp', tablespoon: 'tbsp', teaspoons: 'tsp', teaspoon: 'tsp', spoons: 'spoon',
  servings: 'serving', gram: 'g', grams: 'g', gm: 'g', gms: 'g', kgs: 'kg', mls: 'ml',
  litre: 'l', liter: 'l', litres: 'l', liters: 'l',
};

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9.\/\s]/g, ' ').replace(/\s+/g, ' ').trim();
const singular = (w) => (w.length > 3 && w.endsWith('es') && !w.endsWith('ses') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);

// Pre-build search keys for every food.
const INDEX = FOODS.map((f) => ({
  food: f,
  keys: [norm(f.name), ...f.aliases.map(norm)].filter(Boolean),
}));

export function searchFoods(query, limit = 12) {
  const q = norm(query);
  if (!q) return FOODS.slice(0, limit);
  const qs = q.split(' ').map(singular);
  const scored = INDEX.map(({ food, keys }) => {
    let best = 0;
    for (const key of keys) {
      if (key === q) best = Math.max(best, 100);
      else if (key.startsWith(q)) best = Math.max(best, 85);
      else if (` ${q} `.includes(` ${key} `)) best = Math.max(best, 70 + key.length);
      else if (key.includes(q)) best = Math.max(best, 60);
      else {
        const kw = key.split(' ').map(singular);
        const hits = qs.filter((w) => w.length > 2 && kw.some((k) => k === w || (w.length > 3 && k.startsWith(w)))).length;
        if (hits) best = Math.max(best, 20 + (hits / Math.max(qs.length, kw.length)) * 40);
      }
    }
    return { food, score: best };
  }).filter((x) => x.score > 0);
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => x.food);
}

export function gramsFor(food, qty, unit) {
  if (unit === 'g' || unit === 'ml') return qty;
  if (unit === 'kg' || unit === 'l') return qty * 1000;
  const per = food.units[unit] ?? GENERIC_UNITS[unit] ?? food.units[food.unit] ?? 100;
  return qty * per;
}

// "2 roti, 1 katori dal and a glass of milk" → [{food, qty, unit, grams, text}]
export function parseMealText(text) {
  const parts = text
    .split(/,|;|\n|\+|&|\band\b|\bwith\b|\baur\b|\bplus\b/i)
    .map((s) => s.trim())
    .filter(Boolean);
  const results = [];
  for (const part of parts) {
    let tokens = norm(part).split(' ').filter(Boolean);
    let qty = null;
    let unit = null;
    let size = 1;
    const rest = [];
    for (let i = 0; i < tokens.length; i++) {
      let t = tokens[i];
      // "200g" / "250ml" glued forms
      const glued = t.match(/^(\d+(?:\.\d+)?)(g|gm|gms|kg|ml|l)$/);
      if (glued) { qty = parseFloat(glued[1]); unit = UNIT_ALIASES[glued[2]] || glued[2]; continue; }
      if (/^\d+\/\d+$/.test(t)) { const [a, b] = t.split('/').map(Number); qty = (qty ?? 0) + a / b; continue; }
      if (/^\d+(\.\d+)?$/.test(t)) { qty = (qty ?? 0) + parseFloat(t); continue; }
      if (t in NUMBER_WORDS && qty == null) { qty = NUMBER_WORDS[t]; continue; }
      if (t in SIZE_WORDS) { size = SIZE_WORDS[t]; continue; }
      const u = UNIT_ALIASES[t] || t;
      if (!unit && u in GENERIC_UNITS && !['l'].includes(t)) { unit = u; continue; }
      if (['of', 'ka', 'ki', 'ke', 'had', 'ate', 'drank', 'i', 'some', 'the'].includes(t)) continue;
      rest.push(t);
    }
    const query = rest.join(' ');
    if (!query) continue;
    const [food] = searchFoods(query, 1);
    if (!food) { results.push({ food: null, text: part, query }); continue; }
    const finalUnit = unit && (unit in food.units || unit in GENERIC_UNITS) ? unit : food.unit;
    const finalQty = (qty ?? (food.unit === 'g' ? 100 : 1)) * size;
    results.push({ food, qty: finalQty, unit: finalUnit, grams: gramsFor(food, finalQty, finalUnit), text: part });
  }
  return results;
}
