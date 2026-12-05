import { FOODS, FOOD_BY_ID, NUTRIENT_KEYS, AMINO_KEYS, RICH_SOURCES, GENERIC_UNITS } from './foods.js';
import {
  NUTRIENT_INFO, LIMIT_KEYS, MICRO_KEYS, GOALS, computeTargets, sumEntries, nutrientsFor, aminoFor,
  dayScore, aminoAnalysis, buildInsights, filterSources, fmt, bmi,
} from './nutrition.js';
import { parseMealText, searchFoods, gramsFor } from './parser.js';
import { analyzePhoto, analyzeText, fileToJpegBase64 } from './ai.js';
import {
  state, save, profile, addProfile, deleteProfile, entriesFor, addEntries, removeEntry, dateKey, parseKey,
} from './store.js';

// ---------------------------------------------------------------- constants
const MEALS = [
  { id: 'morning_drink', label: 'Morning Drink', time: '6:30', ampm: 'AM', tone: 'green', icon: '🥤' },
  { id: 'breakfast', label: 'Breakfast', time: '8:30', ampm: 'AM', tone: 'blue', icon: '🍳' },
  { id: 'morning_snack', label: 'Morning Snack', time: '11:00', ampm: 'AM', tone: 'orange', icon: '🍎' },
  { id: 'lunch', label: 'Lunch', time: '1:30', ampm: 'PM', tone: 'blue', icon: '🍱' },
  { id: 'evening_snack', label: 'Evening Snack', time: '5:30', ampm: 'PM', tone: 'orange', icon: '🥪' },
  { id: 'dinner', label: 'Dinner', time: '8:30', ampm: 'PM', tone: 'green', icon: '🍽️' },
  { id: 'night_drink', label: 'Night Drink', time: '10:00', ampm: 'PM', tone: 'orange', icon: '🥛' },
];
const MEAL_BY_ID = Object.fromEntries(MEALS.map((m) => [m.id, m]));
const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const LEVEL_XP = 400;

const ICONS = {
  today: '<path d="M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5"/>',
  nutrients: '<path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="9"/>',
  week: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  left: '<path d="M15 18l-6-6 6-6"/>',
  right: '<path d="M9 18l6-6-6-6"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v12H4z"/><circle cx="12" cy="13" r="4"/>',
  text: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  sparkle: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
};
const icon = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- ui state
const ui = {
  view: profile().setupDone ? 'today' : 'profile',
  date: dateKey(new Date()),
  sheet: null, // { meal, tab, text, photo, items, busy, error, note, search }
};

// ---------------------------------------------------------------- helpers
const todayKey = () => dateKey(new Date());
const targets = () => computeTargets(profile());

