// XP, levels, quests, weekly challenges and achievements.
import { today, addDays, weekStart } from './store.js';

// Rank ladder: [level reached, rank]. Cadet at the bottom, the elite squad near the top.
export const RANKS = [[1, 'Cadet Recruit'], [3, 'Cadet'], [6, 'Top-Ten Graduate'], [9, 'Garrison Soldier'], [13, 'Scout'], [17, 'Veteran Scout'], [21, 'Team Leader'], [25, 'Squad Leader'], [30, 'Elite Squad'], [40, "Humanity's Strongest"]];
const need = (lvl) => 150 + 60 * (lvl - 1);

export const totalXp = (s) => s.xp.reduce((a, x) => a + x.amt, 0);
export const xpOn = (s, date) => s.xp.filter((x) => x.date === date).reduce((a, x) => a + x.amt, 0);

export function levelInfo(xp) {
  let lvl = 1, cur = xp;
  while (cur >= need(lvl)) { cur -= need(lvl); lvl++; }
  const rank = RANKS.findLastIndex((r) => lvl >= r[0]);
  const nx = RANKS[rank + 1];
  return { lvl, cur, need: need(lvl), rank, title: RANKS[rank][1], next: nx ? { lvl: nx[0], title: nx[1] } : null };
}

const pending = []; // grants waiting to be shown as toasts
export const takePending = () => pending.splice(0);
export const hasKey = (s, key) => s.xp.some((x) => x.key === key);

// Idempotent: a key is only ever paid once.
export function grant(s, key, amt, why, silent = false) {
  if (hasKey(s, key)) return false;
  s.xp.push({ ts: Date.now(), date: today(), amt, why, key });
  if (!silent) pending.push({ amt, why });
  return true;
}

// ---- stats ----
export const mealsOn = (s, d) => s.meals.filter((m) => m.date === d);
export const totals = (s, d) => mealsOn(s, d).reduce((a, m) => ({ kcal: a.kcal + m.kcal, p: a.p + m.p, c: a.c + m.c, f: a.f + m.f }), { kcal: 0, p: 0, c: 0, f: 0 });
export const finished = (s) => s.sessions.filter((x) => x.end);
export const doneSets = (ses) => ses.entries.reduce((a, e) => a + e.sets.filter((x) => x.done).length, 0);
export const volume = (ses) => ses.entries.reduce((a, e) => a + e.sets.filter((x) => x.done).reduce((b, x) => b + (x.w || 0) * (x.r || 0), 0), 0);
const setsOn = (s, d) => s.sessions.filter((x) => x.date === d).reduce((a, x) => a + doneSets(x), 0);
const dayActive = (s, d) => s.sessions.some((x) => x.date === d && doneSets(x)) || s.meals.some((m) => m.date === d) || s.weights.some((w) => w.date === d) || s.recovery.some((r) => r.date === d);

export function streak(s) {
  let d = today(), n = 0;
  if (!dayActive(s, d)) d = addDays(d, -1);
  while (dayActive(s, d)) { n++; d = addDays(d, -1); }
  return n;
}

// Number of distinct days with a sauna or cold plunge session, optionally limited to given days.
export const recDays = (s, type, days) => new Set(s.recovery.filter((r) => r.type === type && (!days || days.includes(r.date))).map((r) => r.date)).size;

export function weekDays(ws = weekStart()) { return Array.from({ length: 7 }, (_, i) => addDays(ws, i)); }

// ---- house duties ----
const weekly = (c) => c.every === 'week';
export const choreDone = (s, c, d = today()) => s.choreLog.some((l) => l.id === c.id && (weekly(c) ? weekStart(l.date) === weekStart(d) : l.date === d));
export const choreKey = (c, d = today()) => `chore:${weekly(c) ? weekStart(d) : d}:${c.id}`;
export const dailyChores = (s) => s.chores.filter((c) => !weekly(c));
export const weeklyChores = (s) => s.chores.filter(weekly);
export const choresDoneOn = (s, d) => dailyChores(s).filter((c) => choreDone(s, c, d)).length;
// True when every daily duty was done on that day.
export const choresClear = (s, d = today()) => { const n = dailyChores(s).length; return n > 0 && choresDoneOn(s, d) === n; };

