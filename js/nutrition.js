import { NUTRIENT_KEYS, AMINO_KEYS, AMINO_PROFILES, AMINO_NAMES, RICH_SOURCES } from './foods.js';

// Display metadata for every tracked nutrient.
export const NUTRIENT_INFO = {
  kcal: { label: 'Calories', unit: 'kcal', group: 'macro' },
  protein: { label: 'Protein', unit: 'g', group: 'macro' },
  carbs: { label: 'Carbs', unit: 'g', group: 'macro' },
  fat: { label: 'Fat', unit: 'g', group: 'macro' },
  fiber: { label: 'Fiber', unit: 'g', group: 'macro' },
  sugar: { label: 'Sugar', unit: 'g', group: 'limit' },
  satFat: { label: 'Saturated fat', unit: 'g', group: 'limit' },
  chol: { label: 'Cholesterol', unit: 'mg', group: 'limit' },
  sodium: { label: 'Sodium', unit: 'mg', group: 'limit' },
  potassium: { label: 'Potassium', unit: 'mg', group: 'mineral' },
  calcium: { label: 'Calcium', unit: 'mg', group: 'mineral' },
  iron: { label: 'Iron', unit: 'mg', group: 'mineral' },
  magnesium: { label: 'Magnesium', unit: 'mg', group: 'mineral' },
  zinc: { label: 'Zinc', unit: 'mg', group: 'mineral' },
  phosphorus: { label: 'Phosphorus', unit: 'mg', group: 'mineral' },
  vitA: { label: 'Vitamin A', unit: 'mcg', group: 'vitamin' },
  vitC: { label: 'Vitamin C', unit: 'mg', group: 'vitamin' },
  vitD: { label: 'Vitamin D', unit: 'mcg', group: 'vitamin' },
  vitE: { label: 'Vitamin E', unit: 'mg', group: 'vitamin' },
  vitK: { label: 'Vitamin K', unit: 'mcg', group: 'vitamin' },
  b1: { label: 'B1 Thiamin', unit: 'mg', group: 'vitamin' },
  b2: { label: 'B2 Riboflavin', unit: 'mg', group: 'vitamin' },
  b3: { label: 'B3 Niacin', unit: 'mg', group: 'vitamin' },
  b6: { label: 'B6', unit: 'mg', group: 'vitamin' },
  folate: { label: 'B9 Folate', unit: 'mcg', group: 'vitamin' },
  b12: { label: 'B12', unit: 'mcg', group: 'vitamin' },
};

export const LIMIT_KEYS = ['sugar', 'satFat', 'chol', 'sodium'];
export const MICRO_KEYS = NUTRIENT_KEYS.filter((k) => ['mineral', 'vitamin'].includes(NUTRIENT_INFO[k].group));

// WHO/FAO/UNU 2007 essential amino acid requirements, mg per kg body weight per day.
const AMINO_REQ_PER_KG = { his: 10, ile: 20, leu: 39, lys: 30, saa: 15, aaa: 25, thr: 15, trp: 4, val: 26 };

export const GOALS = {
  lose: { label: 'Lose fat', kcal: -450, proteinBonus: 0.2 },
  maintain: { label: 'Stay fit / maintain', kcal: 0, proteinBonus: 0 },
  muscle: { label: 'Build muscle (lean)', kcal: 250, proteinBonus: 0.2 },
  gain: { label: 'Gain weight', kcal: 450, proteinBonus: 0 },
};

export function bmi(p) {
  const h = p.heightCm / 100;
  return h ? p.weightKg / (h * h) : 0;
}

