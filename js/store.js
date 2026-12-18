// State, persistence and date helpers. Everything lives in localStorage on the phone.
const KEY = 'ept.state.v1';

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

const ex = (name, sets, reps, weight) => ({ id: uid(), name, sets, reps, weight });

export function defaults() {
  return {
    v: 1,
    sample: true, // true until a real program is imported or edited
    profile: { name: 'Evan', units: 'lb' },
    settings: { rest: 90, sauna: 3, plunge: 3 }, // sauna/plunge: weekly goal in days
    targets: { kcal: 2400, protein: 180, carbs: 240, fat: 75 },
    program: {
      name: 'Sample Upper / Lower',
      days: [
        { id: uid(), name: 'Upper A', exercises: [ex('Bench Press', 3, '6-8', 135), ex('Barbell Row', 3, '8-10', 115), ex('Overhead Press', 3, '8-10', 75), ex('Lat Pulldown', 3, '10-12', 100), ex('Dumbbell Curl', 2, '10-12', 25)] },
        { id: uid(), name: 'Lower A', exercises: [ex('Back Squat', 3, '6-8', 155), ex('Romanian Deadlift', 3, '8-10', 135), ex('Leg Press', 3, '10-12', 230), ex('Calf Raise', 3, '12-15', 90)] },
        { id: uid(), name: 'Upper B', exercises: [ex('Incline Dumbbell Press', 3, '8-10', 50), ex('Pull-Up', 3, '6-10', 0), ex('Seated Cable Row', 3, '10-12', 100), ex('Lateral Raise', 3, '12-15', 15), ex('Triceps Pushdown', 2, '10-12', 50)] },
        { id: uid(), name: 'Lower B', exercises: [ex('Deadlift', 3, '4-6', 205), ex('Bulgarian Split Squat', 3, '8-10', 35), ex('Leg Curl', 3, '10-12', 80), ex('Plank (seconds)', 3, '45', 0)] },
      ],
    },
    sessions: [], // {id,date,dayId,dayName,start,end,entries:[{name,target,sets:[{w,r,done,ts}]}]}
    active: null, // id of the session in progress
    meals: [], // {id,date,ts,name,kcal,p,c,f,src}
    weights: [], // {date,w}
    recovery: [], // {id,date,type:'sauna'|'plunge',min}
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
    choreLog: [], // {date,id,name,xp}
    best: {}, // exercise key -> {score,w,r,date,sid}
    prs: [], // {date,name,w,r}
    xp: [], // ledger: {ts,date,amt,why,key}
    ach: {}, // achievement id -> ts
  };
}

export function load() {
  const d = defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const s = JSON.parse(raw);
    return { ...d, ...s, profile: { ...d.profile, ...s.profile }, settings: { ...d.settings, ...s.settings }, targets: { ...d.targets, ...s.targets } };
  } catch {
    return d;
  }
}

export function save(s) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

// Builds a program object from loosely shaped JSON (as Claude would write it).
export function normalizeProgram(j) {
  const days = (j.days || j.program?.days || []).map((d) => ({
    id: uid(),
    name: String(d.name || d.day || 'Day'),
    exercises: (d.exercises || []).map((e) => ({
      id: uid(),
      name: String(e.name || e.exercise || 'Exercise'),
      sets: Math.max(1, parseInt(e.sets) || 3),
      reps: String(e.reps ?? '8-10'),
      weight: parseFloat(e.weight ?? e.load ?? 0) || 0,
    })),
  })).filter((d) => d.exercises.length);
  if (!days.length) throw new Error('No training days found in that text.');
  return { name: String(j.name || j.program?.name || 'My Program'), days };
}

// Pulls the first JSON object or array out of a chat reply.
export function extractJson(text) {
  const t = String(text).replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
  const m = t.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

const num = (v) => Math.max(0, Math.round(parseFloat(v) || 0));

// Turns Claude's reply about a food photo into meal items.
export function parseFood(text) {
  const j = extractJson(text);
  if (j) {
    const items = Array.isArray(j) ? j : Array.isArray(j.items) ? j.items : [j];
    const out = items.map((i) => ({
      name: String(i.name || i.food || 'Meal'),
      kcal: num(i.kcal ?? i.calories ?? i.cal),
      p: num(i.p ?? i.protein ?? i.protein_g),
      c: num(i.c ?? i.carbs ?? i.carbs_g),
      f: num(i.f ?? i.fat ?? i.fat_g),
    })).filter((i) => i.kcal || i.p || i.c || i.f);
    if (out.length) return out;
  }
  // Fallback: a plain-language reply such as "650 calories, 45g protein, 60g carbs, 20g fat".
  const grab = (res) => { for (const re of res) { const m = String(text).match(re); if (m) return num(m[1]); } return 0; };
  const item = {
    name: 'Meal',
    kcal: grab([/(\d[\d,.]*)\s*(?:kcal|calories|cal)\b/i, /calories\D{0,12}(\d[\d,.]*)/i]),
    p: grab([/(\d[\d.]*)\s*g?\s*(?:of\s+)?protein/i, /protein\D{0,12}(\d[\d.]*)/i]),
    c: grab([/(\d[\d.]*)\s*g?\s*(?:of\s+)?carb/i, /carb\w*\D{0,12}(\d[\d.]*)/i]),
    f: grab([/(\d[\d.]*)\s*g?\s*(?:of\s+)?fat/i, /fat\D{0,12}(\d[\d.]*)/i]),
  };
  return item.kcal || item.p ? [item] : [];
}