// ---- daily quests ----
const QUESTS = {
  protein: { t: 'Hit your protein target', xp: 40, p: (s, d) => [Math.round(totals(s, d).p), s.targets.protein], unit: 'g' },
  kcal: { t: 'Land within 10% of your calories', xp: 40, p: (s, d) => { const k = totals(s, d).kcal, t = s.targets.kcal; return [k >= t * 0.9 && k <= t * 1.1 ? 1 : 0, 1]; } },
  meals: { t: 'Log 3 meals', xp: 30, p: (s, d) => [mealsOn(s, d).length, 3] },
  workout: { t: 'Finish a workout', xp: 50, p: (s, d) => [finished(s).filter((x) => x.date === d).length, 1] },
  sets: { t: 'Log 12 sets', xp: 40, p: (s, d) => [setsOn(s, d), 12] },
  weigh: { t: 'Log your bodyweight', xp: 20, p: (s, d) => [s.weights.some((w) => w.date === d) ? 1 : 0, 1] },
};

export function dailyQuests(s, d = today()) {
  const n = Number(d.replaceAll('-', ''));
  const ids = [['protein', 'kcal', 'protein'][n % 3], ['workout', 'sets'][n % 2], ['weigh', 'meals'][Math.floor(n / 2) % 2]];
  return ids.map((id) => {
    const q = QUESTS[id];
    const [cur, goal] = q.p(s, d);
    const key = `q:${d}:${id}`;
    return { id, key, t: q.t, xp: q.xp, cur, goal, unit: q.unit || '', done: hasKey(s, key) || cur >= goal };
  });
}

// ---- weekly challenges ----
export function weeklyChallenges(s, ws = weekStart()) {
  const days = weekDays(ws);
  const defs = [
    { id: 'w4', t: 'Finish 4 workouts', xp: 200, cur: finished(s).filter((x) => days.includes(x.date)).length, goal: 4 },
    { id: 'p5', t: 'Hit protein on 5 days', xp: 200, cur: days.filter((d) => totals(s, d).p >= s.targets.protein).length, goal: 5 },
    { id: 'pr', t: 'Slay a titan (set a PR)', xp: 150, cur: s.prs.filter((p) => days.includes(p.date)).length, goal: 1 },
    { id: 'log6', t: 'Log food on 6 days', xp: 150, cur: days.filter((d) => mealsOn(s, d).length).length, goal: 6 },
  ];
  const sg = Math.round(+s.settings.sauna) || 0, pg = Math.round(+s.settings.plunge) || 0;
  if (sg > 0) defs.push({ id: 'sauna', t: `Sauna on ${sg} day${sg > 1 ? 's' : ''}`, xp: 150, cur: recDays(s, 'sauna', days), goal: sg });
  if (dailyChores(s).length) defs.push({ id: 'ch5', t: 'Clear every daily duty on 5 days', xp: 150, cur: days.filter((d) => choresClear(s, d)).length, goal: 5 });
  if (pg > 0) defs.push({ id: 'plunge', t: `Cold plunge on ${pg} day${pg > 1 ? 's' : ''}`, xp: 150, cur: recDays(s, 'plunge', days), goal: pg });
  return defs.map((c) => ({ ...c, key: `w:${ws}:${c.id}`, done: hasKey(s, `w:${ws}:${c.id}`) || c.cur >= c.goal }));
}