// Daily targets from age, sex, height, weight, gym days and goal.
export function computeTargets(p) {
  const male = p.sex !== 'female';
  const bmr = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (male ? 5 : -161);
  const gym = Math.max(0, Math.min(7, Number(p.gymDays) || 0));
  const activity = 1.3 + gym * 0.06; // hostel/college life ≈ lightly active baseline
  const goal = GOALS[p.goal] || GOALS.maintain;
  const tdee = bmr * activity;
  const kcal = Math.round(Math.max(male ? 1500 : 1200, tdee + goal.kcal) / 10) * 10;

  let proteinPerKg = gym === 0 ? 0.9 : gym <= 2 ? 1.2 : gym <= 4 ? 1.6 : 1.8;
  proteinPerKg = Math.min(2.2, proteinPerKg + goal.proteinBonus);
  const protein = Math.round(p.weightKg * proteinPerKg);
  const fat = Math.round((kcal * 0.27) / 9);
  const carbs = Math.max(50, Math.round((kcal - protein * 4 - fat * 9) / 4));

  const t = {
    kcal, protein, carbs, fat,
    fiber: Math.round((kcal / 1000) * 14),
    sugar: Math.round((kcal * 0.1) / 4),
    satFat: Math.round((kcal * 0.1) / 9),
    chol: 300,
    sodium: 2300,
    potassium: 3500,
    calcium: p.age < 19 ? 1300 : (!male && p.age > 50) || p.age > 70 ? 1200 : 1000,
    iron: male ? 19 : p.age > 50 ? 19 : 29, // ICMR-NIN 2020 (accounts for low absorption from Indian diets)
    magnesium: male ? 400 : 310,
    zinc: male ? 11 : 8,
    phosphorus: p.age < 19 ? 1250 : 700,
    vitA: male ? 900 : 700,
    vitC: male ? 90 : 75,
    vitD: p.age > 70 ? 20 : 15,
    vitE: 15,
    vitK: male ? 120 : 90,
    b1: male ? 1.2 : 1.1,
    b2: male ? 1.3 : 1.1,
    b3: male ? 16 : 14,
    b6: p.age > 50 ? (male ? 1.7 : 1.5) : 1.3,
    folate: 400,
    b12: 2.4,
  };
  // WHO minimums assume a 0.83 g/kg protein intake; scale them up to this
  // person's protein goal so active people see a meaningful target.
  const aminoScale = Math.max(1, proteinPerKg / 0.83);
  const amino = {};
  AMINO_KEYS.forEach((k) => { amino[k] = Math.round(AMINO_REQ_PER_KG[k] * p.weightKg * aminoScale); });
  return { ...t, amino, bmr: Math.round(bmr), tdee: Math.round(tdee), proteinPerKg };
}

export function emptyTotals() {
  const n = {};
  NUTRIENT_KEYS.forEach((k) => { n[k] = 0; });
  const amino = {};
  AMINO_KEYS.forEach((k) => { amino[k] = 0; });
  return { ...n, amino };
}

// Nutrients for an entry from its grams and per-100 g values.
export function nutrientsFor(per100, grams) {
  const out = {};
  NUTRIENT_KEYS.forEach((k) => { out[k] = ((per100[k] || 0) * grams) / 100; });
  return out;
}

export function aminoFor(profileKey, proteinGrams) {
  const prof = AMINO_PROFILES[profileKey];
  const out = {};
  AMINO_KEYS.forEach((k) => { out[k] = prof ? prof[k] * proteinGrams : 0; });
  return out;
}

export function sumEntries(entries) {
  const t = emptyTotals();
  for (const e of entries) {
    NUTRIENT_KEYS.forEach((k) => { t[k] += e.nutrients[k] || 0; });
    AMINO_KEYS.forEach((k) => { t.amino[k] += e.amino?.[k] || 0; });
  }
  return t;
}

const clamp01 = (x) => Math.max(0, Math.min(1, x));

// How "complete" the day is: 0–100. Works like a game progress bar.
export function dayScore(totals, targets) {
  const kcalRatio = totals.kcal / targets.kcal;
  const kcalScore = kcalRatio <= 1 ? kcalRatio : clamp01(1 - (kcalRatio - 1.1) * 2);
  const parts = [
    [kcalScore, 2],
    [clamp01(totals.protein / targets.protein), 2.5],
    [clamp01(totals.carbs / targets.carbs), 1],
    [clamp01(totals.fat / targets.fat), 1],
    [clamp01(totals.fiber / targets.fiber), 1],
  ];
  const microAvg = MICRO_KEYS.reduce((s, k) => s + clamp01(totals[k] / targets[k]), 0) / MICRO_KEYS.length;
  parts.push([microAvg, 2]);
  const aminoAvg = AMINO_KEYS.reduce((s, k) => s + clamp01(totals.amino[k] / targets.amino[k]), 0) / AMINO_KEYS.length;
  parts.push([aminoAvg, 1]);
  const weight = parts.reduce((s, [, w]) => s + w, 0);
  let score = parts.reduce((s, [v, w]) => s + v * w, 0) / weight;
  // Penalties for going over limits
  for (const k of LIMIT_KEYS) {
    const over = totals[k] / targets[k] - 1;
    if (over > 0) score -= Math.min(0.08, over * 0.1);
  }
  return Math.round(clamp01(score) * 100);
}

