// State, persistence and date helpers. Everything lives in localStorage on the phone.
const KEY = 'ept.state.v1';
const REV = KEY + '.rev'; // changes on every write, so another tab can tell that its copy is out of date
const PREV = KEY + '.prev'; // the copy replaced by the last restore or erase, kept for undo
export const STATE_V = 2;
export const MAX_SETS = 20;

export const uid = () => Math.random().toString(36).slice(2, 10);
export const dstr = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => dstr();
export const addDays = (s, n) => {
  const d = new Date(s + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return dstr(d);
};
export const weekStart = (s = today()) => {
  const d = new Date(s + 'T12:00:00');
  return addDays(s, -((d.getDay() + 6) % 7)); // Monday
};
export const prettyDate = (s) => {
  if (s === today()) return 'Today';
  if (s === addDays(today(), -1)) return 'Yesterday';
  return new Date(s + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
};

export const exKey = (n) => String(n).toLowerCase().trim();
// A ticked set only counts while its numbers make sense.
export const validSet = (x) => !!x.done && x.r > 0 && !(x.w < 0);

// ---- units ----
// Every logged weight keeps the unit it was entered in (session.u, weight.u, exercise.u), so switching the
// display unit never rewrites history. Values are converted when shown or compared.
const KG = { kg: 1, lb: 0.45359237 };
export const OZ = 29.5735; // millilitres in a US fluid ounce. Water is stored in ml and shown in oz (with lb) or ml (with kg).
export const conv = (v, from, to) => (v == null || v === '' || from === to || !KG[from] || !KG[to] ? v : (v * KG[from]) / KG[to]);

const ex = (name, sets, reps, weight) => ({ id: uid(), name, sets, reps, weight, u: 'lb', ts: 0 });

export function defaults() {
  return {
    v: STATE_V,
    sample: true, // true until a real program is imported or edited
    profile: { name: 'Evan', units: 'lb' },
    settings: { rest: 90, sauna: 3, plunge: 3, water: 100 * OZ }, // sauna/plunge: weekly goal in days. water: daily goal in ml (0: no goal)
    targets: { kcal: 2400, protein: 180, carbs: 240, fat: 75 },
    program: {
      name: 'Sample Upper / Lower',
      // exercise: {id,name,sets,reps,weight,u,ts}. ts is when the prescription last changed.
      days: [
        { id: uid(), name: 'Upper A', exercises: [ex('Bench Press', 3, '6-8', 135), ex('Barbell Row', 3, '8-10', 115), ex('Overhead Press', 3, '8-10', 75), ex('Lat Pulldown', 3, '10-12', 100), ex('Dumbbell Curl', 2, '10-12', 25)] },
        { id: uid(), name: 'Lower A', exercises: [ex('Back Squat', 3, '6-8', 155), ex('Romanian Deadlift', 3, '8-10', 135), ex('Leg Press', 3, '10-12', 230), ex('Calf Raise', 3, '12-15', 90)] },
        { id: uid(), name: 'Upper B', exercises: [ex('Incline Dumbbell Press', 3, '8-10', 50), ex('Pull-Up', 3, '6-10', 0), ex('Seated Cable Row', 3, '10-12', 100), ex('Lateral Raise', 3, '12-15', 15), ex('Triceps Pushdown', 2, '10-12', 50)] },
        { id: uid(), name: 'Lower B', exercises: [ex('Deadlift', 3, '4-6', 205), ex('Bulgarian Split Squat', 3, '8-10', 35), ex('Leg Curl', 3, '10-12', 80), ex('Plank (seconds)', 3, '45', 0)] },
      ],
    },
    sessions: [], // {id,date,dayId,dayName,start,end,u,rest,entries:[{name,target,sets:[{id,w,r,done,ts}]}]}
    active: null, // id of the session in progress
    meals: [], // {id,date,ts,name,kcal,p,c,f,src,meal}. meal groups the items saved together from one photo.
    weights: [], // {date,w,u}
    recovery: [], // {id,date,type:'sauna'|'plunge',min}
    water: [], // {id,date,ts,ml}
    // New Year's resolutions. goal is how many times (1: a one-off), n how many so far, done the day the goal was reached.
    resolutions: [], // {id,year,name,goal,n,done}
    chores: [ // house duties. every: 'day' or 'week' (once per week)
      { id: 'bed', name: 'Make the bed', xp: 10, every: 'day' },
      { id: 'dishes', name: 'Do the dishes', xp: 20, every: 'day' },
      { id: 'counters', name: 'Wipe the kitchen counters', xp: 10, every: 'day' },
      { id: 'tidy', name: '10-minute tidy', xp: 10, every: 'day' },
      { id: 'laundry', name: 'Laundry', xp: 30, every: 'week' },
      { id: 'vacuum', name: 'Vacuum', xp: 30, every: 'week' },
      { id: 'bathroom', name: 'Clean the bathroom', xp: 30, every: 'week' },
      { id: 'trash', name: 'Trash and recycling out', xp: 20, every: 'week' },
    ],
    choreLog: [], // {date,id,name,xp,every,key}. every and key are the cadence and XP grant at the time it was ticked.
    // "days since" counters. date is the day it was last reset (null: never). auto: 'workout' follows the last finished
    // workout instead of a button. prev is the date a reset replaced, so a reset made today can be undone.
    // kind: 'bad' marks a habit to avoid (a long count is good, and a reset costs XP); without it the counter is a good one.
    since: [
      { id: 'mom', name: 'Call mom', date: null },
      { id: 'plant', name: 'Water the plant', date: null },
      { id: 'workout', name: 'Complete a workout', date: null, auto: 'workout' },
    ],
    best: {}, // derived from sessions: exercise key -> {score,w,r,u,date,sid,name}
    prs: [], // derived from sessions: {date,name,w,r,u,sid,k}
    xp: [], // ledger: {ts,date,amt,why,key}
    ach: {}, // achievement id -> ts
  };
}

// ---- validation ----
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v + 'T12:00:00'));
const fin = (v, d = 0) => (v != null && v !== '' && typeof v !== 'boolean' && Number.isFinite(+v) ? +v : d);
const nn = (v) => Math.max(0, fin(v));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const str = (v, d = '') => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : d);
const unit = (v, d) => (v === 'kg' || v === 'lb' ? v : d);
const ids = () => { // hands back the given id, or a fresh one when it is missing or already taken
  const seen = new Set();
  return (v) => { let s = str(v) || uid(); while (seen.has(s)) s = uid(); seen.add(s); return s; };
};