function addDays(key, n) {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

function weekKeys(key) {
  const d = parseKey(key);
  const start = addDays(key, -d.getDay());
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

function avoidHits(entries, p = profile()) {
  const terms = (p.avoid || []).map((t) => t.toLowerCase().trim()).filter(Boolean);
  const hits = [];
  for (const e of entries) {
    const food = e.foodId ? FOOD_BY_ID[e.foodId] : null;
    const hay = `${e.name} ${food ? food.aliases.join(' ') : ''}`.toLowerCase();
    const term = terms.find((t) => hay.includes(t) || t.split(' ').every((w) => hay.includes(w)));
    if (term) hits.push({ entry: e, term });
  }
  return hits;
}

function dayStats(key, p = profile()) {
  const entries = p.logs[key] || [];
  const t = computeTargets(p);
  const totals = sumEntries(entries);
  return { entries, totals, t, score: entries.length ? dayScore(totals, t) : 0 };
}

// XP & badges are derived from history, so they can't drift out of sync.
function progress(p = profile()) {
  let xp = 0;
  const flags = { proteinDays: 0, sugarDays: 0, completeProtein: false, rainbow: false, logged: 0 };
  const days = Object.keys(p.logs).filter((k) => (p.logs[k] || []).length).sort();
  for (const k of days) {
    const { entries, totals, t, score } = dayStats(k, p);
    const meals = new Set(entries.map((e) => e.meal)).size;
    xp += Math.min(meals, 7) * 10;
    if (totals.protein >= t.protein) { xp += 50; flags.proteinDays++; }
    if (totals.sugar <= t.sugar && totals.kcal > t.kcal * 0.5) { xp += 30; flags.sugarDays++; }
    if (totals.fiber >= t.fiber) xp += 30;
    if (score >= 80) xp += 40;
    if (!avoidHits(entries, p).length && entries.length >= 3) xp += 20;
    if (aminoAnalysis(totals, t).complete) flags.completeProtein = true;
    if (MICRO_KEYS.filter((m) => totals[m] >= t[m]).length >= 10) flags.rainbow = true;
    flags.logged++;
  }
  // streak: consecutive logged days ending today (or yesterday if today is empty)
  let streak = 0;
  let cursor = (p.logs[todayKey()] || []).length ? todayKey() : addDays(todayKey(), -1);
  while ((p.logs[cursor] || []).length) { streak++; cursor = addDays(cursor, -1); }
  const level = Math.floor(xp / LEVEL_XP) + 1;
  const badges = [
    { id: 'first', icon: '🥄', name: 'First Bite', desc: 'Log your first meal', got: flags.logged >= 1 },
    { id: 'protein', icon: '💪', name: 'Protein Pro', desc: 'Hit protein goal on 3 days', got: flags.proteinDays >= 3 },
    { id: 'sugar', icon: '🥷', name: 'Sugar Ninja', desc: '7 days under sugar limit', got: flags.sugarDays >= 7 },
    { id: 'complete', icon: '🧬', name: 'Complete Protein', desc: 'All 9 essential amino acids in a day', got: flags.completeProtein },
    { id: 'rainbow', icon: '🌈', name: 'Rainbow Plate', desc: '10+ vitamins & minerals at 100%', got: flags.rainbow },
    { id: 'streak', icon: '🔥', name: 'On Fire', desc: '7-day logging streak', got: streak >= 7 },
  ];
  return { xp, level, levelXp: xp % LEVEL_XP, streak, badges };
}

function bar(value, target, { limit = false, compact = false } = {}) {
  const pct = target ? value / target : 0;
  const w = Math.min(100, pct * 100);
  let cls = 'ok';
  if (limit) cls = pct >= 1 ? 'bad' : pct >= 0.8 ? 'warn' : 'ok';
  else cls = pct >= 1 ? 'done' : pct >= 0.5 ? 'ok' : 'low';
  return `<div class="bar ${compact ? 'compact' : ''}"><span class="fill ${cls}" style="width:${w}%"></span></div>`;
}

function ring(pct, size = 132, stroke = 12) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const off = c * (1 - Math.min(1, pct / 100));
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" class="ring-bg"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" class="ring-fg"
      stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
  </svg>`;
}

function prettyDate(key) {
  const d = parseKey(key);
  if (key === todayKey()) return 'Today';
  if (key === addDays(todayKey(), -1)) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

// ---------------------------------------------------------------- theme
function applyTheme() {
  const pref = state.settings.theme;
  const dark = pref === 'dark' || (pref === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0f1720' : '#eef3f6');
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// ---------------------------------------------------------------- views
function dateStrip() {
  const keys = weekKeys(ui.date);
  const first = parseKey(keys[0]);
  return `
  <div class="card strip">
    <div class="strip-head">
      <button class="icon-btn" data-action="week-prev" aria-label="Previous week">${icon('left')}</button>
      <div class="strip-title">${first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</div>
      <button class="icon-btn" data-action="go-today" aria-label="Jump to today">${icon('calendar')}</button>
      <button class="icon-btn" data-action="week-next" aria-label="Next week">${icon('right')}</button>
    </div>
    <div class="days">
      ${keys.map((k) => {
        const d = parseKey(k);
        const logged = (profile().logs[k] || []).length;
        return `<button class="day ${k === ui.date ? 'active' : ''} ${k === todayKey() ? 'is-today' : ''}" data-action="pick-date" data-date="${k}">
          <span class="dow">${DAYS[d.getDay()]}</span>
          <span class="num">${String(d.getDate()).padStart(2, '0')}</span>
          ${logged ? '<span class="dot"></span>' : ''}
        </button>`;
      }).join('')}
    </div>
  </div>`;
}

function timeline(entries) {
  return `
  <div class="card timeline">
    ${MEALS.map((m) => {
      const items = entries.filter((e) => e.meal === m.id);
      const kcal = items.reduce((s, e) => s + e.nutrients.kcal, 0);
      const names = items.map((e) => e.name).join(', ');
      return `
      <div class="tl-row">
        <div class="tl-time">${m.time}<small>${m.ampm}</small></div>
        <button class="meal-pill tone-${m.tone}" data-action="open-sheet" data-meal="${m.id}">
          <span class="meal-ic">${m.icon}</span>
          <span class="meal-txt">
            <strong>${m.label}</strong>
            <small>${items.length ? `${Math.round(kcal)} kcal · ${esc(names)}` : 'Tap to add'}</small>
          </span>
          <span class="meal-check ${items.length ? 'on' : ''}">${items.length ? icon('check') : ''}</span>
        </button>
      </div>`;
    }).join('')}
  </div>`;
}

function questCard(score, prog, isToday) {
  const left = 100 - score;
  return `
  <div class="card quest">
    <div class="ring-wrap">${ring(score)}<div class="ring-label"><b>${score}%</b><small>complete</small></div></div>
    <div class="quest-body">
      <div class="eyebrow">${isToday ? "Today's quest" : `${prettyDate(ui.date)}'s quest`}</div>
      <h2>${score >= 100 ? 'Quest complete! 🎉' : `${left}% left to go`}</h2>
      <p class="muted">${score >= 80 ? 'Great balance. Keep it going.' : score >= 50 ? 'Halfway there. Your next meal can close the gaps.' : 'Fill up on protein, fiber and colourful veggies to level up.'}</p>
      <div class="lvl">
        <span class="chip">Lv ${prog.level}</span>
        <div class="xpbar"><span style="width:${(prog.levelXp / LEVEL_XP) * 100}%"></span></div>
        <span class="muted small">${prog.levelXp}/${LEVEL_XP} XP</span>
      </div>
      <div class="chips"><span class="chip fire">🔥 ${prog.streak}-day streak</span></div>
    </div>
  </div>`;
}

function macroCard(totals, t) {
  const rows = [
    ['kcal', false], ['protein', false], ['carbs', false], ['fat', false], ['fiber', false], ['sugar', true],
  ];
  return `
  <div class="card macros">
    <div class="card-head"><h3>Macros</h3><button class="link" data-action="nav" data-view="nutrients">All nutrients →</button></div>
    <div class="macro-grid">
      ${rows.map(([k, limit]) => {
        const info = NUTRIENT_INFO[k];
        const v = totals[k];
        const left = t[k] - v;
        return `<div class="macro">
          <div class="macro-top"><span>${info.label}${limit ? ' <em>limit</em>' : ''}</span><b>${fmt(v)}<small>/${t[k]} ${info.unit}</small></b></div>
          ${bar(v, t[k], { limit })}
          <small class="muted">${left >= 0 ? `${fmt(left)} ${info.unit} ${limit ? 'remaining' : 'to go'}` : `${fmt(-left)} ${info.unit} over`}</small>
        </div>`;
      }).join('')}
    </div>
  </div>`;
}

function avoidCard(entries) {
  const p = profile();
  const hits = avoidHits(entries);
  if (!p.avoid?.length) return '';
  return `
  <div class="card avoid ${hits.length ? 'has-hits' : ''}">
    <div class="card-head"><h3>🚫 Avoid list</h3><button class="link" data-action="nav" data-view="profile">Edit</button></div>
    ${hits.length
      ? `<p><b>${hits.length} slip-up${hits.length > 1 ? 's' : ''}</b>: ${hits.map((h) => esc(h.entry.name)).join(', ')}</p>`
      : `<p>Clean so far ✓ <span class="muted">Avoiding ${p.avoid.map(esc).join(', ')}</span></p>`}
  </div>`;
}

function insightsCard(totals, t, isToday) {
  const { alerts, tips } = buildInsights(totals, t, profile(), new Date().getHours(), isToday);
  return `
  ${alerts.length ? `<div class="card alerts">${alerts.map((a) => `<div class="alert ${a.level}">${a.level === 'danger' ? '⛔' : '⚠️'} ${esc(a.text)}</div>`).join('')}</div>` : ''}
  <div class="card suggest">
    <div class="suggest-head"><span class="sg-ic">${icon('sparkle')}</span><b>Smart suggest</b></div>
    ${tips.length ? tips.slice(0, 4).map((x) => `<p>${esc(x.text)}</p>`).join('') : '<p>You\'re on track. Nothing missing right now 👌</p>'}
  </div>`;
}

function viewToday() {
  const isToday = ui.date === todayKey();
  const { entries, totals, t, score } = dayStats(ui.date);
  const prog = progress();
  return `
  <div class="grid-2">
    <section class="col">
      ${dateStrip()}
      ${timeline(entries)}
    </section>
    <section class="col">
      ${questCard(score, prog, isToday)}
      ${macroCard(totals, t)}
      ${insightsCard(totals, t, isToday)}
      ${avoidCard(entries)}
    </section>
  </div>`;
}

function nutrientRows(keys, totals, t, limit = false) {
  return keys.map((k) => {
    const info = NUTRIENT_INFO[k];
    const pct = Math.round((totals[k] / t[k]) * 100);
    return `<div class="nrow">
      <div class="nrow-top"><span>${info.label}</span><span><b>${fmt(totals[k])}</b> / ${t[k]} ${info.unit} <em class="${limit ? (pct >= 100 ? 'bad' : '') : pct >= 100 ? 'good' : pct < 50 ? 'low' : ''}">${pct}%</em></span></div>
      ${bar(totals[k], t[k], { limit, compact: true })}
    </div>`;
  }).join('');
}

function viewNutrients() {
  const { entries, totals, t } = dayStats(ui.date);
  const p = profile();
  const amino = aminoAnalysis(totals, t);
  const goalNote = p.goal === 'muscle' || p.goal === 'gain'
    ? `For muscle building, leucine matters most. You're at ${Math.round((totals.amino.leu / t.amino.leu) * 100)}% (aim for 2.5–3 g per meal from paneer, eggs, whey, soya, chicken).`
    : '';
  const limitingSrc = filterSources(RICH_SOURCES[amino.limiting.key] || [], p.dietType).slice(0, 4).join(', ');
  const top = (key) => [...entries].sort((a, b) => b.nutrients[key] - a.nutrients[key]).filter((e) => e.nutrients[key] > 0).slice(0, 4);

  return `
  <div class="page-head">
    <button class="icon-btn" data-action="day-prev">${icon('left')}</button>
    <h1>${prettyDate(ui.date)} · Nutrients</h1>
    <button class="icon-btn" data-action="day-next">${icon('right')}</button>
  </div>
  <div class="grid-2">
    <section class="col">
      <div class="card"><h3>Macros</h3>${nutrientRows(['kcal', 'protein', 'carbs', 'fat', 'fiber'], totals, t)}</div>
      <div class="card"><h3>Stay under</h3>${nutrientRows(LIMIT_KEYS, totals, t, true)}</div>
      <div class="card protein-q">
        <h3>🧬 Protein quality</h3>
        <p class="verdict ${amino.complete ? 'good' : 'warn'}">
          ${totals.protein < 1 ? 'Log some food to see your amino acid profile.'
            : amino.complete ? 'Complete protein today: all 9 essential amino acids are covered ✓'
            : `Lacking <b>${amino.limiting.name}</b> (${Math.round(amino.limiting.pct * 100)}% of need). Add ${esc(limitingSrc)}.`}
        </p>
        ${goalNote ? `<p class="muted small">${goalNote}</p>` : ''}
        ${amino.rows.map((r) => `<div class="nrow ${r.key === amino.limiting.key && !amino.complete ? 'limiting' : ''}">
          <div class="nrow-top"><span>${r.name}</span><span><b>${fmt(r.intake / 1000)}</b> / ${fmt(r.target / 1000)} g <em class="${r.pct >= 1 ? 'good' : r.pct < 0.5 ? 'low' : ''}">${Math.round(r.pct * 100)}%</em></span></div>
          ${bar(r.intake, r.target, { compact: true })}
        </div>`).join('')}
        <p class="muted tiny">Estimated from protein source types. Targets are WHO/FAO 2007 requirements scaled to your protein goal.</p>
      </div>
    </section>
    <section class="col">
      <div class="card"><h3>Minerals</h3>${nutrientRows(MICRO_KEYS.filter((k) => NUTRIENT_INFO[k].group === 'mineral'), totals, t)}</div>
      <div class="card"><h3>Vitamins</h3>${nutrientRows(MICRO_KEYS.filter((k) => NUTRIENT_INFO[k].group === 'vitamin'), totals, t)}</div>
      <div class="card">
        <h3>Biggest contributors</h3>
        ${entries.length ? `
        <div class="contrib"><b>Protein</b>${top('protein').map((e) => `<span>${esc(e.name)} <em>${fmt(e.nutrients.protein)} g</em></span>`).join('')}</div>
        <div class="contrib"><b>Sugar</b>${top('sugar').map((e) => `<span>${esc(e.name)} <em>${fmt(e.nutrients.sugar)} g</em></span>`).join('') || '<span class="muted">none</span>'}</div>
        <div class="contrib"><b>Calories</b>${top('kcal').map((e) => `<span>${esc(e.name)} <em>${Math.round(e.nutrients.kcal)} kcal</em></span>`).join('')}</div>`
        : '<p class="muted">Nothing logged on this day.</p>'}
      </div>
      <div class="card">
        <h3>By meal</h3>
        <table class="tbl"><thead><tr><th>Meal</th><th>kcal</th><th>P</th><th>C</th><th>F</th><th>Sugar</th></tr></thead><tbody>
        ${MEALS.map((m) => {
          const s = sumEntries(entries.filter((e) => e.meal === m.id));
          return s.kcal ? `<tr><td>${m.icon} ${m.label}</td><td>${Math.round(s.kcal)}</td><td>${fmt(s.protein)}</td><td>${fmt(s.carbs)}</td><td>${fmt(s.fat)}</td><td>${fmt(s.sugar)}</td></tr>` : '';
        }).join('') || '<tr><td colspan="6" class="muted">No meals logged</td></tr>'}
        </tbody></table>
      </div>
    </section>
  </div>`;
}

function barChart(keys, values, target, unit, color) {
  const W = 320; const H = 150; const pad = 22;
  const max = Math.max(target * 1.25, ...values, 1);
  const bw = (W - pad * 2) / keys.length;
  const y = (v) => H - pad - (v / max) * (H - pad * 2);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${unit} per day">
    <line x1="${pad}" x2="${W - pad}" y1="${y(target)}" y2="${y(target)}" class="target-line"/>
    <text x="${W - pad}" y="${y(target) - 4}" class="chart-lbl" text-anchor="end">goal ${Math.round(target)}</text>
    ${values.map((v, i) => {
      const x = pad + i * bw + bw * 0.2;
      const h = Math.max(0, H - pad - y(v));
      const d = parseKey(keys[i]);
      return `<rect x="${x}" y="${y(v)}" width="${bw * 0.6}" height="${h}" rx="6" class="${color} ${keys[i] === ui.date ? 'sel' : ''}"/>
        <text x="${x + bw * 0.3}" y="${H - 6}" class="chart-lbl" text-anchor="middle">${DAYS[d.getDay()]}</text>
        ${v ? `<text x="${x + bw * 0.3}" y="${y(v) - 4}" class="chart-val" text-anchor="middle">${Math.round(v)}</text>` : ''}`;
    }).join('')}
  </svg>`;
}

function viewWeek() {
  const keys = weekKeys(ui.date);
  const stats = keys.map((k) => dayStats(k));
  const logged = stats.filter((s) => s.entries.length);
  const t = targets();
  const avg = (fn) => (logged.length ? logged.reduce((s, x) => s + fn(x), 0) / logged.length : 0);
  const slips = stats.reduce((s, x) => s + avoidHits(x.entries).length, 0);
  const weak = MICRO_KEYS.concat(['fiber'])
    .map((k) => ({ k, pct: avg((x) => x.totals[k] / t[k]) }))
    .filter((x) => logged.length && x.pct < 0.6)
    .sort((a, b) => a.pct - b.pct).slice(0, 5);
  const prog = progress();
  const first = parseKey(keys[0]); const last = parseKey(keys[6]);
  const fmtD = (d) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

  return `
  <div class="page-head">
    <button class="icon-btn" data-action="week-prev">${icon('left')}</button>
    <h1>Week · ${fmtD(first)} – ${fmtD(last)}</h1>
    <button class="icon-btn" data-action="week-next">${icon('right')}</button>
  </div>
  <div class="stats">
    <div class="card stat"><small>Avg completion</small><b>${Math.round(avg((x) => x.score))}%</b></div>
    <div class="card stat"><small>Days logged</small><b>${logged.length}/7</b></div>
    <div class="card stat"><small>Avg calories</small><b>${Math.round(avg((x) => x.totals.kcal))}</b></div>
    <div class="card stat"><small>Avg protein</small><b>${Math.round(avg((x) => x.totals.protein))} g</b></div>
    <div class="card stat ${slips ? 'bad' : ''}"><small>Avoid-list slips</small><b>${slips}</b></div>
  </div>
  <div class="grid-2">
    <section class="col">
      <div class="card"><h3>Calories</h3>${barChart(keys, stats.map((s) => s.totals.kcal), t.kcal, 'kcal', 'c-kcal')}</div>
      <div class="card"><h3>Protein (g)</h3>${barChart(keys, stats.map((s) => s.totals.protein), t.protein, 'g', 'c-protein')}</div>
      <div class="card"><h3>Sugar (g)</h3>${barChart(keys, stats.map((s) => s.totals.sugar), t.sugar, 'g', 'c-sugar')}</div>
    </section>
    <section class="col">
      <div class="card"><h3>Daily completion</h3>
        <div class="week-scores">${stats.map((s, i) => `<button class="ws" data-action="pick-date" data-date="${keys[i]}">
          ${ring(s.score, 52, 6)}<span>${s.score}</span><small>${DAYS[parseKey(keys[i]).getDay()]}</small></button>`).join('')}</div>
      </div>
      <div class="card"><h3>Weak spots this week</h3>
        ${weak.length ? weak.map((w) => `<p>• <b>${NUTRIENT_INFO[w.k].label}</b>: avg ${Math.round(w.pct * 100)}%. Try ${esc(filterSources(RICH_SOURCES[w.k] || [], profile().dietType).slice(0, 3).join(', '))}</p>`).join('')
          : `<p class="muted">${logged.length ? 'No big gaps. Nice work!' : 'Log a few days to see patterns.'}</p>`}
      </div>
      <div class="card"><h3>Badges</h3>
        <div class="badges">${prog.badges.map((b) => `<div class="badge ${b.got ? 'got' : ''}" title="${esc(b.desc)}"><span>${b.icon}</span><b>${b.name}</b><small>${b.desc}</small></div>`).join('')}</div>
      </div>
    </section>
  </div>`;
}

function viewProfile() {
  const p = profile();
  const t = targets();
  const b = bmi(p);
  const opt = (v, cur, label) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${label}</option>`;
  return `
  ${!p.setupDone ? `<div class="card welcome"><h2>👋 Welcome to NutriQuest</h2><p>Tell us a bit about you. Your calorie, protein, vitamin and amino acid targets are calculated from this.</p></div>` : ''}
  <div class="grid-2">
    <section class="col">
      <form class="card form" id="profile-form">
        <h3>Your body & goals</h3>
        <label>Name<input name="name" value="${esc(p.name)}" required maxlength="30"></label>
        <div class="row2">
          <label>Sex<select name="sex">${opt('male', p.sex, 'Male')}${opt('female', p.sex, 'Female')}</select></label>
          <label>Age<input name="age" type="number" min="10" max="100" value="${p.age}" required></label>
        </div>
        <div class="row2">
          <label>Height (cm)<input name="heightCm" type="number" min="100" max="230" value="${p.heightCm}" required></label>
          <label>Weight (kg)<input name="weightKg" type="number" min="25" max="250" step="0.1" value="${p.weightKg}" required></label>
        </div>
        <label>Gym / workout days per week: <b id="gym-out">${p.gymDays}</b>
          <input name="gymDays" type="range" min="0" max="7" value="${p.gymDays}" oninput="document.getElementById('gym-out').textContent=this.value"></label>
        <div class="row2">
          <label>Goal<select name="goal">${Object.entries(GOALS).map(([k, g]) => opt(k, p.goal, g.label)).join('')}</select></label>
          <label>Diet<select name="dietType">${opt('veg', p.dietType, 'Vegetarian')}${opt('eggetarian', p.dietType, 'Eggetarian')}${opt('nonveg', p.dietType, 'Non-veg')}${opt('vegan', p.dietType, 'Vegan')}</select></label>
        </div>
        <button class="btn primary" type="submit">${p.setupDone ? 'Save' : "Let's go →"}</button>
      </form>
      <div class="card">
        <h3>Your daily targets</h3>
        <div class="target-grid">
          <div><small>BMI</small><b>${b.toFixed(1)}</b></div>
          <div><small>BMR</small><b>${t.bmr} kcal</b></div>
          <div><small>Burn (TDEE)</small><b>${t.tdee} kcal</b></div>
          <div><small>Eat</small><b>${t.kcal} kcal</b></div>
          <div><small>Protein</small><b>${t.protein} g</b><em>${t.proteinPerKg.toFixed(1)} g/kg</em></div>
          <div><small>Carbs</small><b>${t.carbs} g</b></div>
          <div><small>Fat</small><b>${t.fat} g</b></div>
          <div><small>Fiber</small><b>${t.fiber} g</b></div>
          <div><small>Sugar max</small><b>${t.sugar} g</b></div>
        </div>
      </div>
    </section>
    <section class="col">
      <div class="card">
        <h3>🚫 Things I want to avoid</h3>
        <p class="muted small">You'll get a warning when you log any of these, and a clean streak when you don't.</p>
        <div class="tags">${(p.avoid || []).map((a, i) => `<span class="tag">${esc(a)}<button data-action="avoid-del" data-i="${i}" aria-label="Remove">×</button></span>`).join('')}</div>
        <form id="avoid-form" class="inline"><input name="term" placeholder="e.g. maggi, cola, deep fried" maxlength="40"><button class="btn">Add</button></form>
      </div>
      <div class="card">
        <h3>👥 Profiles on this device</h3>
        <p class="muted small">For roommates, hostel friends or family sharing one phone or laptop.</p>
        <div class="profiles">${Object.values(state.profiles).map((x) => `
          <div class="prof ${x.id === state.activeId ? 'active' : ''}">
            <button data-action="switch-profile" data-id="${x.id}"><span class="avatar">${esc(x.name[0] || '?').toUpperCase()}</span>${esc(x.name)}</button>
            ${Object.keys(state.profiles).length > 1 ? `<button class="icon-btn sm" data-action="del-profile" data-id="${x.id}" aria-label="Delete profile">${icon('trash')}</button>` : ''}
          </div>`).join('')}</div>
        <form id="new-profile" class="inline"><input name="pname" placeholder="New person's name" maxlength="30" required><button class="btn">Add</button></form>
      </div>
      <div class="card">
        <h3>${icon('sparkle')} AI photo recognition</h3>
        <p class="muted small">Photo logging and estimates for foods that aren't in the built-in list use Claude. Paste your own Anthropic API key (from console.anthropic.com). It stays in this browser only.</p>
        <form id="key-form" class="inline"><input name="key" type="password" placeholder="sk-ant-…" value="${esc(state.settings.apiKey)}" autocomplete="off"><button class="btn">Save</button></form>
        <p class="small">${state.settings.apiKey ? '✓ Key saved, AI features on' : 'No key: typing and search still work offline with the built-in food list.'}</p>
      </div>
      <div class="card">
        <h3>Appearance</h3>
        <div class="seg">${['light', 'dark', 'system'].map((m) => `<button class="${state.settings.theme === m ? 'on' : ''}" data-action="theme" data-theme="${m}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}</div>
      </div>
      <div class="card danger-zone">
        <h3>Data</h3>
        <p class="muted small">Everything is stored in this browser. Clearing browser data erases it.</p>
        <button class="btn danger" data-action="clear-day">Clear ${prettyDate(ui.date).toLowerCase()}'s log</button>
      </div>
    </section>
  </div>`;
}

// ---------------------------------------------------------------- add-food sheet
function draftFromFood(food, qty, unit, source = 'db') {
  const q = qty ?? (food.unit === 'g' ? 100 : 1);
  const u = unit ?? food.unit;
  return {
    name: food.name, foodId: food.id, qty: q, unit: u,
    units: Object.keys({ ...food.units }).concat(u in food.units ? [] : [u]),
    unitGrams: { ...GENERIC_UNITS, ...food.units },
    per100: food.per100, amino: food.amino, source, liquid: food.liquid,
  };
}

function draftFromAI(item) {
  const g = Math.max(1, item.grams || 100);
  const per100 = {};
  NUTRIENT_KEYS.forEach((k) => { per100[k] = ((item.nutrients[k] || 0) * 100) / g; });
  return {
    name: item.name, foodId: null, qty: 1, unit: 'serving', portion: item.portion,
    units: ['serving', 'g'], unitGrams: { serving: g, g: 1 },
    per100, amino: item.amino_profile === 'none' ? null : item.amino_profile, source: 'ai',
  };
}

const draftGrams = (d) => (d.unitGrams[d.unit] ?? 100) * d.qty;
function draftNutrients(d) {
  const grams = draftGrams(d);
  const n = nutrientsFor(d.per100, grams);
  return { grams, nutrients: n, amino: aminoFor(d.amino, n.protein) };
}

function sheetHTML() {
  const s = ui.sheet;
  if (!s) return '';
  const meal = MEAL_BY_ID[s.meal];
  const existing = entriesFor(ui.date).filter((e) => e.meal === s.meal);
  const drafts = s.items.map((d) => ({ d, ...draftNutrients(d) }));
  const total = drafts.reduce((a, x) => a + x.nutrients.kcal, 0);
  const existingKcal = existing.reduce((a, e) => a + e.nutrients.kcal, 0);
  const sumP = drafts.reduce((a, x) => a + x.nutrients.protein, 0);
  const sumC = drafts.reduce((a, x) => a + x.nutrients.carbs, 0);
  const sumF = drafts.reduce((a, x) => a + x.nutrients.fat, 0);
  const sumS = drafts.reduce((a, x) => a + x.nutrients.sugar, 0);
  const hasKey = !!state.settings.apiKey;

  return `
  <div class="sheet-backdrop ${s.fresh ? 'enter' : ''}" data-action="close-sheet"></div>
  <div class="sheet ${s.fresh ? 'enter' : ''}" role="dialog" aria-modal="true" aria-label="Add ${meal.label}">
    <div class="sheet-head">
      <button class="icon-btn" data-action="close-sheet" aria-label="Close">${icon('left')}</button>
      <h2>Add ${meal.label}</h2>
      <span style="width:40px"></span>
    </div>
    <div class="meal-tabs">${MEALS.map((m) => `<button class="${m.id === s.meal ? 'on' : ''}" data-action="sheet-meal" data-meal="${m.id}">${m.icon} ${m.label}</button>`).join('')}</div>

    <div class="card hero">
      <div class="hero-top">
        <span class="meal-ic tone-${meal.tone}">${meal.icon}</span>
        <div><small class="muted">${meal.label}</small><b class="big">${Math.round(total)} kcal</b></div>
        <button class="btn primary" data-action="save-items" ${s.items.length ? '' : 'disabled'}>Add</button>
      </div>
      <div class="hero-macros"><span>P <b>${fmt(sumP)}g</b></span><span>C <b>${fmt(sumC)}g</b></span><span>F <b>${fmt(sumF)}g</b></span><span>Sugar <b>${fmt(sumS)}g</b></span></div>
      <div class="plate ${s.photo ? 'has-photo' : ''}">${s.photo ? `<img src="${s.photo}" alt="Your meal photo">` : `<span>${meal.icon}</span>`}</div>
      ${existing.length ? `<div class="logged"><small class="muted">Already logged (${Math.round(existingKcal)} kcal)</small>
        ${existing.map((e) => `<div class="logged-row"><span>${esc(e.name)} <em>${fmt(e.qty)} ${esc(e.unit)} · ${Math.round(e.nutrients.kcal)} kcal</em></span><button class="icon-btn sm" data-action="del-entry" data-id="${e.id}" aria-label="Delete">${icon('trash')}</button></div>`).join('')}</div>` : ''}
    </div>

    <div class="seg tabs">
      <button class="${s.tab === 'type' ? 'on' : ''}" data-action="tab" data-tab="type">${icon('text')} Type</button>
      <button class="${s.tab === 'photo' ? 'on' : ''}" data-action="tab" data-tab="photo">${icon('camera')} Photo</button>
      <button class="${s.tab === 'search' ? 'on' : ''}" data-action="tab" data-tab="search">${icon('search')} Search</button>
    </div>

    ${s.tab === 'type' ? `
      <div class="pane">
        <textarea id="meal-text" rows="3" placeholder="e.g. 2 roti, 1 katori dal, a bowl of curd and a glass of chai">${esc(s.text)}</textarea>
        <div class="pane-actions">
          <button class="btn" data-action="parse-text">Find foods</button>
          ${hasKey ? `<button class="btn ghost" data-action="ai-text">${icon('sparkle')} Ask AI</button>` : ''}
        </div>
        <p class="muted tiny">Works offline for ${FOODS.length}+ common foods. Units like katori, bowl, cup, glass, tbsp, slice, 100g all work.${hasKey ? ' Use “Ask AI” for anything unusual.' : ''}</p>
      </div>` : ''}

    ${s.tab === 'photo' ? `
      <div class="pane">
        ${hasKey ? `
        <label class="upload">
          <input type="file" accept="image/*" capture="environment" id="photo-input" hidden>
          ${icon('camera')} ${s.photo ? 'Retake / choose another photo' : 'Take or choose a photo of your plate'}
        </label>
        <input id="photo-hint" placeholder="Optional hint: e.g. hostel mess thali, 2 rotis" value="${esc(s.hint || '')}">
        <button class="btn primary wide" data-action="ai-photo" ${s.photo ? '' : 'disabled'}>${icon('sparkle')} Analyze photo</button>`
        : `<p>Photo recognition needs an Anthropic API key. <button class="link" data-action="nav" data-view="profile">Add one in Profile →</button></p>`}
      </div>` : ''}

    ${s.tab === 'search' ? `
      <div class="pane">
        <input id="food-search" placeholder="Search foods: paneer, poha, banana…" value="${esc(s.search)}" autocomplete="off">
        <div class="results" id="search-results">${searchResults(s.search)}</div>
      </div>` : ''}

    ${s.busy ? `<div class="busy"><span class="spinner"></span> ${esc(s.busy)}</div>` : ''}
    ${s.error ? `<div class="alert danger">${esc(s.error)}</div>` : ''}
    ${s.note ? `<div class="alert info">${esc(s.note)}</div>` : ''}

    ${s.items.length ? `
    <div class="items">
      <h3>To add</h3>
      ${drafts.map(({ d, grams, nutrients }, i) => `
        <div class="item">
          <div class="item-main">
            <b>${esc(d.name)} ${d.source === 'ai' ? '<span class="pill-ai">AI</span>' : ''}</b>
            <small class="muted">${Math.round(grams)} ${d.liquid ? 'ml' : 'g'}${d.portion ? ` · ${esc(d.portion)}` : ''} · ${Math.round(nutrients.kcal)} kcal · P ${fmt(nutrients.protein)}g · Sugar ${fmt(nutrients.sugar)}g</small>
          </div>
          <div class="item-ctrl">
            <input type="number" min="0" step="0.25" value="${d.qty}" data-action="qty" data-i="${i}" aria-label="Quantity">
            <select data-action="unit" data-i="${i}" aria-label="Unit">${d.units.map((u) => `<option ${u === d.unit ? 'selected' : ''}>${u}</option>`).join('')}</select>
            <button class="icon-btn sm" data-action="drop-item" data-i="${i}" aria-label="Remove">${icon('close')}</button>
          </div>
        </div>`).join('')}
    </div>` : ''}
    ${s.unmatched?.length ? `<div class="alert warn">Couldn't find: ${s.unmatched.map(esc).join(', ')}. ${hasKey ? 'Try “Ask AI”.' : 'Try the Search tab or add an API key for AI estimates.'}</div>` : ''}
  </div>`;
}

function searchResults(q) {
  const list = searchFoods(q || '', 14);
  return list.map((f) => `<button class="result" data-action="add-food" data-id="${f.id}">
    <span>${esc(f.name)}</span><small class="muted">${Math.round(f.per100.kcal * (f.units[f.unit] || 100) / 100)} kcal / ${f.unit === 'g' ? '100 g' : `1 ${f.unit}`}</small>${icon('plus')}</button>`).join('') || '<p class="muted">No match. Try another name.</p>';
}

function openSheet(meal) {
  const now = new Date().getHours();
  const guess = now < 7 ? 'morning_drink' : now < 10 ? 'breakfast' : now < 12 ? 'morning_snack' : now < 15 ? 'lunch' : now < 19 ? 'evening_snack' : now < 22 ? 'dinner' : 'night_drink';
  ui.sheet = { meal: meal || guess, tab: 'type', text: '', photo: null, hint: '', items: [], busy: '', error: '', note: '', search: '', unmatched: [], fresh: true };
  render();
  setTimeout(() => document.getElementById('meal-text')?.focus(), 50);
}

// ---------------------------------------------------------------- render
let toastTimer;
function toast(msg, kind = '') {
  const el = document.getElementById('toast');
  el.className = `toast show ${kind}`;
  el.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 3200);
}

function render() {
  applyTheme();
  const p = profile();
  const dark = document.documentElement.dataset.theme === 'dark';
  const nav = [['today', 'Today'], ['nutrients', 'Nutrients'], ['week', 'Week'], ['profile', 'Profile']];
  const views = { today: viewToday, nutrients: viewNutrients, week: viewWeek, profile: viewProfile };
  const scroll = document.querySelector('.sheet')?.scrollTop;
  document.getElementById('app').innerHTML = `
    <header class="topbar">
      <div class="brand"><span class="logo">🥗</span>NutriQuest</div>
      <nav class="topnav">${nav.map(([v, l]) => `<button class="${ui.view === v ? 'on' : ''}" data-action="nav" data-view="${v}">${icon(v)} ${l}</button>`).join('')}</nav>
      <div class="top-actions">
        <button class="icon-btn" data-action="toggle-theme" aria-label="Toggle dark mode">${icon(dark ? 'sun' : 'moon')}</button>
        <button class="avatar-btn" data-action="nav" data-view="profile" title="Switch profile"><span class="avatar">${esc(p.name[0] || '?').toUpperCase()}</span><span class="pname">${esc(p.name)}</span></button>
      </div>
    </header>
    <main class="main">${views[ui.view]()}</main>
    <nav class="tabbar">${nav.map(([v, l]) => `<button class="${ui.view === v ? 'on' : ''}" data-action="nav" data-view="${v}">${icon(v)}<span>${l}</span></button>`).join('')}</nav>
    ${ui.view !== 'profile' ? `<button class="fab" data-action="open-sheet" aria-label="Add food">${icon('plus')}</button>` : ''}
    <div id="sheet-root">${sheetHTML()}</div>`;
  if (scroll) { const sh = document.querySelector('.sheet'); if (sh) sh.scrollTop = scroll; }
  document.body.classList.toggle('no-scroll', !!ui.sheet);
  if (ui.sheet) ui.sheet.fresh = false;
}

// ---------------------------------------------------------------- actions
function setSheet(patch) { Object.assign(ui.sheet, patch); render(); }

async function runAI(fn, label) {
  setSheet({ busy: label, error: '', note: '' });
  try {
    const res = await fn();
    const drafts = res.items.map(draftFromAI);
    setSheet({ busy: '', items: [...ui.sheet.items, ...drafts], note: res.note || '', unmatched: [] });
    if (!drafts.length) toast('No food detected.');
  } catch (err) {
    console.error(err);
    const msg = err?.status === 401 ? 'Your API key was rejected. Check it in Profile.' : err?.message || 'AI request failed.';
    setSheet({ busy: '', error: msg });
  }
}

function saveItems() {
  const s = ui.sheet;
  const entries = s.items.map((d) => {
    const { grams, nutrients, amino } = draftNutrients(d);
    return { meal: s.meal, name: d.name, foodId: d.foodId, qty: d.qty, unit: d.unit, grams, nutrients, amino, source: d.source, at: Date.now() };
  });
  const hits = avoidHits(entries);
  const before = progress().level;
  addEntries(ui.date, entries);
  const after = progress().level;
  ui.sheet = null;
  render();
  if (hits.length) toast(`Heads up: ${hits.map((h) => h.entry.name).join(', ')} is on your avoid list 🚫`, 'warn');
  else if (after > before) toast(`Level up! You're now level ${after} 🎉`, 'good');
  else toast(`Added ${entries.length} item${entries.length > 1 ? 's' : ''} to ${MEAL_BY_ID[entries[0].meal].label} ✓`, 'good');
}

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el || el.tagName === 'INPUT' || el.tagName === 'SELECT') return;
  const a = el.dataset.action;
  const p = profile();
  switch (a) {
    case 'nav':
      if (el.dataset.view !== 'profile' && !p.setupDone) { toast('Save your profile first 🙂'); return; }
      ui.view = el.dataset.view; ui.sheet = null; render(); window.scrollTo(0, 0); break;
    case 'pick-date': ui.date = el.dataset.date; if (ui.view === 'week') ui.view = 'today'; render(); break;
    case 'week-prev': ui.date = addDays(ui.date, -7); render(); break;
    case 'week-next': ui.date = addDays(ui.date, 7); render(); break;
    case 'day-prev': ui.date = addDays(ui.date, -1); render(); break;
    case 'day-next': ui.date = addDays(ui.date, 1); render(); break;
    case 'go-today': ui.date = todayKey(); render(); break;
    case 'toggle-theme':
      state.settings.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; save(); render(); break;
    case 'theme': state.settings.theme = el.dataset.theme; save(); render(); break;
    case 'open-sheet': openSheet(el.dataset.meal); break;
    case 'close-sheet': ui.sheet = null; render(); break;
    case 'sheet-meal': setSheet({ meal: el.dataset.meal }); break;
    case 'tab': setSheet({ tab: el.dataset.tab, error: '' }); break;
    case 'parse-text': {
      const text = document.getElementById('meal-text').value;
      const parsed = parseMealText(text);
      const found = parsed.filter((x) => x.food).map((x) => draftFromFood(x.food, x.qty, x.unit));
      const unmatched = parsed.filter((x) => !x.food).map((x) => x.text);
      setSheet({ text, items: [...ui.sheet.items, ...found], unmatched, error: found.length || unmatched.length ? '' : 'Type something like “2 roti and dal”.', note: '' });
      break;
    }
    case 'ai-text': {
      const text = document.getElementById('meal-text').value.trim();
      if (!text) { setSheet({ error: 'Type what you ate first.' }); return; }
      ui.sheet.text = text;
      runAI(() => analyzeText(state.settings.apiKey, text), 'Asking AI for nutrition estimates…');
      break;
    }
    case 'ai-photo': {
      const hint = document.getElementById('photo-hint')?.value || '';
      ui.sheet.hint = hint;
      runAI(() => analyzePhoto(state.settings.apiKey, ui.sheet.photo, hint), 'Looking at your plate…');
      break;
    }
    case 'add-food': {
      const food = FOOD_BY_ID[el.dataset.id];
      ui.sheet.items.push(draftFromFood(food));
      setSheet({});
      toast(`${food.name} added to the list below`);
      break;
    }
    case 'drop-item': ui.sheet.items.splice(Number(el.dataset.i), 1); setSheet({}); break;
    case 'save-items': saveItems(); break;
    case 'del-entry': removeEntry(ui.date, el.dataset.id); render(); break;
    case 'avoid-del': p.avoid.splice(Number(el.dataset.i), 1); save(); render(); break;
    case 'switch-profile': state.activeId = el.dataset.id; save(); ui.view = profile().setupDone ? 'today' : 'profile'; render(); break;
    case 'del-profile':
      if (confirm(`Delete ${state.profiles[el.dataset.id].name}'s profile and all their logs? This can't be undone.`)) { deleteProfile(el.dataset.id); render(); }
      break;
    case 'clear-day':
      if (confirm(`Delete everything logged on ${prettyDate(ui.date)}? This can't be undone.`)) { p.logs[ui.date] = []; save(); render(); toast('Day cleared'); }
      break;
    default:
  }
});