// Amino acid completeness analysis.
export function aminoAnalysis(totals, targets) {
  const rows = AMINO_KEYS.map((k) => ({
    key: k, name: AMINO_NAMES[k], intake: totals.amino[k], target: targets.amino[k],
    pct: targets.amino[k] ? totals.amino[k] / targets.amino[k] : 0,
  }));
  const sorted = [...rows].sort((a, b) => a.pct - b.pct);
  const limiting = sorted[0];
  const complete = rows.every((r) => r.pct >= 1);
  return { rows, limiting, complete };
}

const NON_VEG = /chicken|fish|egg|prawn|mutton/i;
const EGG = /egg/i;
const DAIRY = /milk|curd|paneer|cheese|whey|yogurt/i;

export function filterSources(list, dietType) {
  return list.filter((s) => {
    if (dietType === 'veg') return !NON_VEG.test(s);
    if (dietType === 'eggetarian') return !NON_VEG.test(s) || EGG.test(s);
    if (dietType === 'vegan') return !NON_VEG.test(s) && !DAIRY.test(s);
    return true;
  });
}

// Alerts & suggestions for a day. `hour` lets us avoid nagging in the morning.
export function buildInsights(totals, targets, profile, hour, isToday) {
  const alerts = [];
  const tips = [];
  const dayFrac = isToday ? clamp01((hour - 7) / 14) : 1; // portion of eating day elapsed

  for (const k of LIMIT_KEYS) {
    const pct = totals[k] / targets[k];
    const info = NUTRIENT_INFO[k];
    if (pct >= 1) alerts.push({ level: 'danger', text: `${info.label} limit crossed: ${fmt(totals[k])} / ${targets[k]} ${info.unit}.` });
    else if (pct >= 0.8) alerts.push({ level: 'warn', text: `${info.label} is at ${Math.round(pct * 100)}% of your daily limit.` });
  }
  if (totals.kcal > targets.kcal * 1.1) alerts.push({ level: 'warn', text: `You're ${Math.round(totals.kcal - targets.kcal)} kcal over today's target.` });

  const expect = Math.max(0.35, dayFrac);
  if (totals.protein < targets.protein * expect * 0.8) {
    const left = Math.max(0, Math.round(targets.protein - totals.protein));
    tips.push({ key: 'protein', text: `${left} g protein left. Try ${filterSources(RICH_SOURCES.protein, profile.dietType).slice(0, 3).join(', ')}.` });
  }
  if (totals.fiber < targets.fiber * expect * 0.7) {
    tips.push({ key: 'fiber', text: `Low on fiber. Add ${RICH_SOURCES.fiber.slice(0, 3).join(', ')}.` });
  }
  if (dayFrac > 0.5 || !isToday) {
    const lows = MICRO_KEYS
      .map((k) => ({ k, pct: totals[k] / targets[k] }))
      .filter((x) => x.pct < 0.5)
      .sort((a, b) => a.pct - b.pct)
      .slice(0, 3);
    for (const { k, pct } of lows) {
      const src = filterSources(RICH_SOURCES[k] || [], profile.dietType).slice(0, 3).join(', ');
      tips.push({ key: k, text: `${NUTRIENT_INFO[k].label} only ${Math.round(pct * 100)}% — eat ${src}.` });
    }
  }
  if (totals.protein > 5) {
    const { limiting } = aminoAnalysis(totals, targets);
    if (limiting.pct < 1 && (dayFrac > 0.5 || !isToday)) {
      const src = filterSources(RICH_SOURCES[limiting.key] || [], profile.dietType).slice(0, 3).join(', ');
      tips.push({ key: 'amino', text: `Your protein is lacking ${limiting.name} (${Math.round(limiting.pct * 100)}%). Add ${src}.` });
    }
  }
  if (totals.kcal === 0 && isToday) {
    tips.unshift({ key: 'start', text: 'Nothing logged yet. Start with breakfast. A protein-rich start (eggs, paneer, sprouts, curd) keeps you full longer.' });
  }
  return { alerts, tips };
}

export function fmt(v, unit) {
  if (v == null || Number.isNaN(v)) return '0';
  const n = Math.abs(v) >= 100 ? Math.round(v) : Math.abs(v) >= 10 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100;
  return unit ? `${n} ${unit}` : `${n}`;
}