// Checks a parsed backup or saved copy and returns a clean, current-version state without touching anything.
// Throws when the data cannot be used at all. Individual damaged records are left out and counted in `dropped`.
export function normalizeState(j) {
  const bad = (m) => { throw new Error(m); };
  if (!isObj(j)) bad("That isn't a Trainer backup.");
  if (fin(j.v, 1) > STATE_V) bad('That backup was made by a newer version of Trainer. Update the app first.');
  if (!isObj(j.program) || !Array.isArray(j.program.days)) bad('That backup has no training program in it.');
  if (!Array.isArray(j.sessions)) bad('That backup has no workout history in it.');
  for (const k of ['meals', 'weights', 'recovery', 'water', 'resolutions', 'chores', 'choreLog', 'since', 'xp']) if (j[k] != null && !Array.isArray(j[k])) bad(`The "${k}" part of that backup is damaged.`);

  const d = defaults(), old = fin(j.v, 1) < 2;
  const units = unit(j.profile?.units, 'lb'); // records from before units were tagged are read in the unit that was selected
  let dropped = 0;
  const keep = (arr, fn) => (Array.isArray(arr) ? arr : []).flatMap((x, i) => { const r = isObj(x) ? fn(x, i) : null; if (!r) dropped++; return r ? [r] : []; });

  const dayId = ids(), exId = ids();
  const program = {
    name: str(j.program.name, 'My Program'),
    days: keep(j.program.days, (x) => (Array.isArray(x.exercises) ? {
      id: dayId(x.id), name: str(x.name, 'Day'),
      exercises: keep(x.exercises, (e) => ({ id: exId(e.id), name: str(e.name, 'Exercise'), sets: clamp(Math.round(fin(e.sets, 3)) || 1, 1, MAX_SETS), reps: str(e.reps, '8-10'), weight: nn(e.weight), u: unit(e.u, units), ts: nn(e.ts) })),
    } : null)),
  };

  const sesId = ids(), rekey = new Map(); // old positional XP keys -> keys built on stable ids
  const numOrBlank = (v) => (v === '' || v == null ? '' : fin(v, ''));
  let sessions = keep(j.sessions, (x) => {
    if (!isDate(x.date) || !Array.isArray(x.entries)) return null;
    const sid = sesId(x.id), setId = ids();
    return {
      id: sid, date: x.date, dayId: str(x.dayId), dayName: str(x.dayName, 'Workout'), start: nn(x.start), end: x.end ? nn(x.end) || nn(x.start) || 1 : null, u: unit(x.u, units), rest: nn(x.rest),
      entries: keep(x.entries, (e, ei) => {
        if (!Array.isArray(e.sets)) return null;
        const name = str(e.name, 'Exercise');
        return { name, target: str(e.target), sets: keep(e.sets, (y, si) => {
          const set = { id: setId(y.id), w: numOrBlank(y.w), r: numOrBlank(y.r), done: !!y.done };
          if (y.ts) set.ts = nn(y.ts);
          if (old) { rekey.set(`set:${x.id}:${ei}:${si}`, `set:${sid}:${set.id}`); rekey.set(`pr:${x.id}:${ei}:${si}`, `pr:${sid}:${exKey(name)}`); }
          return set;
        }) };
      }),
    };
  });
  const active = sessions.some((x) => x.id === j.active && !x.end) ? j.active : null;
  // An unfinished workout that is not the active one can never be resumed: keep it as finished if sets were logged, otherwise drop it.
  sessions = sessions.filter((x) => {
    if (x.end || x.id === active) return true;
    if (x.entries.some((e) => e.sets.some(validSet))) { x.end = x.start || 1; return true; }
    dropped++;
    return false;
  });

  const mealId = ids();
  const meals = keep(j.meals, (m) => (isDate(m.date) ? { id: mealId(m.id), date: m.date, ts: nn(m.ts), name: str(m.name) || 'Meal', kcal: nn(m.kcal), p: nn(m.p), c: nn(m.c), f: nn(m.f), src: str(m.src, 'manual'), ...(m.meal ? { meal: str(m.meal) } : {}) } : null));

  const byDate = new Map(); // one weigh-in per day, the last one wins
  for (const w of keep(j.weights, (w) => (isDate(w.date) && fin(w.w) > 0 ? { date: w.date, w: fin(w.w), u: unit(w.u, units) } : null))) byDate.set(w.date, w);
  const weights = [...byDate.values()];

  const recId = ids();
  const recovery = keep(j.recovery, (r) => (isDate(r.date) && (r.type === 'sauna' || r.type === 'plunge') ? { id: recId(r.id), date: r.date, type: r.type, min: nn(r.min) } : null));

  const watId = ids();
  const water = keep(j.water, (w) => (isDate(w.date) && fin(w.ml) > 0 ? { id: watId(w.id), date: w.date, ts: nn(w.ts), ml: Math.min(fin(w.ml), 20000) } : null));

  const resId = ids();
  const resolutions = keep(j.resolutions, (r) => {
    const year = Math.round(fin(r.year)), goal = clamp(Math.round(fin(r.goal, 1)) || 1, 1, 100000), n = clamp(Math.round(nn(r.n)), 0, 1000000);
    if (year < 2000 || year > 2200) return null;
    const o = { id: resId(r.id), year, name: str(r.name) || 'Resolution', goal, n };
    if (n >= goal && isDate(r.done)) o.done = r.done;
    return o;
  });

  const choreId = ids(), every = (v, dflt) => (v === 'week' || v === 'day' ? v : dflt);
  const chores = j.chores == null ? d.chores : keep(j.chores, (c) => ({ id: choreId(c.id), name: str(c.name) || 'Duty', xp: clamp(Math.round(fin(c.xp, 10)), 1, 100), every: every(c.every, 'day') }));
  const choreLog = keep(j.choreLog, (l) => {
    if (!isDate(l.date) || !str(l.id)) return null;
    const ev = every(l.every, chores.find((c) => c.id === l.id)?.every || 'day');
    return { date: l.date, id: str(l.id), name: str(l.name) || 'Duty', xp: nn(l.xp), every: ev, key: str(l.key) || `chore:${ev === 'week' ? weekStart(l.date) : l.date}:${l.id}` };
  });

  const sinceId = ids();
  const since = j.since == null ? d.since : keep(j.since, (c) => {
    const o = { id: sinceId(c.id), name: str(c.name) || 'Counter', date: isDate(c.date) ? c.date : null };
    if (c.auto === 'workout') { o.auto = 'workout'; o.date = null; } else if (c.prev === null || isDate(c.prev)) o.prev = c.prev;
    if (c.kind === 'bad' && !o.auto) o.kind = 'bad';
    return o;
  });

  const paid = new Set();
  const xp = keep(j.xp, (x) => {
    const key = rekey.get(x.key) ?? str(x.key);
    if (!key || !Number.isFinite(+x.amt) || typeof x.amt === 'boolean') return null;
    if (paid.has(key)) { dropped--; return null; } // a repeat of a grant already kept is not damage
    paid.add(key);
    return { ts: nn(x.ts), date: isDate(x.date) ? x.date : dstr(new Date(nn(x.ts))), amt: +x.amt, why: str(x.why), key };
  });

  const ach = {};
  if (isObj(j.ach)) for (const [k, v] of Object.entries(j.ach)) if (fin(v) > 0) ach[k] = fin(v);

  const pos = (v, dflt) => (fin(v) > 0 ? Math.round(fin(v)) || dflt : dflt);
  const state = {
    v: STATE_V,
    sample: !!j.sample,
    profile: { name: str(j.profile?.name, d.profile.name), units },
    settings: { rest: clamp(Math.round(fin(j.settings?.rest, d.settings.rest)), 0, 3600), sauna: clamp(Math.round(fin(j.settings?.sauna, d.settings.sauna)), 0, 7), plunge: clamp(Math.round(fin(j.settings?.plunge, d.settings.plunge)), 0, 7), water: clamp(fin(j.settings?.water, d.settings.water), 0, 20000) },
    targets: { kcal: pos(j.targets?.kcal, d.targets.kcal), protein: pos(j.targets?.protein, d.targets.protein), carbs: Math.round(nn(j.targets?.carbs ?? d.targets.carbs)), fat: Math.round(nn(j.targets?.fat ?? d.targets.fat)) },
    program, sessions, active, meals, weights, recovery, water, resolutions, chores, choreLog, since,
    best: {}, prs: [], // rebuilt from the sessions by the reward check
    xp, ach,
  };
  return { state, dropped };
}

