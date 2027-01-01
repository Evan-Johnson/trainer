// XP, levels, quests, weekly challenges and achievements.
import { today, addDays, weekStart, dstr, exKey, conv, validSet, OZ } from './store.js';

// Rank ladder: [level reached, rank]. Cadet at the bottom, the elite squad near the top.
export const RANKS = [[1, 'Cadet Recruit'], [3, 'Cadet'], [6, 'Top-Ten Graduate'], [9, 'Garrison Soldier'], [13, 'Scout'], [17, 'Veteran Scout'], [21, 'Team Leader'], [25, 'Squad Leader'], [30, 'Elite Squad'], [40, "Humanity's Strongest"]];
const need = (lvl) => 150 + 60 * (lvl - 1);

export const totalXp = (s) => s.xp.reduce((a, x) => a + x.amt, 0);
export const xpOn = (s, date) => s.xp.filter((x) => x.date === date).reduce((a, x) => a + x.amt, 0);

export function levelInfo(xp) {
  let lvl = 1, cur = Math.max(0, xp);
  while (cur >= need(lvl)) { cur -= need(lvl); lvl++; }
  const rank = RANKS.findLastIndex((r) => lvl >= r[0]);
  const nx = RANKS[rank + 1];
  return { lvl, cur, need: need(lvl), rank, title: RANKS[rank][1], next: nx ? { lvl: nx[0], title: nx[1] } : null };
}

const pending = []; // grants waiting to be shown as toasts
export const takePending = () => pending.splice(0);

// Ledger keys, indexed so that a lookup does not scan the whole history. Rebuilt whenever the ledger is replaced or resized.
let idx = { arr: null, len: -1, set: new Set() };
const keys = (s) => {
  if (idx.arr !== s.xp || idx.len !== s.xp.length) idx = { arr: s.xp, len: s.xp.length, set: new Set(s.xp.map((x) => x.key)) };
  return idx.set;
};
export const hasKey = (s, key) => keys(s).has(key);

// Idempotent: a key is only ever paid once. o: {silent, date, kind}
export function grant(s, key, amt, why, o = {}) {
  if (hasKey(s, key)) return false;
  s.xp.push({ ts: Date.now(), date: o.date || today(), amt, why, key });
  idx.set.add(key);
  idx.len = s.xp.length;
  if (!o.silent) pending.push({ amt, why, kind: o.kind, name: o.name });
  return true;
}

// Takes a grant back. `which` is one key, or a test run against every key.
export function revoke(s, which) {
  if (typeof which === 'string' && !hasKey(s, which)) return false;
  const gone = typeof which === 'function' ? which : (k) => k === which;
  const kept = s.xp.filter((x) => !gone(x.key));
  if (kept.length === s.xp.length) return false;
  s.xp = kept;
  return true;
}

// ---- stats ----
export const mealsOn = (s, d) => s.meals.filter((m) => m.date === d);
// Items saved together from one photo are one meal.
export const mealCount = (list) => new Set(list.map((m) => m.meal || m.id)).size;
export const totals = (s, d) => mealsOn(s, d).reduce((a, m) => ({ kcal: a.kcal + m.kcal, p: a.p + m.p, c: a.c + m.c, f: a.f + m.f }), { kcal: 0, p: 0, c: 0, f: 0 });
export const finished = (s) => s.sessions.filter((x) => x.end);
export const doneSets = (ses) => ses.entries.reduce((a, e) => a + e.sets.filter(validSet).length, 0);
// In the session's own unit (ses.u).
export const volume = (ses) => ses.entries.reduce((a, e) => a + e.sets.filter(validSet).reduce((b, x) => b + (+x.w || 0) * x.r, 0), 0);
const setsOn = (s, d) => s.sessions.filter((x) => x.date === d).reduce((a, x) => a + doneSets(x), 0);

// Days with a logged set, meal, weigh-in or recovery session count toward the streak.
export function streak(s) {
  const days = new Set();
  for (const x of s.sessions) if (doneSets(x)) days.add(x.date);
  for (const k of ['meals', 'weights', 'recovery']) for (const x of s[k]) days.add(x.date);
  let d = today(), n = 0;
  if (!days.has(d)) d = addDays(d, -1);
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}

// Number of distinct days with a sauna or cold plunge session, optionally limited to given days.
export const recDays = (s, type, days) => new Set(s.recovery.filter((r) => r.type === type && (!days || days.includes(r.date))).map((r) => r.date)).size;

