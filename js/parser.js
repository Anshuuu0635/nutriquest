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

// Common spelling variants (mess menus, Hinglish, typos) → one canonical form.
// Applied to both food names and what the user types, so either spelling matches.
const PHRASES = [
  [/\bwater melon\b/g, 'watermelon'], [/\bmusk melon\b/g, 'muskmelon'], [/\bmilk shake\b/g, 'milkshake'],
  [/\bcorn flakes\b/g, 'cornflakes'], [/\bsweet corn\b/g, 'sweetcorn'], [/\bbottle guard\b/g, 'bottle gourd'],
  [/\bcr of\b/g, 'cream of'], [/\bhot and sour\b/g, 'hot sour'], [/\bbutter milk\b/g, 'buttermilk'],
];
const SPELLING = {
  panneer: 'paneer', panner: 'paneer', panir: 'paneer', idly: 'idli', idlis: 'idli',
  chapathi: 'chapati', chappathi: 'chapati', chappati: 'chapati', chapatti: 'chapati', chapathis: 'chapati',
  dhal: 'dal', daal: 'dal', channa: 'chana', chhole: 'chole', musroom: 'mushroom', mushrooms: 'mushroom',
  brocoli: 'broccoli', bannana: 'banana', vannila: 'vanilla', scrambeled: 'scrambled', scrambed: 'scrambled',
  kitchadi: 'khichdi', kichadi: 'khichdi', kitchdi: 'khichdi', kichdi: 'khichdi', khichri: 'khichdi',
  burji: 'bhurji', raitha: 'raita', jelabi: 'jalebi', rajmaa: 'rajma', kozhambu: 'kuzhambu', kulambu: 'kuzhambu',
  sabzhi: 'sabzi', sabji: 'sabzi', subzi: 'sabzi', muttar: 'matar', mutter: 'matar', cococnut: 'coconut',
  thadka: 'tadka', chuney: 'chutney', imly: 'imli', pakoda: 'pakora', pakode: 'pakora', bindhi: 'bhindi',
  chettinadu: 'chettinad', chetinadu: 'chettinad', hydrabadi: 'hyderabadi', corriander: 'coriander',
  omlette: 'omelette', omelet: 'omelette', omelete: 'omelette', biriyani: 'biryani', briyani: 'biryani',
  pulav: 'pulao', paav: 'pav', bada: 'vada', vadai: 'vada', vadas: 'vada', dosai: 'dosa', dosas: 'dosa',
  rotis: 'roti', puffs: 'puff', cutlets: 'cutlet', samosas: 'samosa', pakoras: 'pakora', kachoris: 'kachori', chat: 'chaat', ajwin: 'ajwain', mehthi: 'methi', urulai: 'potato',
};
const norm = (s) => {
  let t = s.toLowerCase().replace(/[^a-z0-9.\/\s]/g, ' ').replace(/\.(?!\d)|(?<!\d)\./g, ' ').replace(/\s+/g, ' ').trim();
  for (const [re, to] of PHRASES) t = t.replace(re, to);
  return t.split(' ').map((w) => SPELLING[w] || w).join(' ');
};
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
    .replace(/hot\s*(?:and|&)\s*sour/gi, 'hot sour')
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
      if (/^\d+(\.\d+)?$/.test(t)) {
        if (rest.length) { rest.push(t); continue; } // "gobi 65", "chicken 65"
        qty = (qty ?? 0) + parseFloat(t); continue;
      }
      if (t in NUMBER_WORDS && qty == null) { qty = NUMBER_WORDS[t]; continue; }
      if (t in SIZE_WORDS) { size = SIZE_WORDS[t]; continue; }
      const u = UNIT_ALIASES[t] || t;
      if (!unit && u in GENERIC_UNITS && !['l'].includes(t)) { unit = u; continue; }
      if (!rest.length && ['of', 'ka', 'ki', 'ke', 'had', 'ate', 'drank', 'i', 'some', 'the'].includes(t)) continue;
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