// ---- persistence ----
let rev = null; // the revision this tab last read or wrote
let lastText = null; // exactly what this tab last read or wrote

// status: 'new' (nothing saved yet), 'ok', 'corrupt' (saved data exists but cannot be used) or 'blocked' (storage cannot be read).
// Only 'new' and 'ok' may ever be saved over.
export function load() {
  let raw;
  try { raw = localStorage.getItem(KEY); rev = localStorage.getItem(REV); } catch (error) { return { status: 'blocked', state: defaults(), raw: null, error }; }
  if (raw == null || raw === '') { lastText = null; return { status: 'new', state: defaults(), raw: null }; }
  try {
    const { state } = normalizeState(JSON.parse(raw));
    lastText = raw;
    return { status: 'ok', state, raw };
  } catch (error) {
    return { status: 'corrupt', state: defaults(), raw, error };
  }
}

// Returns false when the write did not happen (storage full or blocked). The stored copy is then unchanged.
export function save(s) {
  let text;
  try { text = JSON.stringify(s); } catch { return false; }
  if (text === lastText) return true;
  try {
    const r = uid();
    localStorage.setItem(REV, r);
    rev = r;
    localStorage.setItem(KEY, text);
    lastText = text;
    return true;
  } catch { return false; }
}

// True when another tab has written since this tab last read or wrote.
export const changedElsewhere = () => { try { return localStorage.getItem(REV) !== rev; } catch { return false; } };
// For 'storage' events: did another tab change the saved log?
export const foreignWrite = (ev) => (ev.key === null || ev.key === KEY || ev.key === REV) && (changedElsewhere() || (ev.key === KEY && ev.newValue !== lastText));