export function weekDays(ws = weekStart()) { return Array.from({ length: 7 }, (_, i) => addDays(ws, i)); }

// ---- personal records ----
// Compared in kilograms so that lifts logged in either unit line up. Unweighted sets rank by reps, below any weighted set.
const score = (x, u) => (x.w > 0 ? conv(x.w, u, 'kg') * (1 + x.r / 30) : x.r * 0.01);

// Bests and PRs are worked out from the sets that are actually in the log, never stored separately, so correcting,
// unticking or discarding a set also corrects the record. The first session with a lift sets its baseline; after that
// a session earns at most one PR per lift, for its best set, if that beats every earlier session.
export function records(s) {
  const best = {}, prs = [];
  for (const ses of s.sessions) {
    const top = {};
    for (const e of ses.entries) for (const x of e.sets) {
      if (!validSet(x)) continue;
      const k = exKey(e.name), sc = score(x, ses.u);
      if (!top[k] || sc > top[k].score) top[k] = { score: sc, w: +x.w || 0, r: x.r, u: ses.u, date: ses.date, sid: ses.id, name: e.name };
    }
    for (const [k, t] of Object.entries(top)) {
      const b = best[k];
      if (b && t.score > b.score + 0.001) prs.push({ date: t.date, name: t.name, w: t.w, r: t.r, u: t.u, sid: t.sid, k });
      if (!b || t.score > b.score + 0.001) best[k] = t;
    }
  }
  return { best, prs };
}

// A lift levels up when every prescribed set reaches the top of its rep goal: "4 × 11-15" needs 4 ticked sets of 15 or more.
// Exercises added mid-workout, and goals with no number in them, have nothing to reach.
export function leveled(e) {
  const m = /^(\d+) × ([^@]*)/.exec(e.target || ''), top = +(m?.[2].match(/\d+/g)?.at(-1) || 0);
  return !!top && e.sets.filter((x) => validSet(x) && x.r >= top).length >= +m[1];
}

// Brings the ledger in line with the workout log: XP for sets, PRs and finished workouts exists exactly while the thing it paid for does.
function reconcile(s) {
  const { best, prs } = records(s);
  s.best = best;
  s.prs = prs;
  const due = new Map(); // key -> [amount, reason, options]
  for (const x of s.sessions) for (const e of x.entries) for (const y of e.sets) if (validSet(y)) due.set(`set:${x.id}:${y.id}`, [5, 'Set logged', { silent: true, date: x.date }]);
  for (const p of prs) due.set(`pr:${p.sid}:${p.k}`, [50, `Titan slain! PR: ${p.name} ${p.w ? p.w + '×' : ''}${p.r}`, { silent: p.sid !== s.active, date: p.date, kind: 'pr' }]);
  for (const x of s.sessions) for (const e of x.entries) if (leveled(e)) due.set(`lvl:${x.id}:${exKey(e.name)}`, [40, `${e.name} leveled up!`, { silent: x.id !== s.active, date: x.date, kind: 'lvl', name: e.name }]);
  const ended = new Set(s.sessions.filter((x) => x.end).map((x) => `wo:x:${x.id}:done`));
  revoke(s, (k) => (/^(set|pr|lvl):/.test(k) && !due.has(k)) || (k.startsWith('wo:x:') && !ended.has(k)));
  for (const [k, [amt, why, o]] of due) grant(s, k, amt, why, o);
}

// ---- house duties ----
const weekly = (c) => c.every === 'week';
// A completion only counts for the cadence it was ticked under, so changing a duty between daily and weekly
// starts it fresh and leaves the earlier completions, and their XP, as they were.
export const choreEntry = (s, c, d = today()) => s.choreLog.findLast((l) => l.id === c.id && l.every === c.every && (weekly(c) ? weekStart(l.date) === weekStart(d) : l.date === d));
export const choreDone = (s, c, d = today()) => !!choreEntry(s, c, d);
export const choreKey = (c, d = today()) => (weekly(c) ? `chore:w:${weekStart(d)}:${c.id}` : `chore:${d}:${c.id}`);
export const dailyChores = (s) => s.chores.filter((c) => !weekly(c));
export const weeklyChores = (s) => s.chores.filter(weekly);
// Past days report what was done at the time; today is measured against the current list.
export const choresDoneOn = (s, d) => (d < today() ? s.choreLog.filter((l) => l.date === d && l.every === 'day').length : dailyChores(s).filter((c) => choreDone(s, c, d)).length);
// True when every daily duty was done on that day. A past day keeps the result it had (its inspection grant),
// whatever duties have been added or removed since.
export const choresClear = (s, d = today()) => {
  if (d < today()) return hasKey(s, `chall:${d}`);
  const n = dailyChores(s).length;
  return n > 0 && choresDoneOn(s, d) === n;
};