// ---- achievements ----
const totalVolume = (s) => s.sessions.reduce((a, x) => a + volume(x), 0);
export const ACHIEVEMENTS = [
  { id: 'first', icon: '🏁', t: 'Enlisted', d: 'Finish your first workout', test: (s) => finished(s).length >= 1 },
  { id: 'w10', icon: '🔟', t: 'Basic Training', d: 'Finish 10 workouts', test: (s) => finished(s).length >= 10 },
  { id: 'w50', icon: '🏋️', t: 'Seasoned Soldier', d: 'Finish 50 workouts', test: (s) => finished(s).length >= 50 },
  { id: 'w100', icon: '💯', t: 'Hundred Expeditions', d: 'Finish 100 workouts', test: (s) => finished(s).length >= 100 },
  { id: 's7', icon: '🔥', t: 'Holding the Wall', d: '7-day streak', test: (s) => streak(s) >= 7 },
  { id: 's30', icon: '🌋', t: 'Beyond the Walls', d: '30-day streak', test: (s) => streak(s) >= 30 },
  { id: 'pr1', icon: '📈', t: 'First Kill', d: 'Slay your first titan (set a PR)', test: (s) => s.prs.length >= 1 },
  { id: 'pr10', icon: '🚀', t: 'Titan Slayer', d: 'Slay 10 titans (10 PRs)', test: (s) => s.prs.length >= 10 },
  { id: 'v100', icon: '🪨', t: 'Boulder Carrier', d: 'Lift 100,000 total', test: (s) => totalVolume(s) >= 1e5 },
  { id: 'v1m', icon: '🏔️', t: 'Gate Sealer', d: 'Lift 1,000,000 total', test: (s) => totalVolume(s) >= 1e6 },
  { id: 'm50', icon: '🍽️', t: 'Rations Officer', d: 'Log 50 meals', test: (s) => s.meals.length >= 50 },
  { id: 'p7', icon: '🥩', t: 'Well Supplied', d: 'Hit protein 7 days running', test: (s) => { for (let i = 0; i < 7; i++) if (totals(s, addDays(today(), -i)).p < s.targets.protein) return false; return true; } },
  { id: 'sa1', icon: '♨️', t: 'First Steam', d: 'Log your first sauna', test: (s) => recDays(s, 'sauna') >= 1 },
  { id: 'sa10', icon: '🔥', t: 'Furnace Veteran', d: 'Sauna on 10 days', test: (s) => recDays(s, 'sauna') >= 10 },
  { id: 'sa50', icon: '🌡️', t: 'Forged in Heat', d: 'Sauna on 50 days', test: (s) => recDays(s, 'sauna') >= 50 },
  { id: 'cp1', icon: '🧊', t: 'Ice Breaker', d: 'Log your first cold plunge', test: (s) => recDays(s, 'plunge') >= 1 },
  { id: 'cp10', icon: '❄️', t: 'Frozen Resolve', d: 'Cold plunge on 10 days', test: (s) => recDays(s, 'plunge') >= 10 },
  { id: 'cp50', icon: '💎', t: 'Crystal Hardened', d: 'Cold plunge on 50 days', test: (s) => recDays(s, 'plunge') >= 50 },
  { id: 'fi', icon: '☯️', t: 'Fire and Ice', d: 'Sauna and cold plunge on the same day', test: (s) => s.recovery.some((a) => a.type === 'sauna' && s.recovery.some((b) => b.type === 'plunge' && b.date === a.date)) },
  { id: 'ch1', icon: '🧹', t: 'Barracks Duty', d: 'Complete your first house duty', test: (s) => s.choreLog.length >= 1 },
  { id: 'ch50', icon: '🧽', t: 'Spotless', d: 'Complete 50 house duties', test: (s) => s.choreLog.length >= 50 },
  { id: 'ch7', icon: '🎖️', t: 'Inspection Ready', d: 'Clear every daily duty 7 days running', test: (s) => { for (let i = 0; i < 7; i++) if (!choresClear(s, addDays(today(), -i))) return false; return true; } },
  { id: 'l10', icon: '🗡️', t: 'Elite Squad', d: 'Reach the Elite Squad (level 30)', test: (s) => levelInfo(totalXp(s)).lvl >= 30 },
];

// Pays out anything newly completed. Called after every change.
export function evaluate(s) {
  const d = today();
  const qs = dailyQuests(s, d);
  for (const q of qs) if (q.cur >= q.goal) grant(s, q.key, q.xp, `Order: ${q.t}`);
  if (qs.every((q) => hasKey(s, q.key))) grant(s, `qall:${d}`, 50, 'All daily orders complete');
  if (choresClear(s, d)) grant(s, `chall:${d}`, 30, 'Inspection passed: all daily duties done');
  for (const c of weeklyChallenges(s)) if (c.cur >= c.goal) grant(s, c.key, c.xp, `Mission: ${c.t}`);
  for (const a of ACHIEVEMENTS) {
    if (!s.ach[a.id] && a.test(s)) {
      s.ach[a.id] = Date.now();
      grant(s, `a:${a.id}`, 100, `${a.icon} ${a.t} unlocked`);
    }
  }
}