export function stash(raw) {
  try { localStorage.setItem(PREV, raw); return true; } catch { try { localStorage.removeItem(PREV); } catch { /* nothing to do */ } return false; }
}
export const stashed = () => { try { return localStorage.getItem(PREV); } catch { return null; } };
export const dropStash = () => { try { localStorage.removeItem(PREV); } catch { /* nothing to do */ } };

// Builds a program from loosely shaped JSON (as Claude would write it). Nothing is dropped silently:
// `notes` lists every day or exercise that was skipped or adjusted. Days keep the id of a current day with the same name.
export function normalizeProgram(j, units = 'lb', current = []) {
  const src = Array.isArray(j) ? j : j?.days || j?.program?.days;
  if (!Array.isArray(src) || !src.length) throw new Error('No training days found in that text.');
  const notes = [], days = [], used = new Set(), now = Date.now();
  src.forEach((d, i) => {
    const dn = str(d?.name ?? d?.day).trim() || `Day ${i + 1}`;
    const exercises = [];
    (Array.isArray(d?.exercises) ? d.exercises : []).forEach((e, k) => {
      const name = str(e?.name ?? e?.exercise).trim();
      if (!isObj(e) || !name) return notes.push(`${dn}: exercise ${k + 1} has no name and was skipped`);
      let sets = parseInt(e.sets);
      if (!(sets >= 1)) { notes.push(`${dn}, ${name}: no set count, using 3`); sets = 3; }
      if (sets > MAX_SETS) { notes.push(`${dn}, ${name}: ${sets} sets cut to ${MAX_SETS}`); sets = MAX_SETS; }
      let weight = parseFloat(e.weight ?? e.load ?? 0);
      if (!Number.isFinite(weight) || weight < 0) { notes.push(`${dn}, ${name}: weight not readable, using 0`); weight = 0; }
      exercises.push({ id: uid(), name, sets, reps: str(e.reps, '8-10') || '8-10', weight, u: units, ts: now });
    });
    if (!exercises.length) return notes.push(`${dn}: no usable exercises, so this day was skipped`);
    const same = current.find((c) => exKey(c.name) === exKey(dn) && !used.has(c.id));
    const id = same ? same.id : uid();
    used.add(id);
    days.push({ id, name: dn, exercises });
  });
  if (!days.length) throw new Error('No training days with exercises found in that text.');
  return { program: { name: str(j?.name ?? j?.program?.name).trim() || 'My Program', days }, notes };
}