// ---- water ----
export const waterOn = (s, d) => s.water.reduce((a, w) => (w.date === d ? a + w.ml : a), 0);
// The goal is met within a millilitre, so ounces that were converted and added up still land on it.
export const waterHit = (s, d) => s.settings.water > 0 && waterOn(s, d) >= s.settings.water - 1;
// A past day keeps the result it had (its grant), whatever the goal has been changed to since.
export const waterDay = (s, d) => (d < today() ? hasKey(s, `water:${d}`) : waterHit(s, d));
const waterDays = (s) => s.xp.filter((x) => x.key.startsWith('water:')).length;
export const settleWater = (s, d = today()) => (waterHit(s, d) ? grant(s, `water:${d}`, 20, 'Water goal reached', { date: d }) : revoke(s, `water:${d}`));

// ---- resolutions ----
export const resKept = (r) => r.n >= r.goal;
// XP for a resolution exists exactly while it is kept: undoing the count or deleting it takes the XP back.
function settleResolutions(s) {
  const kept = new Map(s.resolutions.filter(resKept).map((r) => [`res:${r.id}`, r]));
  revoke(s, (k) => k.startsWith('res:') && !kept.has(k));
  for (const [k, r] of kept) grant(s, k, 100, `Resolution kept: ${r.name}`, { kind: 'res', name: r.name });
}

// ---- daily quests ----
const hitProtein = (s, d) => s.targets.protein > 0 && mealsOn(s, d).length > 0 && totals(s, d).p >= s.targets.protein;
const QUESTS = {
  protein: { t: 'Hit your protein target', xp: 40, p: (s, d) => [s.targets.protein > 0 ? Math.round(totals(s, d).p) : 0, Math.max(1, s.targets.protein)], unit: 'g' },
  kcal: { t: 'Land within 10% of your calories', xp: 40, p: (s, d) => { const k = totals(s, d).kcal, t = s.targets.kcal; return [t > 0 && mealsOn(s, d).length && k >= t * 0.9 && k <= t * 1.1 ? 1 : 0, 1]; } },
  meals: { t: 'Log 3 meals', xp: 30, p: (s, d) => [mealCount(mealsOn(s, d)), 3] },
  workout: { t: 'Finish a workout', xp: 50, p: (s, d) => [finished(s).filter((x) => x.date === d).length, 1] },
  sets: { t: 'Log 12 sets', xp: 40, p: (s, d) => [setsOn(s, d), 12] },
  // Shown in the unit on screen. The count only reaches the goal when the goal is really met, so rounding never finishes it early.
  water: { t: 'Hit your water goal', xp: 30, unit: (s) => (s.profile.units === 'kg' ? ' ml' : ' oz'), p: (s, d) => { const k = s.profile.units === 'kg' ? 1 : OZ, g = Math.max(1, Math.round(s.settings.water / k)); return [waterHit(s, d) ? g : Math.min(g - 1, Math.round(waterOn(s, d) / k)), g]; } },
  weigh: { t: 'Log your bodyweight', xp: 20, p: (s, d) => [s.weights.some((w) => w.date === d) ? 1 : 0, 1] },
};

export function dailyQuests(s, d = today()) {
  const n = Number(d.replaceAll('-', ''));
  const ids = [['protein', 'kcal', 'protein'][n % 3], ['workout', 'sets'][n % 2], s.settings.water > 0 ? ['weigh', 'water', 'meals'][n % 3] : ['weigh', 'meals'][Math.floor(n / 2) % 2]]; // water joins the rotation while it has a goal
  return ids.map((id) => {
    const q = QUESTS[id];
    const [cur, goal] = q.p(s, d);
    const key = `q:${d}:${id}`;
    return { id, key, t: q.t, xp: q.xp, cur, goal, unit: typeof q.unit === 'function' ? q.unit(s) : q.unit || '', done: hasKey(s, key) || cur >= goal };
  });
}