document.addEventListener('change', async (ev) => {
  const el = ev.target;
  if (el.id === 'photo-input' && el.files?.[0]) {
    try {
      const dataUrl = await fileToJpegBase64(el.files[0]);
      setSheet({ photo: dataUrl, error: '', note: '' });
    } catch (err) { setSheet({ error: err.message }); }
  }
  if (el.dataset.action === 'unit') {
    ui.sheet.items[Number(el.dataset.i)].unit = el.value;
    setSheet({});
  }
  if (el.dataset.action === 'qty') {
    ui.sheet.items[Number(el.dataset.i)].qty = Math.max(0, parseFloat(el.value) || 0);
    setSheet({});
  }
});

document.addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.id === 'food-search') {
    ui.sheet.search = el.value;
    document.getElementById('search-results').innerHTML = searchResults(el.value);
  }
  if (el.id === 'meal-text' && ui.sheet) ui.sheet.text = el.value;
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && ui.sheet) { ui.sheet = null; render(); }
  if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey) && ev.target.id === 'meal-text') {
    document.querySelector('[data-action=parse-text]')?.click();
  }
});

document.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const f = ev.target;
  const p = profile();
  const data = Object.fromEntries(new FormData(f));
  if (f.id === 'profile-form') {
    Object.assign(p, {
      name: data.name.trim() || 'Me', sex: data.sex, age: +data.age, heightCm: +data.heightCm,
      weightKg: +data.weightKg, gymDays: +data.gymDays, goal: data.goal, dietType: data.dietType,
    });
    const first = !p.setupDone;
    p.setupDone = true;
    save();
    if (first) { ui.view = 'today'; toast('Targets set. Your quest begins! 🚀', 'good'); } else toast('Profile saved ✓', 'good');
    render();
  }
  if (f.id === 'avoid-form' && data.term?.trim()) {
    p.avoid = [...(p.avoid || []), data.term.trim().toLowerCase()];
    save(); render();
  }
  if (f.id === 'new-profile' && data.pname?.trim()) {
    addProfile(data.pname.trim());
    ui.view = 'profile';
    render();
    toast(`Created ${data.pname.trim()}. Fill in their details.`);
  }
  if (f.id === 'key-form') {
    state.settings.apiKey = (data.key || '').trim();
    save(); render();
    toast(state.settings.apiKey ? 'API key saved in this browser' : 'API key removed');
  }
});

render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