// Pulls the first JSON object or array out of a chat reply.
export function extractJson(text) {
  const t = String(text).replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
  const m = t.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

const num = (v) => { const n = Math.round(parseFloat(String(v ?? '').replace(/,/g, ''))); return Number.isFinite(n) && n > 0 ? n : 0; };
const FIELDS = { kcal: '(?:kcal|calories|cals?)', p: 'protein', c: 'carb(?:ohydrate)?s?', f: 'fats?' };
const N = '(\\d+(?:\\.\\d+)?)';

// Reads "650 calories, 45g protein" (number first) or "Calories: 650 Protein: 45g" (label first). Both readings are
// tried in full and the one that explains more fields wins, so a number is never borrowed from the neighbouring label.
function parseProse(text) {
  const t = String(text).replace(/(\d),(?=\d{3}(?!\d))/g, '$1'); // 1,200 -> 1200
  const read = (mk) => {
    const o = {};
    for (const [k, label] of Object.entries(FIELDS)) { const m = t.match(mk(label)); if (m) o[k] = { n: num(m[1]), at: m.index + m[0].indexOf(m[1]) }; }
    return o;
  };
  const a = read((l) => new RegExp(`${N}[ \\t]*(?:g|grams?)?[ \\t]*(?:of[ \\t]+)?${l}\\b`, 'i'));
  const b = read((l) => new RegExp(`\\b${l}\\b[ \\t]*(?:\\([^)]*\\))?(?:[ \\t]|[:=~–-]|is|about|around|roughly|approximately)*${N}`, 'i'));
  const na = Object.keys(a).length, nb = Object.keys(b).length;
  if (!na && !nb) return { items: [] };
  const same = na === nb && Object.keys(a).every((k) => b[k] && b[k].at === a[k].at);
  if (na === nb && !same) return { items: [], error: "Couldn't tell which number belongs to which label. Edit the text so each line reads like \"Protein: 45\"." };
  const [main, other] = na >= nb ? [a, b] : [b, a];
  const taken = new Set(Object.values(main).map((x) => x.at));
  for (const [k, x] of Object.entries(other)) if (!main[k] && !taken.has(x.at)) main[k] = x;
  const item = { name: 'Meal', kcal: main.kcal?.n || 0, p: main.p?.n || 0, c: main.c?.n || 0, f: main.f?.n || 0 };
  if (!(item.kcal || item.p || item.c || item.f)) return { items: [] };
  const missing = Object.keys(FIELDS).filter((k) => !main[k]).map((k) => ({ kcal: 'calories', p: 'protein', c: 'carbs', f: 'fat' }[k]));
  return { items: [item], note: missing.length ? `The reply did not give ${missing.join(' or ')}. Fill in what is missing before saving.` : '' };
}

// Turns Claude's reply about a food photo into meal items: {items, note, error}.
export function parseFood(text) {
  const j = extractJson(text);
  if (j) {
    const list = Array.isArray(j) ? j : Array.isArray(j.items) ? j.items : [j];
    const items = list.filter(isObj).map((i) => ({
      name: str(i.name ?? i.food).trim() || 'Meal',
      kcal: num(i.kcal ?? i.calories ?? i.cal),
      p: num(i.p ?? i.protein ?? i.protein_g),
      c: num(i.c ?? i.carbs ?? i.carbs_g),
      f: num(i.f ?? i.fat ?? i.fat_g),
    })).filter((i) => i.kcal || i.p || i.c || i.f);
    if (items.length) return { items, note: '' };
  }
  return parseProse(text);
}