// ---- weekly challenges ----
export function weeklyChallenges(s, ws = weekStart()) {
  const days = weekDays(ws);
  const defs = [
    { id: 'w4', t: 'Finish 4 workouts', xp: 200, cur: finished(s).filter((x) => days.includes(x.date)).length, goal: 4 },
    { id: 'p5', t: 'Hit protein on 5 days', xp: 200, cur: days.filter((d) => hitProtein(s, d)).length, goal: 5 },
    { id: 'pr', t: 'Slay a titan (set a PR)', xp: 150, cur: s.prs.filter((p) => days.includes(p.date)).length, goal: 1 },
    { id: 'log6', t: 'Log food on 6 days', xp: 150, cur: days.filter((d) => mealsOn(s, d).length).length, goal: 6 },
  ];
  const goalDays = (v) => Math.min(7, Math.max(0, Math.round(+v) || 0));
  const sg = goalDays(s.settings.sauna), pg = goalDays(s.settings.plunge);
  if (sg > 0) defs.push({ id: 'sauna', t: `Sauna on ${sg} day${sg > 1 ? 's' : ''}`, xp: 150, cur: recDays(s, 'sauna', days), goal: sg });
  if (dailyChores(s).length) defs.push({ id: 'ch5', t: 'Clear every daily duty on 5 days', xp: 150, cur: days.filter((d) => choresClear(s, d)).length, goal: 5 });
  if (s.settings.water > 0) defs.push({ id: 'wa5', t: 'Hit your water goal on 5 days', xp: 150, cur: days.filter((d) => waterDay(s, d)).length, goal: 5 });
  if (pg > 0) defs.push({ id: 'plunge', t: `Cold plunge on ${pg} day${pg > 1 ? 's' : ''}`, xp: 150, cur: recDays(s, 'plunge', days), goal: pg });
  return defs.map((c) => ({ ...c, key: `w:${ws}:${c.id}`, done: hasKey(s, `w:${ws}:${c.id}`) || c.cur >= c.goal }));
}

// ---- achievements ----
// Counted in pounds whatever unit is displayed, so the thresholds mean the same thing after a unit switch.
const totalVolume = (s) => s.sessions.reduce((a, x) => a + conv(volume(x), x.u, 'lb'), 0);
export const ACHIEVEMENTS = [
  { id: 'first', icon: 'flag', t: 'Enlisted', d: 'Finish your first workout', test: (s) => finished(s).length >= 1 },
  { id: 'w10', icon: '10', t: 'Basic Training', d: 'Finish 10 workouts', test: (s) => finished(s).length >= 10 },
  { id: 'w50', icon: '50', t: 'Seasoned Soldier', d: 'Finish 50 workouts', test: (s) => finished(s).length >= 50 },
  { id: 'w100', icon: '100', t: 'Hundred Expeditions', d: 'Finish 100 workouts', test: (s) => finished(s).length >= 100 },
  { id: 's7', icon: 'flame', t: 'Holding the Wall', d: '7-day streak', test: (s) => streak(s) >= 7 },
  { id: 's30', icon: 'shield', t: 'Beyond the Walls', d: '30-day streak', test: (s) => streak(s) >= 30 },
  { id: 'pr1', icon: 'trend', t: 'First Kill', d: 'Slay your first titan (set a PR)', test: (s) => s.prs.length >= 1 },
  { id: 'pr10', icon: 'sword', t: 'Titan Slayer', d: 'Slay 10 titans (10 PRs)', test: (s) => s.prs.length >= 10 },
  { id: 'v100', icon: 'dumbbell', t: 'Boulder Carrier', d: 'Lift 100,000 lb total', test: (s) => totalVolume(s) >= 1e5 },
  { id: 'v1m', icon: 'mountain', t: 'Gate Sealer', d: 'Lift 1,000,000 lb total', test: (s) => totalVolume(s) >= 1e6 },
  { id: 'm50', icon: 'fork', t: 'Rations Officer', d: 'Log 50 meals', test: (s) => mealCount(s.meals) >= 50 },
  { id: 'p7', icon: 'target', t: 'Well Supplied', d: 'Hit protein 7 days running', test: (s) => { for (let i = 0; i < 7; i++) if (!hitProtein(s, addDays(today(), -i))) return false; return true; } },
  { id: 'sa1', icon: 'steam', t: 'First Steam', d: 'Log your first sauna', test: (s) => recDays(s, 'sauna') >= 1 },
  { id: 'sa10', icon: 'flame', t: 'Furnace Veteran', d: 'Sauna on 10 days', test: (s) => recDays(s, 'sauna') >= 10 },
  { id: 'sa50', icon: 'thermo', t: 'Forged in Heat', d: 'Sauna on 50 days', test: (s) => recDays(s, 'sauna') >= 50 },
  { id: 'cp1', icon: 'snow', t: 'Ice Breaker', d: 'Log your first cold plunge', test: (s) => recDays(s, 'plunge') >= 1 },
  { id: 'cp10', icon: 'snow', t: 'Frozen Resolve', d: 'Cold plunge on 10 days', test: (s) => recDays(s, 'plunge') >= 10 },
  { id: 'cp50', icon: 'gem', t: 'Crystal Hardened', d: 'Cold plunge on 50 days', test: (s) => recDays(s, 'plunge') >= 50 },
  { id: 'fi', icon: 'half', t: 'Fire and Ice', d: 'Sauna and cold plunge on the same day', test: (s) => s.recovery.some((a) => a.type === 'sauna' && s.recovery.some((b) => b.type === 'plunge' && b.date === a.date)) },
  { id: 'wa1', icon: 'drop', t: 'Full Canteen', d: 'Reach your water goal for the first time', test: (s) => waterDays(s) >= 1 },
  { id: 'wa7', icon: 'drop', t: 'Steady Supply', d: 'Reach your water goal 7 days running', test: (s) => { for (let i = 0; i < 7; i++) if (!waterDay(s, addDays(today(), -i))) return false; return true; } },
  { id: 'wa30', icon: '30', t: 'Deep Well', d: 'Reach your water goal on 30 days', test: (s) => waterDays(s) >= 30 },
  { id: 'ch1', icon: 'home', t: 'Barracks Duty', d: 'Complete your first house duty', test: (s) => s.choreLog.length >= 1 },
  { id: 'ch50', icon: 'sparkle', t: 'Spotless', d: 'Complete 50 house duties', test: (s) => s.choreLog.length >= 50 },
  { id: 'ch7', icon: 'medal', t: 'Inspection Ready', d: 'Clear every daily duty 7 days running', test: (s) => { for (let i = 0; i < 7; i++) if (!choresClear(s, addDays(today(), -i))) return false; return true; } },
  { id: 'l10', icon: 'sword', t: 'Elite Squad', d: 'Reach the Elite Squad (level 30)', test: (s) => levelInfo(totalXp(s)).lvl >= 30 },
];

// Settles rewards against the log. Called after every change.
// Anything belonging to the current period stays provisional: today's orders and inspection bonus, this week's
// missions and badges unlocked today are paid when their condition is met and taken back if an undo, a correction
// or a discarded workout means it no longer is. Once the day or week has passed, what was earned is permanent.
export function evaluate(s) {
  const d = today();
  reconcile(s);
  const settle = (ok, key, amt, why) => (ok ? grant(s, key, amt, why) : revoke(s, key));
  settleWater(s, d); // first, so the mission and badges that count water days see today
  const qs = dailyQuests(s, d);
  for (const q of qs) settle(q.cur >= q.goal, q.key, q.xp, `Order: ${q.t}`);
  settle(qs.every((q) => hasKey(s, q.key)), `qall:${d}`, 50, 'All daily orders complete');
  settle(choresClear(s, d), `chall:${d}`, 30, 'Inspection passed: all daily duties done');
  settleResolutions(s);
  for (const c of weeklyChallenges(s)) settle(c.cur >= c.goal, c.key, c.xp, `Mission: ${c.t}`);
  for (const a of ACHIEVEMENTS) {
    if (s.ach[a.id] && dstr(new Date(s.ach[a.id])) !== d) continue; // earned on an earlier day: permanent
    const ok = a.test(s);
    if (!s.ach[a.id] && ok) {
      s.ach[a.id] = Date.now();
      grant(s, `a:${a.id}`, 100, `${a.t} unlocked`);
    } else if (s.ach[a.id] && !ok) {
      delete s.ach[a.id];
      revoke(s, `a:${a.id}`);
    }
  }
}
