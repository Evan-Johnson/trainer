import { load, save, changedElsewhere, foreignWrite, stash, stashed, dropStash, normalizeState, defaults, uid, today, addDays, prettyDate, normalizeProgram, extractJson, parseFood, exKey, conv, validSet, MAX_SETS, OZ } from './store.js';
import { levelInfo, totalXp, xpOn, grant, revoke, takePending, evaluate, dailyQuests, weeklyChallenges, ACHIEVEMENTS, RANKS, recDays, weekDays, choreDone, choreEntry, choreKey, dailyChores, weeklyChores, choresDoneOn, choresClear, streak, totals, mealsOn, finished, doneSets, volume, leveled, waterOn, settleWater, resKept } from './game.js';

const boot = load();
let S = boot.state;
let tab = 'home';
const ui = {
  foodDate: null, // null follows today; a date means the user is deliberately looking at an earlier day
  sheet: null, shown: null, invoker: null, keepFocus: true,
  chartEx: null, progText: '',
  day: today(), li: levelInfo(totalXp(S)),
  unsaved: false, // the last write failed: memory is ahead of storage
  recovery: boot.status === 'corrupt' || boot.status === 'blocked' ? { why: boot.status, raw: boot.raw } : null, // saved data exists but cannot be used: never save over it
  stale: false, // the screen should be redrawn once the user is not in the middle of something
  reload: false, // a new app version is ready
};

const $ = (q, r = document) => r.querySelector(q);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Math.round(n).toLocaleString();
const U = () => S.profile.units;
const VERSION = '1.14';

const FOOD_PROMPT = 'Estimate the calories and macros for the food in this photo. Reply with ONLY a JSON code block and no other text, in exactly this shape: {"items":[{"name":"Grilled chicken breast (6 oz)","kcal":280,"p":52,"c":0,"f":6}]} Use one item per distinct food. All numbers are whole numbers; p, c and f are grams of protein, carbs and fat. If a portion size is unclear, make your best estimate.';
const PROJECT_RULE = 'Standing rule for food photos: whenever I send a photo of food or a menu item with no other question, estimate its calories and macros and reply with ONLY a JSON code block in exactly this shape, so I can paste it into my tracker app: {"items":[{"name":"Grilled chicken breast (6 oz)","kcal":280,"p":52,"c":0,"f":6}]} Use one item per distinct food, whole numbers, with p, c and f in grams.';
// How a ticked set did against the bottom of its rep goal ("3 × 11-15" -> 11): under it is 'short', more than 3 under is 'miss'.
const shortBy = (e, x) => { const low = +(/×\s*(\d+)/.exec(e.target || '')?.[1] || 0); return !low || x.r >= low ? '' : x.r < low - 3 ? 'miss' : 'short'; };
// Line icons, drawn in the text colour. The app uses these instead of emoji.
const ICONS = {
  check: '<path d="M20 6 9 17l-5-5"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', pencil: '<path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>',
  star: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>', diamond: '<path d="M12 3l9 9-9 9-9-9z"/>',
  up: '<path d="M17 11l-5-5-5 5M17 18l-5-5-5 5"/>', drop: '<path d="M12 2.7s6 6.3 6 11.3a6 6 0 0 1-12 0c0-5 6-11.3 6-11.3z"/>',
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7"/>',
  dumbbell: '<path d="M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12"/>', trend: '<path d="M22 7l-8.5 8.5-5-5L2 17M16 7h6v6"/>', mountain: '<path d="M8 3l4 8 5-5 5 15H2z"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>', thermo: '<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0z"/>',
  snow: '<path d="M2 12h20M12 2v20M20 16l-4-4 4-4M4 8l4 4-4 4M16 4l-4 4-4-4M8 20l4-4 4 4"/>', gem: '<path d="M6 3h12l4 6-10 13L2 9zM2 9h20"/>',
  steam: '<path d="M7 3c-1.5 2 1.5 3.5 0 6s1.5 3.5 0 6M12 3c-1.5 2 1.5 3.5 0 6s1.5 3.5 0 6M17 3c-1.5 2 1.5 3.5 0 6s1.5 3.5 0 6M4 20h16"/>',
  half: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>', home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM9 21v-7h6v7"/>',
  sparkle: '<path d="M12 3l1.9 5.6a2 2 0 0 0 1.3 1.3L21 12l-5.8 2.1a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.6a2 2 0 0 0-1.3-1.3L3 12l5.8-2.1a2 2 0 0 0 1.3-1.3z"/>',
  medal: '<circle cx="12" cy="15" r="6"/><path d="M8.5 9.5 5 3h5l2 4M15.5 9.5 19 3h-5l-2 4"/>', sword: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>', fork: '<path d="M3 2v7a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2V2M6 2v20M21 15V2a5 5 0 0 0-5 5v6a2 2 0 0 0 2 2zM21 15v7"/>',
};
const ic = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
const badgeIcon = (n) => (ICONS[n] ? ic(n) : `<span class="b-num">${esc(n)}</span>`); // milestone badges show their number
const PROGRAM_PROMPT = 'Write out my current training program with my current working weights as ONLY a JSON code block and no other text, in exactly this shape: {"name":"Program name","units":"lb","targets":{"kcal":2400,"protein":180,"carbs":240,"fat":75},"bodyweight":185,"days":[{"name":"Push","exercises":[{"name":"Bench Press","sets":3,"reps":"6-8","weight":185}]}]} Include every training day and every exercise. "units" is "lb" or "kg" and applies to every weight and to bodyweight. "weight" is the load I am currently using (0 for bodyweight moves). "targets" are my current daily calorie and macro targets, and "bodyweight" is my latest weigh-in.';

// ---------- helpers ----------
const activeSession = () => S.sessions.find((x) => x.id === S.active && !x.end) || null;
const REC = { sauna: { icon: 'steam', label: 'Sauna', min: 15 }, plunge: { icon: 'snow', label: 'Cold plunge', min: 3 } };
const recToday = (k) => S.recovery.find((r) => r.type === k && r.date === today());
const foodDate = () => (ui.foodDate && ui.foodDate < today() ? ui.foodDate : today());
// "Days since" counters: the day a counter last reset (a workout counter follows the log), and whole days from then to today.
const sinceDate = (c) => (c.auto === 'workout' ? finished(S).reduce((m, x) => (x.date > m ? x.date : m), '') || null : c.date);
const sinceDays = (c) => { const d = sinceDate(c); return d ? Math.max(0, Math.round((new Date(today() + 'T12:00:00') - new Date(d + 'T12:00:00')) / 864e5)) : null; };
const sinceNum = (c) => { const n = sinceDays(c); return `<b>${n == null ? '–' : fmt(n)}</b><span>${n == null ? 'not yet' : n === 1 ? 'day' : 'days'}</span>`; };
// A counter's colour: a good one starts green and drifts through yellow to red as the days pile up; a bad one runs the other way.
const SINCE_SPAN = { good: 14, bad: 30 }, SLIP_XP = 20; // days for the full colour change; XP lost when a bad counter is reset
const sinceHue = (c) => { const n = sinceDays(c); if (n == null) return ''; const t = Math.min(1, n / SINCE_SPAN[c.kind === 'bad' ? 'bad' : 'good']); return ` hue" style="--h:${Math.round(120 * (c.kind === 'bad' ? t : 1 - t))}`; };
const SLIPS = ['Day zero. Every long streak starts here.', 'One slip is not the whole story. Back at it.', 'Counter reset. You have beaten this before: go again.', 'Noted, soldier. Tomorrow is day one.', 'A setback, not a defeat. Start the count again.'];
const canUndo = (c) => c.date === today() && 'prev' in c;
// Water: kept in ml, shown and entered in oz (with lb) or ml (with kg).
const WU = () => (U() === 'kg' ? 'ml' : 'oz');
const toMl = (v) => (WU() === 'oz' ? v * OZ : v);
const wnum = (ml) => Math.round(WU() === 'oz' ? ml / OZ : ml);
const WQUICK = { oz: [8, 16, 24], ml: [250, 500, 750] };
// Resolutions: whole days from today to a date, and the year a new one belongs to (in December, the coming year).
const daysTo = (d) => Math.round((new Date(d + 'T12:00:00') - new Date(today() + 'T12:00:00')) / 864e5);
const thisYear = () => +today().slice(0, 4);
const resYear = () => thisYear() + (today().slice(5, 7) === '12' ? 1 : 0);
const yearNote = (y) => { const n = daysTo(`${y}-01-01`); return n > 0 ? (n === 1 ? 'Starts tomorrow' : `Starts in ${n} days`) : y < thisYear() ? 'Year closed' : `${daysTo(`${y}-12-31`)} days left`; };
const typing = () => !!document.activeElement?.matches?.('input, textarea, select');

// A weight as shown in another unit (one decimal), and as pre-filled into a set (nearest half).
const wt = (v, from, to = U()) => (v === '' || v == null ? '' : from === to ? v : Math.round(conv(v, from, to) * 10) / 10);
const pre = (v, from, to) => (v === '' || v == null ? '' : from === to ? v : Math.round(conv(v, from, to) * 2) / 2);

function nextDay() {
  const days = S.program.days;
  const last = finished(S).at(-1);
  const i = last ? days.findIndex((d) => d.id === last.dayId) : -1;
  return days[(i + 1) % days.length] || null;
}

// The most recent logged entry for a lift, preferring the same training day: {e, ses}.
function lastEntry(name, notId, dayId) {
  const k = exKey(name);
  let any = null;
  for (let i = S.sessions.length - 1; i >= 0; i--) {
    const ses = S.sessions[i];
    if (ses.id === notId) continue;
    const e = ses.entries.find((x) => exKey(x.name) === k && x.sets.some(validSet));
    if (!e) continue;
    if (!dayId || ses.dayId === dayId) return { e, ses };
    any ||= { e, ses };
  }
  return any;
}

function toast(msg, cls = '', ms = 3200) {
  const el = document.createElement('div');
  el.className = 'toast ' + cls;
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), ms);
}

// ---------- saving ----------
// Every write goes through persist(). A tab never saves over data it has not seen: it checks for another tab's
// changes before each action (refresh) and again here.
let saveTimer = 0;
const OTHER_TAB = 'Updated with changes made in another tab. Check and try again.';

function adopt() {
  const r = load();
  S = r.state;
  if (r.status === 'corrupt' || r.status === 'blocked') { ui.recovery = { why: r.status, raw: r.raw }; openSheet(null); }
  ui.li = levelInfo(totalXp(S));
}
function refresh() {
  if (ui.recovery || ui.unsaved || !changedElsewhere()) return false;
  adopt();
  return true;
}
function persist() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  if (ui.recovery) return;
  if (!ui.unsaved && changedElsewhere()) { // should not happen, since every action refreshes first
    adopt();
    takePending();
    toast('Another tab changed your log, so that last change was not saved. Try it again.');
    return;
  }
  const ok = save(S);
  if (ok === ui.unsaved) { ui.unsaved = !ok; showWarn(); }
}
const saveSoon = () => { if (!saveTimer) saveTimer = setTimeout(persist, 400); }; // typing: do not serialize the whole log on every key
const flush = () => { if (saveTimer) persist(); };

function showWarn() {
  let el = $('#warn');
  if (!el) { el = document.createElement('div'); el.id = 'warn'; el.setAttribute('role', 'alert'); document.body.prepend(el); }
  el.hidden = !ui.unsaved;
  el.innerHTML = ui.unsaved ? `<b>Not saved.</b> Storage on this phone is full or blocked, so your latest changes exist only on this screen. Export a backup before closing the app.
    <span class="row gap"><button class="btn small" data-a="retrySave">Try again</button><button class="btn small" data-a="exportJson">Export backup</button></span>` : '';
}

function commit(render = true) {
  if (ui.recovery) return draw();
  evaluate(S);
  persist();
  let pr = false;
  for (const g of takePending()) { toast(`+${g.amt} XP  ${g.why}`, 'xp'); pr ||= g.kind === 'pr'; if (g.kind === 'lvl') liftUp(g.name, g.amt); if (g.kind === 'res') fete({ label: 'Resolution kept', mark: ic('star'), title: g.name, chip: `+${g.amt} XP` }); }
  if (pr) navigator.vibrate?.([60, 40, 60]);
  const li = levelInfo(totalXp(S)); // compared with the last committed level, so XP granted before this call counts too
  if (li.lvl > ui.li.lvl) levelUp(li, li.rank > ui.li.rank);
  ui.li = li;
  if (render) draw();
}

// Swaps in a whole new log (restore, undo, erase). The new copy must be saved before anything changes,
// and the copy it replaces is kept for undo.
function replaceState(next, done) {
  const prev = ui.recovery ? ui.recovery.raw : JSON.stringify(S);
  const undo = prev != null && stash(prev);
  if (!save(next)) { toast('Could not save to this phone (storage full or blocked). Nothing was changed.'); return false; }
  S = next;
  ui.recovery = null;
  ui.unsaved = false;
  showWarn();
  ui.li = levelInfo(totalXp(S));
  ui.foodDate = null;
  tab = 'home';
  toast(undo ? `${done} Undo is in Settings.` : done);
  return true;
}

// Full-screen moments (a lift leveled up, a new level or rank). One at a time; a tap dismisses, and they clear themselves.
const fetes = [];
function fete(o) { fetes.push(o); if (fetes.length === 1) showFete(); }
function showFete() {
  const o = fetes[0];
  if (!o) return;
  const el = document.createElement('div');
  el.className = 'fete';
  el.setAttribute('role', 'status');
  el.innerHTML = `<div class="fete-card">
    <div class="fete-mark"><svg class="fete-rays" viewBox="0 0 120 120" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<line x1="60" y1="4" x2="60" y2="14" transform="rotate(${i * 30} 60 60)"/>`).join('')}</svg>
      <svg class="fete-ring" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="40"/></svg><div class="fete-in">${o.mark}</div></div>
    <div class="fete-label">${esc(o.label)}</div><div class="fete-title">${esc(o.title)}</div>
    ${o.sub ? `<div class="fete-sub">${esc(o.sub)}</div>` : ''}${o.chip ? `<div class="fete-chip">${esc(o.chip)}</div>` : ''}
    <div class="fete-hint">Tap to continue</div></div>`;
  document.body.append(el);
  navigator.vibrate?.([80, 60, 160]);
  let gone = false;
  const close = () => { if (gone) return; gone = true; el.classList.add('out'); setTimeout(() => { el.remove(); fetes.shift(); showFete(); }, 260); };
  el.addEventListener('click', close);
  setTimeout(close, 3600);
}
const liftUp = (name, amt) => fete({ label: 'Lift leveled up', mark: ic('up'), title: name, sub: 'Every set at the top of the range. Add weight next time.', chip: `+${amt} XP` });
const levelUp = (li, promoted) => fete({ label: promoted ? 'Promoted' : 'Level up', mark: `<b>${li.lvl}</b>`, title: li.title });

const bar = (cur, goal, cls = '') => `<div class="bar ${cls}"><i style="width:${Math.min(100, goal ? (cur / goal) * 100 : 0)}%"></i></div>`;

function lineChart(pts) {
  if (pts.length < 2) return '<p class="muted small">Log at least two entries to see a trend.</p>';
  const ys = pts.map((p) => p.y), min = Math.min(...ys), max = Math.max(...ys), span = max - min || 1;
  const W = 320, H = 110, x = (i) => 8 + (i * (W - 16)) / (pts.length - 1), y = (v) => H - 14 - ((v - min) / span) * (H - 30);
  const path = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Trend from ${fmt(pts[0].y)} to ${fmt(ys.at(-1))}">
    <polyline points="${path}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${x(pts.length - 1)}" cy="${y(ys.at(-1))}" r="4" fill="currentColor"/>
    <text x="8" y="${H - 1}" class="ct">${esc(pts[0].x)}</text><text x="${W - 8}" y="${H - 1}" class="ct" text-anchor="end">${esc(pts.at(-1).x)}</text>
    <text x="8" y="11" class="ct">low ${fmt(min)} · high ${fmt(max)} · now ${fmt(ys.at(-1))}</text></svg>`;
}

// ---------- views ----------
function questList(items, weekly) {
  return items.map((q) => {
    const cur = Math.min(q.cur, q.goal);
    const prog = q.goal > 1 ? `${fmt(cur)} / ${fmt(q.goal)}${q.unit || ''}` : q.done ? 'Done' : 'Not yet';
    return `<div class="quest ${q.done ? 'done' : ''}"><div class="q-ic">${ic(q.done ? 'check' : weekly ? 'star' : 'diamond')}</div>
      <div class="q-body"><div class="q-t">${esc(q.t)}</div>${bar(q.done ? 1 : cur, q.done ? 1 : q.goal)}<div class="muted small">${prog}</div></div>
      <div class="q-xp">+${q.xp}</div></div>`;
  }).join('');
}

function vHome() {
  const li = levelInfo(totalXp(S)), st = streak(S), t = totals(S, today()), act = activeSession(), nd = nextDay();
  const tg = S.targets;
  return `
  <header class="hero">
    <div class="row between"><div><div class="muted small">Reporting for duty</div><h1>${esc(S.profile.name)}</h1></div>
      <div class="streak" title="Day streak">${ic('flame')} <b>${st}</b></div></div>
    <div class="lvl"><div class="lvl-badge">${li.lvl}</div><div class="grow">
      <div class="row between"><b>${esc(li.title)}</b><span class="muted small">${fmt(li.cur)} / ${fmt(li.need)} XP</span></div>
      ${bar(li.cur, li.need, 'xpbar')}<div class="muted small">${xpOn(S, today()) < 0 ? '−' : '+'}${fmt(Math.abs(xpOn(S, today())))} XP today${li.next ? ` · ${esc(li.next.title)} at level ${li.next.lvl}` : ''}</div></div></div>
  </header>
  ${S.sample ? `<div class="note">You're looking at a sample program. Load your real one in <a href="#" data-a="tab" data-t="settings">Settings → Import from Claude</a>.</div>` : ''}
  <section class="card">
    <div class="row between"><h2>${act ? 'Workout in progress' : 'Next workout'}</h2><span class="muted small">${esc(S.program.name)}</span></div>
    ${act ? `<p>${esc(act.dayName)} · ${doneSets(act)} sets logged</p><button class="btn primary" data-a="tab" data-t="train">Resume</button>`
      : nd ? `<p><b>${esc(nd.name)}</b> <span class="muted">· ${nd.exercises.length} exercises</span></p><p class="muted small">${nd.exercises.map((e) => esc(e.name)).join(' · ')}</p>
        <button class="btn primary" data-a="start" data-d="${esc(nd.id)}">Start workout</button>` : '<p class="muted">No program yet.</p>'}
  </section>
  <section class="card" data-a="fuel" tabindex="0" role="link" aria-label="Fuel today, open food log">
    <div class="row between"><h2>Fuel today</h2><span class="muted small">${fmt(t.kcal)} / ${fmt(tg.kcal)} kcal</span></div>
    ${bar(t.kcal, tg.kcal, 'kcal')}
    <div class="macros">
      <div><span class="small muted">Protein</span>${bar(t.p, tg.protein, 'p')}<span class="small">${fmt(t.p)} / ${tg.protein}g</span></div>
      <div><span class="small muted">Carbs</span>${bar(t.c, tg.carbs, 'c')}<span class="small">${fmt(t.c)} / ${tg.carbs}g</span></div>
      <div><span class="small muted">Fat</span>${bar(t.f, tg.fat, 'f')}<span class="small">${fmt(t.f)} / ${tg.fat}g</span></div>
    </div>
  </section>
  ${waterCard(today())}
  <section class="card"><div class="row between"><h2>Recovery</h2><span class="muted small">days this week</span></div>
    <div class="grid2">${Object.entries(REC).map(([k, r]) => { const t = recToday(k), goal = Math.round(+S.settings[k]) || 0, n = recDays(S, k, weekDays());
      return `<button class="btn rec ${t ? 'primary' : 'ghost'}" data-a="rec" data-k="${k}"><span>${ic(r.icon)} ${r.label}</span><span class="small">${n}${goal ? ' / ' + goal : ''} · ${t ? `${t.min} min today` : 'tap to log'}</span></button>`; }).join('')}</div></section>
  ${S.chores.length ? (() => { const dc = dailyChores(S), n = choresDoneOn(S, today()), wk = weeklyChores(S), wn = wk.filter((c) => choreDone(S, c)).length;
    return `<section class="card" data-a="tab" data-t="duties" tabindex="0" role="link" aria-label="House duties, open duties"><div class="row between"><h2>House duties</h2><span class="muted small">${dc.length ? `${n} / ${dc.length} today` : ''}${dc.length && wk.length ? ' · ' : ''}${wk.length ? `${wn} / ${wk.length} this week` : ''}</span></div>
    ${dc.length ? bar(n, dc.length) : bar(wn, wk.length)}<div class="muted small">${choresClear(S) ? 'Inspection passed for today.' : 'Tap to tick off chores for XP.'}</div></section>`; })() : ''}
  ${S.since.length ? `<section class="card" data-a="tab" data-t="duties" tabindex="0" role="link" aria-label="Days since, open duties"><h2>Days since</h2>
    <div class="since-grid">${S.since.map((c) => `<div class="s-t${sinceHue(c)}">${sinceNum(c)}<i>${esc(c.name)}</i></div>`).join('')}</div></section>` : ''}
  ${(() => { const y = [thisYear(), thisYear() + 1].find((v) => S.resolutions.some((r) => r.year === v)) || resYear(), rs = S.resolutions.filter((r) => r.year === y);
    return `<section class="card" data-a="tab" data-t="progress" tabindex="0" role="link" aria-label="${y} resolutions, open progress"><div class="row between"><h2>${y} resolutions</h2><span class="muted small">${rs.length ? `${rs.filter(resKept).length} / ${rs.length} kept` : ''}</span></div>
    ${rs.length ? `${bar(rs.reduce((a, r) => a + Math.min(1, r.n / r.goal), 0), rs.length)}<div class="muted small">${yearNote(y)}. Tap to update.</div>` : `<div class="muted small">Tap to set your resolutions for ${y}.</div>`}</section>`; })()}
  <section class="card"><h2>Daily orders</h2>${questList(dailyQuests(S))}<div class="muted small">Finish all three for a +50 XP bonus.</div></section>
  <section class="card"><h2>Weekly missions</h2>${questList(weeklyChallenges(S), true)}</section>`;
}

function vSession(ses) {
  const xp = S.xp.filter((x) => x.key.includes(`:${ses.id}:`)).reduce((a, x) => a + x.amt, 0);
  return `
  <header class="row between pad"><div><div class="muted small">${prettyDate(ses.date)} · +${xp} XP so far</div><h1>${esc(ses.dayName)}</h1></div>
    <button class="btn primary" data-a="finish">Finish</button></header>
  <div id="rest" class="rest" hidden><span>Rest <b id="restT"></b></span><button class="btn ghost small" data-a="skipRest">Skip</button></div>
  ${ses.entries.map((e, ei) => {
    const last = lastEntry(e.name, ses.id, ses.dayId);
    const lastTxt = last ? 'Last: ' + last.e.sets.filter(validSet).map((x) => `${wt(+x.w || 0, last.ses.u, ses.u)}×${x.r}`).join(', ') : 'First time logging this';
    return `<section class="card ${leveled(e) ? 'maxed' : ''}"><div class="row between"><h2>${esc(e.name)}</h2><span class="muted small">${esc(e.target || '')}</span></div>
      <div class="maxed-tag">${ic('up')}<b>Leveled up</b><span>Add weight next time</span></div>
      <div class="muted small">${esc(lastTxt)}</div>
      <div class="set-head"><span></span><span>${ses.u}</span><span></span><span>reps</span><span></span></div>
      ${e.sets.map((x, si) => { const ok = validSet(x); return `<div class="set ${ok ? 'done' : ''} ${ok ? shortBy(e, x) : ''}"><span class="n">${si + 1}</span>
        <input type="number" inputmode="decimal" step="any" min="0" value="${x.w ?? ''}" data-i="w" data-e="${ei}" data-s="${si}" aria-label="${esc(e.name)} set ${si + 1} weight">
        <span class="x">×</span>
        <input type="number" inputmode="numeric" min="0" value="${x.r ?? ''}" data-i="r" data-e="${ei}" data-s="${si}" aria-label="${esc(e.name)} set ${si + 1} reps">
        <button class="tick" data-a="tick" data-e="${ei}" data-s="${si}" aria-label="Mark set ${si + 1} done" aria-pressed="${ok}">${ic('check')}</button></div>`; }).join('')}
      <div class="row gap"><button class="btn ghost small" data-a="addset" data-e="${ei}">+ Set</button>
        ${e.sets.length > 1 ? `<button class="btn ghost small" data-a="rmset" data-e="${ei}">− Set</button>` : ''}</div></section>`;
  }).join('')}
  <div class="row gap pad"><button class="btn ghost" data-a="addex">+ Add exercise</button><button class="btn ghost danger" data-a="discard">Discard workout</button></div>`;
}

// The water card. On Home it is today's with an undo; on the Food tab it follows the day shown and lists each entry.
function waterCard(d, full) {
  const u = WU(), tot = waterOn(S, d), goal = S.settings.water, list = S.water.filter((w) => w.date === d);
  const at = (w) => (w.ts ? new Date(w.ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '');
  return `<section class="card"><div class="row between"><h2>${ic('drop')} Water</h2><span class="muted small">${fmt(wnum(tot))}${goal ? ` / ${fmt(wnum(goal))}` : ''} ${u}${goal && tot >= goal - 1 ? ' · goal reached' : ''}</span></div>
    ${goal ? bar(tot, goal, 'water') : ''}
    <div class="row gap wbtns">${WQUICK[u].map((a) => `<button class="btn small grow" data-a="water" data-ml="${toMl(a)}" data-d="${d}">+${a} ${u}</button>`).join('')}<button class="btn ghost small" data-a="waterOther" data-d="${d}">Other</button></div>
    ${full ? list.map((w) => `<div class="hist"><div><b>${fmt(wnum(w.ml))} ${u}</b> <span class="muted small">${at(w)}</span></div>
      <button class="btn ghost small" data-a="delWater" data-id="${esc(w.id)}" aria-label="Delete ${wnum(w.ml)} ${u} of water">${ic('x')}</button></div>`).join('')
      : list.length ? `<div class="row between wlast"><span class="muted small">Last: ${fmt(wnum(list.at(-1).ml))} ${u}${at(list.at(-1)) ? ' at ' + at(list.at(-1)) : ''}</span><button class="btn ghost small" data-a="delWater" data-id="${esc(list.at(-1).id)}">Undo</button></div>` : ''}</section>`;
}

function resRows(list) {
  return list.map((r) => { const done = resKept(r), many = r.goal > 1;
    return `<div class="res ${done ? 'done' : ''}"><button class="tick" data-a="resTick" data-id="${esc(r.id)}" aria-label="${many ? (done ? `Edit ${esc(r.name)}` : `Add one to ${esc(r.name)}`) : `Mark ${esc(r.name)} kept`}" ${many ? '' : `aria-pressed="${done}"`}>${done || !many ? ic('check') : '+1'}</button>
      <div class="grow"><div class="ch-t">${esc(r.name)}</div>${many ? bar(r.n, r.goal) : ''}<div class="muted small">${many ? `${fmt(r.n)} / ${fmt(r.goal)}${done ? ' · ' : ''}` : ''}${done ? `Kept${r.done ? ' · ' + prettyDate(r.done) : ''}` : many ? '' : 'Not yet'}</div></div>
      <button class="btn ghost small" data-a="editRes" data-id="${esc(r.id)}" aria-label="Edit ${esc(r.name)}">${ic('pencil')}</button></div>`; }).join('');
}
// One card per year: this year and later first, then the years already closed.
function resCards() {
  const ty = thisYear(), ys = [...new Set([resYear(), ...S.resolutions.map((r) => r.year)])];
  return [...ys.filter((y) => y >= ty).sort((a, b) => a - b), ...ys.filter((y) => y < ty).sort((a, b) => b - a)].map((y) => { const rs = S.resolutions.filter((r) => r.year === y);
    return `<section class="card"><div class="row between"><h2>${y} resolutions</h2><span class="muted small">${rs.length ? `${rs.filter(resKept).length} / ${rs.length} kept · ` : ''}${yearNote(y)}</span></div>
      ${rs.length ? resRows(rs) : '<p class="muted">None yet. Each one you keep earns 100 XP.</p>'}
      ${y >= ty ? `<button class="btn ghost small s-add" data-a="addRes" data-y="${y}">+ Add resolution</button>` : ''}</section>`; }).join('');
}

function vTrain() {
  const act = activeSession();
  if (act) return vSession(act);
  const nd = nextDay(), hist = finished(S).slice(-8).reverse();
  return `
  <header class="pad"><div class="muted small">Program</div><h1>${esc(S.program.name)}</h1></header>
  ${S.program.days.map((d) => `<section class="card ${nd && d.id === nd.id ? 'next' : ''}">
    <div class="row between"><h2>${esc(d.name)}</h2>${nd && d.id === nd.id ? '<span class="pill">Up next</span>' : ''}</div>
    <table class="plan">${d.exercises.map((e) => `<tr><td>${esc(e.name)}</td><td>${e.sets} × ${esc(e.reps)}</td><td>${e.weight ? wt(e.weight, e.u) + ' ' + U() : 'BW'}</td></tr>`).join('')}</table>
    <div class="row gap"><button class="btn primary" data-a="start" data-d="${esc(d.id)}">Start</button><button class="btn ghost" data-a="editday" data-d="${esc(d.id)}">Edit</button></div></section>`).join('')}
  <div class="pad"><button class="btn ghost" data-a="addday">+ Add training day</button></div>
  <section class="card"><h2>Recent workouts</h2>${hist.length ? hist.map((x) => `<div class="hist"><div><b>${esc(x.dayName)}</b><div class="muted small">${prettyDate(x.date)}</div></div>
    <div class="small right">${doneSets(x)} sets<br><span class="muted">${fmt(conv(volume(x), x.u, U()))} ${U()}</span></div></div>`).join('') : '<p class="muted">Nothing logged yet. Your first workout earns the Enlisted badge.</p>'}</section>`;
}

function vFood() {
  const d = foodDate(), t = totals(S, d), tg = S.targets, meals = mealsOn(S, d);
  const recent = [];
  for (let i = S.meals.length - 1; i >= 0 && recent.length < 6; i--) if (!recent.some((r) => r.name === S.meals[i].name)) recent.push(S.meals[i]);
  const left = tg.kcal - t.kcal;
  return `
  <header class="row between pad"><button class="btn ghost small" data-a="fday" data-n="-1" aria-label="Previous day">‹</button>
    <h1>${prettyDate(d)}</h1><button class="btn ghost small" data-a="fday" data-n="1" aria-label="Next day" ${d >= today() ? 'disabled' : ''}>›</button></header>
  <section class="card">
    <div class="big-num">${fmt(Math.abs(left))}<span class="muted small"> kcal ${left >= 0 ? 'left' : 'over'}</span></div>
    ${bar(t.kcal, tg.kcal, 'kcal')}<div class="muted small">${fmt(t.kcal)} eaten of ${fmt(tg.kcal)}</div>
    <div class="macros">
      <div><span class="small muted">Protein</span>${bar(t.p, tg.protein, 'p')}<span class="small">${fmt(t.p)} / ${tg.protein}g</span></div>
      <div><span class="small muted">Carbs</span>${bar(t.c, tg.carbs, 'c')}<span class="small">${fmt(t.c)} / ${tg.carbs}g</span></div>
      <div><span class="small muted">Fat</span>${bar(t.f, tg.fat, 'f')}<span class="small">${fmt(t.f)} / ${tg.fat}g</span></div>
    </div>
  </section>
  ${waterCard(d, true)}
  <div class="row gap pad"><button class="btn primary grow" data-a="snap">${ic('camera')} Photo with Claude</button><button class="btn ghost" data-a="manual">+ Manual</button></div>
  ${recent.length ? `<div class="chips pad">${recent.map((m) => `<button class="chip" data-a="again" data-id="${esc(m.id)}">+ ${esc(m.name)}</button>`).join('')}</div>` : ''}
  <section class="card"><h2>Logged</h2>${meals.length ? meals.map((m) => `<div class="hist"><div><b>${esc(m.name)}</b>
    <div class="muted small">P ${m.p} · C ${m.c} · F ${m.f}</div></div><div class="row gap"><b>${fmt(m.kcal)}</b>
    <button class="btn ghost small" data-a="delmeal" data-id="${esc(m.id)}" aria-label="Delete ${esc(m.name)}">${ic('x')}</button></div></div>`).join('') : '<p class="muted">Nothing logged for this day.</p>'}</section>`;
}

function choreRows(list) {
  return list.map((c) => { const done = choreDone(S, c);
    return `<div class="chore ${done ? 'done' : ''}" data-a="chore" data-id="${esc(c.id)}"><button class="tick" data-a="chore" data-id="${esc(c.id)}" aria-label="Mark ${esc(c.name)} done" aria-pressed="${done}">${ic('check')}</button>
      <div class="ch-t">${esc(c.name)}</div><div class="q-xp">+${c.xp}</div>
      <button class="btn ghost small" data-a="editchore" data-id="${esc(c.id)}" aria-label="Edit ${esc(c.name)}">${ic('pencil')}</button></div>`; }).join('');
}

function vDuties() {
  const d = today(), dc = dailyChores(S), wk = weeklyChores(S), n = choresDoneOn(S, d);
  const earned = S.xp.filter((x) => x.date === d && /^ch(ore|all):/.test(x.key)).reduce((a, x) => a + x.amt, 0);
  return `
  <header class="row between pad"><div><div class="muted small">Barracks</div><h1>Duties</h1></div><div class="streak">+${earned} <span class="small muted">XP today</span></div></header>
  <section class="card"><div class="row between"><h2>Daily</h2><span class="muted small">${n} / ${dc.length} done</span></div>
    ${dc.length ? `${bar(n, dc.length)}${choreRows(dc)}<div class="muted small ch-note">${choresClear(S, d) ? 'Inspection passed. +30 XP bonus earned.' : 'Clear them all for a +30 XP inspection bonus.'}</div>` : '<p class="muted">No daily duties yet.</p>'}</section>
  <section class="card"><div class="row between"><h2>Weekly</h2><span class="muted small">once each, resets Monday</span></div>
    ${wk.length ? choreRows(wk) : '<p class="muted">No weekly duties yet.</p>'}</section>
  <div class="pad"><button class="btn ghost" data-a="addchore">+ Add duty</button></div>
  <section class="card"><div class="row between"><h2>Days since</h2><span class="muted small">tap Reset when it happens</span></div>
    ${S.since.length ? S.since.map((c) => { const d = sinceDate(c);
      return `<div class="since"><div class="s-n${sinceHue(c)}">${sinceNum(c)}</div>
      <div class="grow"><div class="ch-t">${esc(c.name)}</div><div class="muted small">${c.auto ? 'Resets when you finish a workout' : `${d ? `Last: ${prettyDate(d)}` : c.kind === 'bad' ? 'Clean so far' : 'Not done yet'}${c.kind === 'bad' ? ` · reset costs ${SLIP_XP} XP` : ''}`}</div></div>
      ${c.auto ? '<span class="muted small">auto</span>' : `<button class="btn small ${canUndo(c) ? 'ghost' : ''}" data-a="sinceReset" data-id="${esc(c.id)}" aria-label="${canUndo(c) ? 'Undo reset of' : 'Reset'} ${esc(c.name)}">${canUndo(c) ? 'Undo' : 'Reset'}</button>`}
      <button class="btn ghost small s-ed" data-a="editSince" data-id="${esc(c.id)}" aria-label="Edit ${esc(c.name)}">${ic('pencil')}</button></div>`; }).join('') : '<p class="muted">No counters yet.</p>'}
    <button class="btn ghost small s-add" data-a="addSince">+ Add counter</button></section>
  ${dc.length ? `<section class="card"><div class="row between"><h2>This week</h2><span class="muted small">daily duties done</span></div>
    <div class="week7">${weekDays().map((x) => `<div class="${choresClear(S, x) ? 'clear' : ''} ${x === d ? 'now' : ''} ${x > d ? 'future' : ''}"><span>${new Date(x + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'narrow' })}</span><b>${x > d ? '·' : choresDoneOn(S, x)}</b></div>`).join('')}</div></section>` : ''}`;
}

function vProgress() {
  const li = levelInfo(totalXp(S));
  const ws = [...S.weights].sort((a, b) => a.date.localeCompare(b.date));
  const lifts = new Map(); // one entry per lift however its name was capitalized
  for (const x of S.sessions) for (const e of x.entries) if (e.sets.some(validSet) && !lifts.has(exKey(e.name))) lifts.set(exKey(e.name), e.name);
  const sel = lifts.has(ui.chartEx) ? ui.chartEx : lifts.keys().next().value;
  // Every block of the lift in a session counts. A lift that has ever been loaded is charted by estimated
  // one-rep max over its weighted sets; a lift that never has is charted by its best set.
  const setsIn = (x) => x.entries.filter((e) => exKey(e.name) === sel).flatMap((e) => e.sets.filter(validSet));
  const weighted = !!sel && S.sessions.some((x) => setsIn(x).some((y) => y.w > 0));
  let skipped = false;
  const exPts = sel ? S.sessions.map((x) => {
    const all = setsIn(x), ys = (weighted ? all.filter((y) => y.w > 0) : all).map((y) => (weighted ? conv(y.w, x.u, U()) * (1 + y.r / 30) : y.r));
    if (all.length && !ys.length) skipped = true;
    return ys.length ? { x: x.date.slice(5), y: Math.max(...ys) } : null;
  }).filter(Boolean) : [];
  const todayW = S.weights.find((w) => w.date === today());
  return `
  <header class="pad"><div class="muted small">Level ${li.lvl} · ${esc(li.title)}</div><h1>Progress</h1></header>
  <section class="card stats"><div><b>${finished(S).length}</b><span>workouts</span></div><div><b>${S.prs.length}</b><span>titans slain</span></div>
    <div><b>${streak(S)}</b><span>day streak</span></div><div><b>${fmt(totalXp(S))}</b><span>total XP</span></div></section>
  ${resCards()}
  <section class="card"><h2>Ranks</h2><div class="ranks">${RANKS.map(([lv, name], i) => `<div class="rank ${i < li.rank ? 'past' : i === li.rank ? 'now' : ''}"><span class="r-dot">${i <= li.rank ? ic('check') : ''}</span><b>${esc(name)}</b><span class="muted small">Level ${lv}</span></div>`).join('')}</div></section>
  <section class="card"><h2>Bodyweight</h2>
    <div class="row gap"><input id="bw" type="number" inputmode="decimal" step="any" min="0" placeholder="Today's weight (${U()})" aria-label="Today's bodyweight in ${U()}" value="${todayW ? wt(todayW.w, todayW.u) : ''}">
      <button class="btn primary" data-a="weigh">Log</button></div>
    <div class="c-weight">${lineChart(ws.slice(-60).map((w) => ({ x: w.date.slice(5), y: conv(w.w, w.u, U()) })))}</div></section>
  <section class="card"><h2>Strength</h2>${sel ? `<select id="chartEx" aria-label="Exercise">${[...lifts].map(([k, n]) => `<option value="${esc(k)}" ${k === sel ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
    <div class="muted small">${weighted ? `Estimated one-rep max per session (${U()})${skipped ? ' · weighted sets only' : ''}` : 'Best set per session (reps, or seconds for timed holds)'}</div><div class="c-str">${lineChart(exPts)}</div>` : '<p class="muted">Finish a workout to see strength trends.</p>'}</section>
  <section class="card"><h2>Titans slain <span class="muted small">personal records</span></h2>${S.prs.length ? S.prs.slice(-8).reverse().map((p) => `<div class="hist"><b>${esc(p.name)}</b><span>${p.w ? wt(p.w, p.u) + ' ' + U() + ' × ' : ''}${p.r} <span class="muted small">${prettyDate(p.date)}</span></span></div>`).join('') : '<p class="muted">Beat a previous best on any lift to slay a titan (+50 XP).</p>'}</section>
  <section class="card"><h2>Badges <span class="muted small">${Object.keys(S.ach).length} / ${ACHIEVEMENTS.length}</span></h2>
    <div class="badges">${ACHIEVEMENTS.map((a) => `<div class="badge ${S.ach[a.id] ? 'on' : ''}"><div class="b-ic">${badgeIcon(a.icon)}</div><b>${esc(a.t)}</b><span class="muted small">${esc(a.d)}</span></div>`).join('')}</div></section>`;
}

const fileButton = (label, id, accept) => `<label class="btn ghost filebtn">${label}<input id="${id}" class="vh" type="file" accept="${accept}"></label>`;

function vSettings() {
  const tg = S.targets;
  const f = (label, path, val, type = 'number') => `<label class="field"><span>${label}</span><input type="${type}" ${type === 'number' ? 'inputmode="numeric" min="0"' : ''} value="${esc(val)}" data-bind="${path}"></label>`;
  return `
  <header class="pad"><h1>Settings</h1></header>
  <section class="card"><h2>Import from Claude</h2>
    <p class="muted small">1. Copy the request. 2. Paste it into your Evan's Personal Trainer project in the Claude app. 3. Copy Claude's reply and paste it below.</p>
    <button class="btn ghost" data-a="copy" data-k="program">Copy request for Claude</button>
    <textarea id="progText" rows="4" placeholder="Paste Claude's reply here" aria-label="Claude's reply">${esc(ui.progText)}</textarea>
    <div class="row gap"><button class="btn ghost" data-a="pasteInto" data-target="progText">Paste</button><button class="btn primary" data-a="importProgram">Import program</button></div></section>
  <section class="card"><h2>Food photos</h2>
    <p class="muted small">Optional: add this rule to your Claude project's instructions so any food photo you send there comes back ready to paste.</p>
    <button class="btn ghost" data-a="copy" data-k="rule">Copy project rule</button></section>
  <section class="card"><h2>Daily targets</h2><div class="grid2">${f('Calories', 'targets.kcal', tg.kcal)}${f('Protein (g)', 'targets.protein', tg.protein)}${f('Carbs (g)', 'targets.carbs', tg.carbs)}${f('Fat (g)', 'targets.fat', tg.fat)}${f(`Water (${WU()})`, 'settings.water', wnum(S.settings.water))}</div><p class="muted small">Set water to 0 to turn its goal off. Reaching it earns 20 XP.</p></section>
  <section class="card"><h2>Weekly recovery goals</h2><p class="muted small">Days per week, 0 to 7. Set to 0 to turn a goal off.</p><div class="grid2">${f('Sauna days', 'settings.sauna', S.settings.sauna)}${f('Cold plunge days', 'settings.plunge', S.settings.plunge)}</div></section>
  <section class="card"><h2>Profile</h2><div class="grid2">${f('Name', 'profile.name', S.profile.name, 'text')}${f('Rest timer (sec)', 'settings.rest', S.settings.rest)}</div>
    <label class="field"><span>Units</span><select data-bind="profile.units"><option ${U() === 'lb' ? 'selected' : ''}>lb</option><option ${U() === 'kg' ? 'selected' : ''}>kg</option></select></label>
    <p class="muted small">Switching units converts what is shown. What you logged stays exactly as you entered it.</p></section>
  <section class="card"><h2>Backup and review</h2>
    <p class="muted small">Your data lives only on this phone. Export a backup regularly; the summary is written for uploading to your Claude project.</p>
    <div class="col gap"><button class="btn ghost" data-a="exportMd">Export summary for Claude</button><button class="btn ghost" data-a="exportJson">Export full backup</button>
      ${fileButton('Restore from backup', 'restore', 'application/json,.json')}
      ${stashed() ? '<button class="btn ghost" data-a="undoReplace">Undo last restore or erase</button><button class="btn ghost small" data-a="dropUndo">Delete the undo copy</button>' : ''}
      <button class="btn ghost danger" data-a="reset">Erase everything</button></div></section>
  <div class="center pad"><button class="btn ghost small" data-a="update">Get latest version</button><p class="muted small">Version ${VERSION} · your logs are kept</p></div>`;
}

// Shown instead of the app when saved data exists but cannot be read. Nothing is saved while this is up.
function vRecovery() {
  const blocked = ui.recovery.why === 'blocked';
  return `
  <header class="pad"><div class="muted small">Trainer</div><h1>Your log needs attention</h1></header>
  <section class="card">
    ${blocked ? '<p>This browser is blocking access to storage, so Trainer cannot read or save your log. Nothing has been changed.</p><p class="muted small">Check that private browsing is off and that site data is allowed, then try again.</p>'
      : '<p>Trainer found saved data on this phone but could not read it. It has not been changed or overwritten.</p><p class="muted small">Download a copy of the saved data first. Then restore from a backup, or start fresh.</p>'}
    <div class="col gap"><button class="btn primary" data-a="retryLoad">Try again</button>
      ${blocked ? '' : `<button class="btn ghost" data-a="saveRaw">Download the saved data</button>
      ${fileButton('Restore from backup', 'restore', 'application/json,.json')}
      <button class="btn ghost danger" data-a="fresh">Start fresh</button>`}</div></section>`;
}

// ---------- sheets ----------
function mealForm(m = {}, i = '') {
  const n = (k, label) => `<label class="field"><span>${label}</span><input type="number" inputmode="numeric" min="0" data-mf="${k}${i}" value="${m[k] ?? ''}"></label>`;
  return `<label class="field"><span>Name</span><input type="text" data-mf="name${i}" value="${esc(m.name || '')}" placeholder="e.g. Chicken burrito bowl"></label>
    <div class="grid4">${n('kcal', 'kcal')}${n('p', 'Protein')}${n('c', 'Carbs')}${n('f', 'Fat')}</div>`;
}
const logTo = (d) => `<p class="muted small">Logging to <b>${prettyDate(d)}</b>${d === today() ? '' : ` (${d})`}.</p>`;

function vSheet() {
  const sh = ui.sheet;
  if (!sh) return '';
  let body = '';
  if (sh.type === 'snap') {
    body = `<h2>Photo with Claude</h2>${logTo(sh.date)}
      <ol class="steps">
        <li><b>Take or pick the photo</b>${fileButton(sh.file ? 'Change photo' : 'Choose photo', 'photo', 'image/*')}
          ${sh.url ? `<img class="thumb" src="${sh.url}" alt="Selected food photo">` : ''}</li>
        <li><b>Send it to Claude</b><span class="muted small">The request is copied for you. If Claude shows only the photo, paste the request and send.</span>
          <button class="btn primary" data-a="share" ${sh.file ? '' : 'disabled'}>Send to Claude</button>
          <button class="btn ghost small" data-a="copy" data-k="food">Just copy the request</button>
          ${sh.showPrompt ? `<textarea readonly rows="4" aria-label="Request for Claude. Copying was blocked, so select and copy it here.">${esc(FOOD_PROMPT)}</textarea>` : ''}</li>
        <li><b>Copy Claude's reply, then come back</b>
          <button class="btn primary" data-a="pasteFood">Paste reply</button>
          <textarea id="foodText" rows="3" placeholder="Or paste Claude's reply here" aria-label="Claude's reply">${esc(sh.text || '')}</textarea>
          <button class="btn ghost small" data-a="useFoodText">Use this text</button></li>
      </ol>`;
  } else if (sh.type === 'review') {
    body = `<h2>Check and save</h2><p class="muted small">Claude's numbers are estimates. Adjust anything that looks off.</p>${logTo(sh.date)}
      ${sh.note ? `<div class="note">${esc(sh.note)}</div>` : ''}
      ${sh.items.map((m, i) => `<div class="review">${mealForm(m, i)}</div>`).join('')}
      <button class="btn primary" data-a="saveReview">Add ${sh.items.length > 1 ? `${sh.items.length} items as one meal` : 'to log'}</button>`;
  } else if (sh.type === 'manual') {
    body = `<h2>Add food</h2>${logTo(sh.date)}${mealForm()}<button class="btn primary" data-a="saveManual">Add to log</button>`;
  } else if (sh.type === 'editday') {
    const d = sh.day;
    body = `<h2>${sh.isNew ? 'New training day' : 'Edit day'}</h2><label class="field"><span>Day name</span><input type="text" id="dayName" value="${esc(d.name)}"></label>
      <div class="ed-head"><span>Exercise</span><span>Sets</span><span>Reps</span><span>${U()}</span><span></span></div>
      ${d.exercises.map((e, i) => `<div class="ed-row" data-row="${i}"><input type="text" data-ef="name" data-n="${i}" value="${esc(e.name)}" placeholder="Exercise" aria-label="Exercise name">
        <input type="number" inputmode="numeric" min="1" max="${MAX_SETS}" data-ef="sets" data-n="${i}" value="${e.sets}" aria-label="Sets"><input type="text" data-ef="reps" data-n="${i}" value="${esc(e.reps)}" aria-label="Reps">
        <input type="number" inputmode="decimal" step="any" min="0" data-ef="weight" data-n="${i}" value="${wt(e.weight, e.u)}" aria-label="Weight in ${U()}"><button class="btn ghost small" data-a="edRm" data-n="${i}" aria-label="Remove ${esc(e.name || 'exercise')}">${ic('x')}</button></div>`).join('')}
      <button class="btn ghost" data-a="edAdd">+ Exercise</button>
      <div class="row gap"><button class="btn primary grow" data-a="edSave">Save</button>${sh.isNew ? '' : '<button class="btn ghost danger" data-a="edDelDay">Delete day</button>'}</div>`;
  } else if (sh.type === 'rec') {
    const r = REC[sh.k], t = recToday(sh.k);
    body = `<h2>${ic(r.icon)} ${r.label}</h2><label class="field"><span>Minutes</span><input type="number" inputmode="decimal" step="any" min="0" id="recMin" value="${t ? t.min : r.min}"></label>
      <div class="row gap"><button class="btn primary grow" data-a="saveRec">${t ? 'Update' : 'Log session'}</button>${t ? '<button class="btn ghost danger" data-a="rmRec">Remove</button>' : ''}</div>`;
  } else if (sh.type === 'chore') {
    const c = sh.c, opt = (v, label, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${label}</option>`;
    body = `<h2>${c.id ? 'Edit duty' : 'New duty'}</h2><label class="field"><span>Chore</span><input type="text" id="chName" value="${esc(c.name)}" placeholder="e.g. Water the plants"></label>
      <div class="grid2"><label class="field"><span>Effort</span><select id="chXp">${opt(10, 'Quick · 10 XP', c.xp)}${opt(20, 'Standard · 20 XP', c.xp)}${opt(30, 'Big job · 30 XP', c.xp)}</select></label>
        <label class="field"><span>Repeats</span><select id="chEvery">${opt('day', 'Every day', c.every)}${opt('week', 'Once a week', c.every)}</select></label></div>
      ${c.id ? '<p class="muted small">Changing how often it repeats takes effect from now. Earlier completions and their XP stay as they are.</p>' : ''}
      <div class="row gap"><button class="btn primary grow" data-a="saveChore">Save</button>${c.id ? '<button class="btn ghost danger" data-a="rmChore">Delete</button>' : ''}</div>`;
  } else if (sh.type === 'since') {
    const c = sh.c;
    body = `<h2>${c.id ? 'Edit counter' : 'New counter'}</h2><label class="field"><span>Days since…</span><input type="text" id="snName" value="${esc(c.name)}" placeholder="e.g. Call mom"></label>
      <label class="field"><span>Resets</span><select id="snAuto"><option value="">When I tap Reset</option><option value="workout" ${c.auto ? 'selected' : ''}>When I finish a workout</option></select></label>
      <div id="snManual" ${c.auto ? 'hidden' : ''}><label class="field"><span>Kind</span><select id="snKind"><option value="">Good · keep the count low</option><option value="bad" ${c.kind === 'bad' ? 'selected' : ''}>Bad · keep the count high, a reset costs ${SLIP_XP} XP</option></select></label>
        <label class="field"><span>Last time (leave empty for not yet)</span><input type="date" id="snDate" max="${today()}" value="${c.date || ''}"></label></div>
      <p class="muted small">Good counters go from green to red as the days add up. Bad ones start red and turn green.</p>
      <div class="row gap"><button class="btn primary grow" data-a="saveSince">Save</button>${c.id ? '<button class="btn ghost danger" data-a="rmSince">Delete</button>' : ''}</div>`;
  } else if (sh.type === 'water') {
    body = `<h2>Add water</h2>${logTo(sh.date)}<label class="field"><span>Amount (${WU()})</span><input type="number" inputmode="decimal" step="any" min="0" id="wAmt"></label>
      <button class="btn primary" data-a="saveWater">Add to log</button>`;
  } else if (sh.type === 'res') {
    const r = sh.r, ys = [...new Set([thisYear(), thisYear() + 1, r.year])].sort();
    body = `<h2>${r.id ? 'Edit resolution' : 'New resolution'}</h2><label class="field"><span>This year I will…</span><input type="text" id="rsName" value="${esc(r.name)}" placeholder="e.g. Read 12 books"></label>
      <div class="grid2"><label class="field"><span>Year</span><select id="rsYear">${ys.map((y) => `<option ${y === r.year ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
        <label class="field"><span>How many times</span><input type="number" inputmode="numeric" min="1" id="rsGoal" value="${r.goal}"></label></div>
      ${r.id && r.goal > 1 ? `<label class="field"><span>Done so far</span><input type="number" inputmode="numeric" min="0" id="rsN" value="${r.n}"></label>` : ''}
      <p class="muted small">Leave it at 1 for a one-off goal you tick when it is done. Set a number, like 12 books, to count up with a +1 button. Keeping a resolution earns 100 XP.</p>
      <div class="row gap"><button class="btn primary grow" data-a="saveRes">Save</button>${r.id ? '<button class="btn ghost danger" data-a="rmRes">Delete</button>' : ''}</div>`;
  } else if (sh.type === 'addex') {
    body = `<h2>Add exercise</h2><label class="field"><span>Name</span><input type="text" id="newEx" placeholder="e.g. Face Pull"></label><button class="btn primary" data-a="saveAddex">Add</button>`;
  } else if (sh.type === 'summary') {
    const x = sh.ses;
    body = `<div class="center"><div class="seal">${ic('flag')}</div><h2>Mission complete</h2><p class="muted">${esc(x.dayName)}</p></div>
      <div class="stats"><div><b>${doneSets(x)}</b><span>sets</span></div><div><b>${fmt(volume(x))}</b><span>${x.u} lifted</span></div><div><b>${sh.prs}</b><span>titans slain</span></div><div><b>+${sh.xp}</b><span>XP</span></div></div>
      ${sh.ups.length ? `<div class="maxed-tag show">${ic('up')}<b>Leveled up</b><span>${esc(sh.ups.join(', '))}</span></div><p class="muted small center">Add weight to ${sh.ups.length > 1 ? 'these' : 'this one'} next time.</p>` : ''}
      <button class="btn primary" data-a="close">Nice</button>`;
  } else if (sh.type === 'confirm') {
    body = `<h2>${esc(sh.title)}</h2><p class="muted">${esc(sh.msg)}</p>${sh.list?.length ? `<ul class="clist">${sh.list.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
      <div class="row gap"><button class="btn ghost grow" data-a="close">Cancel</button><button class="btn primary danger grow" data-a="confirmYes">${esc(sh.yes)}</button></div>`;
  } else if (sh.type === 'text') {
    body = `<h2>${esc(sh.title)}</h2><p class="muted small">Copying was blocked here. Select the text below and copy it yourself.</p>
      <textarea id="copyBox" readonly rows="8" aria-label="${esc(sh.title)}">${esc(sh.text)}</textarea><button class="btn primary" data-a="close">Done</button>`;
  }
  return `<div class="scrim" data-a="close"></div><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-t" tabindex="-1"><button class="sheet-x" data-a="close" aria-label="Close">${ic('x')}</button>${body.replace('<h2>', '<h2 id="sheet-t">')}</div>`;
}

// Tab icons, drawn for this app: the wall and its gate, crossed blades, a steaming potato, a broom, rank chevrons, a key.
const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const TABS = [
  ['home', svg('<path d="M3 21V9h3V6h3v3h6V6h3v3h3v12Z"/><path d="M10 21v-5a2 2 0 0 1 4 0v5"/>'), 'Home'],
  ['train', svg('<path d="M5 3l11.5 14M19 3L7.5 17"/><path d="M13.5 18.5l5-4M10.5 18.5l-5-4"/><path d="M16.5 17l2.5 3.5M7.5 17L5 20.5"/>'), 'Train'],
  ['food', svg('<ellipse cx="12" cy="15.5" rx="7.5" ry="5" transform="rotate(-12 12 15.5)"/><path d="M9 15h.01M13 17.5h.01M14.5 13.5h.01"/><path d="M9 3.5c1 1-1 2 0 3.5M13.5 2.5c1 1-1 2 0 3.5"/>'), 'Food'],
  ['duties', svg('<path d="M20.5 3.5L12 12"/><path d="M9.5 9.5l5 5-6.5 6.5H3v-5Z"/><path d="M6.5 15.5v5.5M10 14v5"/>'), 'Duties'],
  ['progress', svg('<path d="M5 9.5l7-5 7 5M5 14.5l7-5 7 5M5 19.5l7-5 7 5"/>'), 'Progress'],
  ['settings', svg('<circle cx="7.5" cy="7.5" r="4"/><path d="M10.5 10.5L20 20M15 15l2.5-2.5M18 18l2.5-2.5"/>'), 'Settings'],
];
const VIEWS = { home: vHome, train: vTrain, food: vFood, duties: vDuties, progress: vProgress, settings: vSettings };

// A selector that finds the focused control again after the screen is rebuilt.
function focusKey() {
  const el = document.activeElement;
  const root = el?.closest?.('#sheet, #tabs, #view');
  if (!root) return null;
  if (el.id) return '#' + CSS.escape(el.id);
  const attrs = Object.entries(el.dataset).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="${CSS.escape(v)}"]`).join('');
  return attrs ? `#${root.id} ${el.tagName.toLowerCase()}${attrs}` : null;
}
const refocus = (sel) => { if (sel) try { $(sel)?.focus({ preventScroll: true }); } catch { /* selector no longer matches anything */ } };

function draw() {
  const held = ui.keepFocus ? focusKey() : null;
  const y = window.scrollY, rec = !!ui.recovery, open = !!ui.sheet;
  $('#view').innerHTML = rec ? vRecovery() : VIEWS[tab]();
  $('#sheet').innerHTML = vSheet();
  $('#tabs').innerHTML = rec ? '' : TABS.map(([id, ic, label]) => `<button class="${tab === id ? 'on' : ''}" data-a="tab" data-t="${id}" ${tab === id ? 'aria-current="page"' : ''}><span>${ic}</span>${label}</button>`).join('');
  $('#tabs').hidden = rec;
  document.body.classList.toggle('locked', open);
  $('#view').inert = open; // while a sheet is up, nothing behind it can be reached
  $('#tabs').inert = open;
  window.scrollTo(0, y);
  drawRest();
  if (ui.sheet !== ui.shown) { // a sheet opened, was replaced or closed
    if (open) { if (!ui.shown) ui.invoker = held; $('.sheet').focus({ preventScroll: true }); }
    else { refocus(ui.invoker); ui.invoker = null; }
    ui.shown = ui.sheet;
  } else refocus(held);
  ui.stale = false;
}
const redrawSoon = () => { if (ui.sheet) ui.stale = true; else draw(); }; // never rebuild a sheet somebody is filling in

// ---------- rest timer, midnight and updates ----------
function drawRest() {
  const el = $('#rest');
  if (!el) return;
  const end = activeSession()?.rest || 0, left = end ? Math.ceil((end - Date.now()) / 1000) : 0;
  el.hidden = left <= 0;
  if (left <= 0) return;
  const t = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, b = $('#restT');
  if (b.textContent !== t) b.textContent = t; // only the digits change, so Skip stays put and keeps focus
}

function tick() {
  if (ui.reload && !ui.sheet && !typing() && !ui.progText) { flush(); return location.reload(); } // wait until no draft would be lost
  if (document.hidden || ui.recovery) return;
  const ses = activeSession();
  if (ses?.rest && Date.now() >= ses.rest) { // the deadline lives in the session, so it survives tab switches and reloads
    if (refresh()) return redrawSoon();
    const late = Date.now() - ses.rest > 60000;
    ses.rest = 0;
    if (!late) { navigator.vibrate?.(200); if (tab !== 'train' || ui.sheet) toast('Rest over. Next set.'); }
    persist();
  }
  drawRest();
  if (today() !== ui.day || ui.stale) { // a new day: refresh dates and orders once the user is not mid-entry
    if (ui.sheet || typing()) ui.stale = true;
    else { ui.day = today(); commit(); }
  }
}
setInterval(tick, 500);

// ---------- actions ----------
function addMeal(m, src, date, meal) {
  S.meals.push({ id: uid(), date, ts: Date.now(), name: m.name || 'Meal', kcal: +m.kcal || 0, p: +m.p || 0, c: +m.c || 0, f: +m.f || 0, src, ...(meal ? { meal } : {}) });
}
// Returns null when a number is negative or not a number.
function readMeal(i = '') {
  const v = (k) => $(`[data-mf="${k}${i}"]`)?.value ?? '';
  const m = { name: v('name').trim() };
  for (const k of ['kcal', 'p', 'c', 'f']) {
    const n = v(k).trim() === '' ? 0 : Number(v(k));
    if (!Number.isFinite(n) || n < 0 || n > 100000) return null;
    m[k] = Math.round(n);
  }
  return m;
}
const hasFood = (m) => m.kcal || m.p || m.c || m.f;
function readDayForm() {
  const d = ui.sheet.day;
  d.name = $('#dayName').value.trim() || d.name;
  d.exercises = [...document.querySelectorAll('.ed-row')].map((row, i) => {
    const v = (k) => $(`[data-ef="${k}"]`, row).value, old = d.exercises[i];
    const w = parseFloat(v('weight')), weight = w >= 0 ? w : 0;
    const same = old && weight === wt(old.weight, old.u); // untouched: keep the value and unit it was entered in
    return { id: old?.id || uid(), name: v('name').trim(), sets: Math.min(MAX_SETS, Math.max(1, parseInt(v('sets')) || 1)), reps: v('reps').trim() || '10', weight: same ? old.weight : weight, u: same ? old.u : U(), ts: old?.ts || 0 };
  });
}
function showText(title, text) { openSheet({ type: 'text', title, text }); draw(); $('#copyBox')?.select(); }
async function copyText(t, msg = 'Copied') {
  try { await navigator.clipboard.writeText(t); toast(msg); return true; } catch { return false; }
}
function download(name, text, type) {
  const file = new File([text], name, { type });
  const viaLink = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  if (navigator.canShare?.({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
    // Closing the share sheet is a choice; anything else is a failure, so fall back to a plain download.
    navigator.share({ files: [file] }).catch((err) => { if (err?.name !== 'AbortError') { viaLink(); toast('Sharing failed, so the file was downloaded instead.'); } });
    return;
  }
  viaLink();
}
function summaryMd() {
  const to = today(), from = addDays(to, -41), inRange = (d) => d >= from && d <= to; // 42 days, both ends included
  const byDate = (a, b) => a.date.localeCompare(b.date);
  const L = [`# Training log export (${to})`, '', `Level ${levelInfo(totalXp(S)).lvl}, ${streak(S)}-day streak. All weights in ${U()}.`,
    `Targets: ${S.targets.kcal} kcal, ${S.targets.protein}g protein, ${S.targets.carbs}g carbs, ${S.targets.fat}g fat.`, '', `## Workouts (${from} to ${to})`];
  for (const x of finished(S).filter((s) => inRange(s.date))) {
    L.push('', `### ${x.date} ${x.dayName}`);
    for (const e of x.entries) { const done = e.sets.filter(validSet); if (done.length) L.push(`- ${e.name}: ${done.map((s) => `${wt(+s.w || 0, x.u)}x${s.r}`).join(', ')}`); }
  }
  L.push('', '## Personal records', ...S.prs.filter((p) => inRange(p.date)).map((p) => `- ${p.date} ${p.name}: ${wt(p.w, p.u)}x${p.r}`));
  L.push('', '## Bodyweight', ...S.weights.filter((w) => inRange(w.date)).sort(byDate).map((w) => `- ${w.date}: ${wt(w.w, w.u)}`));
  L.push('', '## Sauna and cold plunge', ...S.recovery.filter((r) => inRange(r.date)).sort(byDate).map((r) => `- ${r.date}: ${REC[r.type].label}, ${r.min} min`));
  L.push('', `## Water by day (${WU()})`);
  for (let d = from; d <= to; d = addDays(d, 1)) { const w = waterOn(S, d); if (w) L.push(`- ${d}: ${wnum(w)}`); }
  if (S.resolutions.length) L.push('', '## Resolutions', ...S.resolutions.map((r) => `- ${r.year} ${r.name}: ${r.goal > 1 ? `${r.n} / ${r.goal}` : resKept(r) ? 'kept' : 'not yet'}${r.done ? ` (kept ${r.done})` : ''}`));
  L.push('', '## House duties');
  for (let d = from; d <= to; d = addDays(d, 1)) { const done = S.choreLog.filter((l) => l.date === d); if (done.length) L.push(`- ${d}: ${done.map((l) => l.name).join(', ')}`); }
  if (S.since.length) L.push('', '## Days since', ...S.since.map((c) => { const n = sinceDays(c); return `- ${c.name}: ${n == null ? 'not yet' : `${n} (last ${sinceDate(c)})`}`; }));
  L.push('', '## Nutrition by day (kcal / protein / carbs / fat)');
  for (let d = from; d <= to; d = addDays(d, 1)) { if (mealsOn(S, d).length) { const t = totals(S, d); L.push(`- ${d}: ${t.kcal} / ${t.p} / ${t.c} / ${t.f}`); } }
  return L.join('\n');
}
function reviewFood(text) {
  let res;
  try { res = parseFood(text); } catch { res = { items: [] }; }
  if (!res.items.length) return toast(res.error || "Couldn't find calories in that text. Copy Claude's whole reply and try again.");
  openSheet({ type: 'review', items: res.items, note: res.note, date: ui.sheet?.date || foodDate() });
  draw();
}
// Every change of sheet goes through here, so a photo preview is always released when its sheet goes away.
function openSheet(sh) {
  if (ui.sheet?.url && ui.sheet !== sh) URL.revokeObjectURL(ui.sheet.url);
  ui.sheet = sh;
}
const closeSheet = () => openSheet(null);

// What a backup holds, for the confirmation before it replaces anything.
function describe(s, dropped) {
  const dates = [...s.sessions, ...s.meals, ...s.weights, ...s.recovery, ...s.water, ...s.choreLog].map((x) => x.date).sort();
  return [`${s.sessions.filter((x) => x.end).length} workouts, ${s.meals.length} food entries, ${s.weights.length} weigh-ins`,
    `Program: ${s.program.name} (${s.program.days.length} days)`,
    dates.length ? `Entries from ${dates[0]} to ${dates.at(-1)}` : 'No entries yet',
    ...(dropped ? [`${dropped} damaged record${dropped > 1 ? 's' : ''} will be left out`] : [])];
}
// Parses and checks a backup in full before offering it. Nothing is touched until the user confirms.
function offerRestore(text, title, yes, done) {
  let cand;
  try { cand = normalizeState(JSON.parse(text)); } catch (err) { return toast(err instanceof SyntaxError ? "That file isn't a Trainer backup." : err.message); }
  openSheet({ type: 'confirm', title, msg: 'It replaces everything currently on this phone. What is here now is kept as an undo copy.', list: describe(cand.state, cand.dropped), yes, run: () => replaceState(cand.state, done) });
  draw();
}

const LIMITS = { // settings fields: [lowest, highest, message]
  'targets.kcal': [1, 20000, 'Enter a calorie target above zero'], 'targets.protein': [1, 2000, 'Enter a protein target above zero'],
  'targets.carbs': [0, 5000, 'Enter grams of carbs, 0 or more'], 'targets.fat': [0, 2000, 'Enter grams of fat, 0 or more'],
  'settings.rest': [0, 3600, 'Rest timer: 0 to 3600 seconds'], 'settings.sauna': [0, 7, 'Days per week: 0 to 7'], 'settings.plunge': [0, 7, 'Days per week: 0 to 7'],
};
// Settings are committed when the field is left, never while it is half typed, and only if the value is valid.
function setting(t) {
  refresh();
  const [a, b] = t.dataset.bind.split('.');
  if (t.dataset.bind === 'profile.units') { S.profile.units = t.value === 'kg' ? 'kg' : 'lb'; return commit(); }
  const lim = LIMITS[t.dataset.bind], n = Math.round(parseFloat(t.value));
  if (t.dataset.bind === 'settings.water') { // entered in the unit shown, kept in ml
    const max = WU() === 'oz' ? 650 : 20000;
    if (!Number.isFinite(n) || n < 0 || n > max) { t.value = wnum(S.settings.water); return toast(`Water goal: 0 to ${max} ${WU()}`); }
    S.settings.water = toMl(n);
    t.value = n;
    return commit(false);
  }
  if (!lim) return;
  if (!Number.isFinite(n) || n < lim[0] || n > lim[1]) { t.value = S[a][b]; return toast(lim[2]); }
  S[a][b] = n;
  t.value = n;
  commit(false);
}

const A = {
  tab({ t }) { tab = t; closeSheet(); draw(); window.scrollTo(0, 0); },
  fuel() { ui.foodDate = null; A.tab({ t: 'food' }); }, // "Fuel today" always opens today
  close() { closeSheet(); draw(); },

  // training
  start({ d }) {
    if (activeSession()) { tab = 'train'; return draw(); }
    const day = S.program.days.find((x) => x.id === d);
    if (!day) return;
    if (!day.exercises.length) return toast('Add an exercise to this day first');
    const u = U();
    const ses = { id: uid(), date: today(), dayId: day.id, dayName: day.name, start: Date.now(), end: null, u, rest: 0, entries: day.exercises.map((e) => {
      // Pre-fill from the last time this lift was done, unless the plan has been changed since: a new prescription wins.
      const last = lastEntry(e.name, null, day.id), fromLast = last && last.ses.start > (e.ts || 0);
      const prev = fromLast ? last.e.sets.filter(validSet) : [];
      return { name: e.name, target: `${e.sets} × ${e.reps}${e.weight ? ` @ ${wt(e.weight, e.u, u)} ${u}` : ''}`, sets: Array.from({ length: e.sets }, (_, i) => {
        const p = prev[i] || prev.at(-1);
        return { id: uid(), w: p ? pre(p.w, last.ses.u, u) : pre(e.weight, e.u, u), r: p ? p.r : parseInt(e.reps) || '', done: false };
      }) };
    }) };
    S.sessions.push(ses);
    S.active = ses.id;
    tab = 'train';
    commit();
    window.scrollTo(0, 0);
  },
  tick({ e, s }) {
    const ses = activeSession(), set = ses?.entries[e]?.sets[s];
    if (!set) return;
    if (validSet(set)) { set.done = false; return commit(); }
    if (!(set.r > 0)) return toast('Enter your reps first');
    if (set.w < 0) return toast("Weight can't be negative. Use 0 for bodyweight moves.");
    set.done = true;
    set.ts = Date.now();
    ses.rest = S.settings.rest > 0 ? Date.now() + S.settings.rest * 1000 : 0;
    commit(); // XP and any PR are settled from the log, so they follow corrections and unticks
  },
  skipRest() { const ses = activeSession(); if (ses) { ses.rest = 0; persist(); } drawRest(); },
  addset({ e }) { const sets = activeSession()?.entries[e]?.sets; if (!sets) return; const l = sets.at(-1); sets.push({ id: uid(), w: l?.w ?? 0, r: l?.r ?? '', done: false }); commit(); },
  rmset({ e }) { const sets = activeSession()?.entries[e]?.sets; if (!sets) return; if (!validSet(sets.at(-1))) sets.pop(); else toast('Untick the last set before removing it'); commit(); },
  addex() { openSheet({ type: 'addex' }); draw(); $('#newEx')?.focus(); },
  saveAddex() {
    const name = $('#newEx').value.trim(), ses = activeSession();
    if (!name || !ses) return;
    const last = lastEntry(name, ses.id, ses.dayId), p = last?.e.sets.filter(validSet).at(-1);
    ses.entries.push({ name, target: '', sets: [{ id: uid(), w: p ? pre(p.w, last.ses.u, ses.u) : 0, r: p?.r ?? '', done: false }] });
    closeSheet(); commit();
  },
  finish() {
    const ses = activeSession();
    if (!ses) return;
    for (const e of ses.entries) for (const x of e.sets) if (x.done && !validSet(x)) x.done = false; // a ticked set whose numbers were cleared is not a set
    if (!doneSets(ses)) { toast('Tick at least one set first, or discard the workout'); return commit(); }
    ses.end = Date.now();
    ses.rest = 0;
    S.active = null;
    grant(S, `wo:x:${ses.id}:done`, 50, 'Workout finished');
    commit(false);
    const mine = S.xp.filter((x) => x.key.includes(`:${ses.id}:`));
    openSheet({ type: 'summary', ses, ups: ses.entries.filter(leveled).map((e) => e.name), prs: S.prs.filter((p) => p.sid === ses.id).length, xp: mine.reduce((a, x) => a + x.amt, 0) });
    draw();
  },
  discard() { openSheet({ type: 'confirm', title: 'Discard this workout?', msg: 'The sets you logged in it are removed, along with the XP and any records they earned.', yes: 'Discard', run: () => { S.sessions = S.sessions.filter((x) => x.id !== S.active); S.active = null; } }); draw(); },
  confirmYes() { const run = ui.sheet.run; closeSheet(); run(); commit(); },
  editday({ d }) { const day = S.program.days.find((x) => x.id === d); if (!day) return; openSheet({ type: 'editday', day: structuredClone(day) }); draw(); },
  // A new day is only a draft until Save: closing the sheet leaves the program untouched.
  addday() { openSheet({ type: 'editday', isNew: true, day: { id: uid(), name: `Day ${S.program.days.length + 1}`, exercises: [{ id: uid(), name: '', sets: 3, reps: '8-10', weight: 0, u: U(), ts: 0 }] } }); draw(); },
  edAdd() { readDayForm(); ui.sheet.day.exercises.push({ id: uid(), name: '', sets: 3, reps: '8-10', weight: 0, u: U(), ts: 0 }); draw(); },
  edRm({ n }) { readDayForm(); ui.sheet.day.exercises.splice(+n, 1); draw(); },
  edSave() {
    readDayForm();
    const d = ui.sheet.day, named = d.exercises.filter((e) => e.name);
    if (!named.length) return toast('Add at least one exercise with a name');
    const i = S.program.days.findIndex((x) => x.id === d.id), was = i >= 0 ? S.program.days[i].exercises : [];
    for (const e of named) { // a changed prescription takes over from the last workout when pre-filling
      const p = was.find((x) => x.id === e.id);
      if (!p || p.sets !== e.sets || p.reps !== e.reps || p.weight !== e.weight || p.u !== e.u) e.ts = Date.now();
    }
    d.exercises = named;
    if (i >= 0) S.program.days[i] = d; else S.program.days.push(d);
    S.sample = false;
    closeSheet(); commit();
  },
  edDelDay() { const id = ui.sheet.day.id; openSheet({ type: 'confirm', title: 'Delete this training day?', msg: 'Past workouts stay in your history.', yes: 'Delete', run: () => { S.program.days = S.program.days.filter((x) => x.id !== id); S.sample = false; } }); draw(); },

  // food
  fday({ n }) { const d = addDays(foodDate(), +n); ui.foodDate = d >= today() ? null : d; draw(); },
  snap() { openSheet({ type: 'snap', file: null, url: null, date: foodDate() }); draw(); },
  manual() { openSheet({ type: 'manual', date: foodDate() }); draw(); },
  async share() {
    const sh = ui.sheet, f = sh.file;
    let copied = true;
    try { await navigator.clipboard.writeText(FOOD_PROMPT); } catch { copied = false; /* the share text still carries it */ }
    const reveal = () => { if (!copied && ui.sheet === sh) { sh.showPrompt = true; draw(); } };
    if (navigator.canShare?.({ files: [f] })) {
      try { await navigator.share({ files: [f], text: FOOD_PROMPT }); } catch (err) {
        if (err?.name !== 'AbortError') { toast('Sharing failed. Open Claude and attach the photo yourself.'); reveal(); } // AbortError: the user closed the share sheet
      }
    } else {
      toast(copied ? 'Sharing is not available here. Request copied: open Claude and attach the photo.' : 'Sharing is not available here. Copy the request shown below, then open Claude and attach the photo.');
      reveal();
      window.open('https://claude.ai/new', '_blank');
    }
  },
  async pasteFood() {
    let text;
    try { text = await navigator.clipboard.readText(); } catch { toast('Paste was blocked. Paste into the box below instead.'); return $('#foodText')?.focus(); }
    reviewFood(text);
  },
  useFoodText() { reviewFood($('#foodText').value); },
  saveReview() {
    const sh = ui.sheet, rows = sh.items.map((_, i) => readMeal(i));
    if (rows.includes(null)) return toast("Numbers can't be negative");
    const items = rows.filter(hasFood);
    if (!items.length) return toast('Enter calories or macros for at least one item');
    const meal = uid(); // everything from one photo is one meal
    items.forEach((m) => addMeal(m, 'claude', sh.date, meal));
    closeSheet(); commit(); toast(`Added to ${prettyDate(sh.date)}`);
  },
  saveManual() {
    const m = readMeal();
    if (!m) return toast("Numbers can't be negative");
    if (!hasFood(m)) return toast('Enter calories or macros');
    addMeal(m, 'manual', ui.sheet.date); closeSheet(); commit();
  },
  again({ id }) { const m = S.meals.find((x) => x.id === id); if (m) { addMeal(m, 'repeat', foodDate()); commit(); toast(`Added ${m.name}`); } },
  delmeal({ id }) { S.meals = S.meals.filter((x) => x.id !== id); commit(); },

  // water
  water({ ml, d }) {
    const v = +ml;
    if (!(v > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(d) || d > today()) return;
    S.water.push({ id: uid(), date: d, ts: Date.now(), ml: v });
    settleWater(S, d); // today is also settled on every commit; an earlier day only here
    navigator.vibrate?.(30);
    commit();
  },
  waterOther({ d }) { openSheet({ type: 'water', date: d }); draw(); $('#wAmt')?.focus(); },
  saveWater() {
    const v = parseFloat($('#wAmt').value), max = WU() === 'oz' ? 170 : 5000;
    if (!(v > 0) || v > max) return toast(`Enter an amount up to ${max} ${WU()}`);
    const d = ui.sheet.date;
    closeSheet(); A.water({ ml: toMl(v), d });
  },
  delWater({ id }) {
    const w = S.water.find((x) => x.id === id);
    if (!w) return;
    S.water = S.water.filter((x) => x !== w);
    settleWater(S, w.date);
    commit();
  },

  // resolutions
  resTick({ id }) {
    const r = S.resolutions.find((x) => x.id === id);
    if (!r) return;
    if (r.goal > 1 && resKept(r)) return A.editRes({ id }); // a finished count is changed in the editor, not by another tap
    r.n = r.goal > 1 ? r.n + 1 : r.n ? 0 : 1;
    if (resKept(r)) r.done = today(); else delete r.done;
    navigator.vibrate?.(30);
    commit();
  },
  addRes({ y }) { openSheet({ type: 'res', r: { name: '', year: +y || resYear(), goal: 1, n: 0 } }); draw(); $('#rsName')?.focus(); },
  editRes({ id }) { const r = S.resolutions.find((x) => x.id === id); if (r) { openSheet({ type: 'res', r: { ...r } }); draw(); } },
  saveRes() {
    const old = ui.sheet.r, name = $('#rsName').value.trim(), goal = Math.round(parseFloat($('#rsGoal').value)), nIn = $('#rsN');
    if (!name) return toast('Say what the resolution is');
    if (!(goal >= 1) || goal > 100000) return toast('How many times: 1 or more');
    const n = nIn ? Math.round(parseFloat(nIn.value)) : goal === 1 || old.goal === 1 ? (resKept(old) ? goal : 0) : old.n; // a ticked one-off stays kept
    if (!(n >= 0) || n > 1000000) return toast('Done so far: 0 or more');
    const r = { id: old.id || uid(), year: +$('#rsYear').value || old.year, name, goal, n };
    if (resKept(r)) r.done = old.done || today();
    const i = S.resolutions.findIndex((x) => x.id === r.id);
    if (i >= 0) S.resolutions[i] = r; else S.resolutions.push(r);
    closeSheet(); commit();
  },
  rmRes() { const id = ui.sheet.r.id; S.resolutions = S.resolutions.filter((x) => x.id !== id); closeSheet(); commit(); },

  // recovery
  rec({ k }) { openSheet({ type: 'rec', k }); draw(); },
  saveRec() {
    const k = ui.sheet.k, min = parseFloat($('#recMin').value), t = recToday(k);
    if (!(min > 0) || min > 600) return toast('Enter how many minutes, more than zero');
    if (t) t.min = min; else S.recovery.push({ id: uid(), date: today(), type: k, min });
    grant(S, `rec:${today()}:${k}`, 20, `${REC[k].label} session`);
    closeSheet(); commit();
  },
  rmRec() { const k = ui.sheet.k; S.recovery = S.recovery.filter((r) => !(r.type === k && r.date === today())); revoke(S, `rec:${today()}:${k}`); closeSheet(); commit(); },

  // house duties
  chore({ id }) {
    const c = S.chores.find((x) => x.id === id), d = today();
    if (!c) return;
    const done = choreEntry(S, c, d);
    if (done) { // untick: take back that one completion and the XP it was paid
      S.choreLog = S.choreLog.filter((l) => l !== done);
      revoke(S, done.key);
    } else {
      const key = choreKey(c, d);
      S.choreLog.push({ date: d, id, name: c.name, xp: c.xp, every: c.every, key });
      grant(S, key, c.xp, `Duty done: ${c.name}`);
      navigator.vibrate?.(30);
    }
    commit();
  },
  addchore() { openSheet({ type: 'chore', c: { name: '', xp: 10, every: 'day' } }); draw(); $('#chName')?.focus(); },
  editchore({ id }) { const c = S.chores.find((x) => x.id === id); if (c) { openSheet({ type: 'chore', c: { ...c } }); draw(); } },
  saveChore() {
    const name = $('#chName').value.trim();
    if (!name) return toast('Give the duty a name');
    const c = { id: ui.sheet.c.id || uid(), name, xp: +$('#chXp').value || 10, every: $('#chEvery').value === 'week' ? 'week' : 'day' };
    const i = S.chores.findIndex((x) => x.id === c.id);
    if (i >= 0) S.chores[i] = c; else S.chores.push(c);
    closeSheet(); commit();
  },
  rmChore() { const id = ui.sheet.c.id; S.chores = S.chores.filter((x) => x.id !== id); closeSheet(); commit(); },

  // days since
  sinceReset({ id }) {
    const c = S.since.find((x) => x.id === id);
    if (!c || c.auto) return;
    const key = `slip:${today()}:${c.id}`;
    if (canUndo(c)) { c.date = c.prev; delete c.prev; revoke(S, key); return commit(); } // a second tap the same day takes the reset back, and its penalty
    c.prev = c.date; c.date = today(); navigator.vibrate?.(30);
    const lost = c.kind === 'bad' && grant(S, key, -SLIP_XP, `Reset: ${c.name}`, { silent: true });
    commit();
    if (lost) toast(`−${SLIP_XP} XP · ${SLIPS[Math.floor(Math.random() * SLIPS.length)]}`, 'slip', 6000);
  },
  addSince() { openSheet({ type: 'since', c: { name: '', date: null } }); draw(); $('#snName')?.focus(); },
  editSince({ id }) { const c = S.since.find((x) => x.id === id); if (c) { openSheet({ type: 'since', c: { ...c } }); draw(); } },
  saveSince() {
    const name = $('#snName').value.trim(), old = ui.sheet.c, v = $('#snDate').value;
    if (!name) return toast('Give the counter a name');
    if (v > today()) return toast("The last time can't be in the future");
    const c = { id: old.id || uid(), name, date: /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null };
    if ($('#snAuto').value === 'workout') { c.auto = 'workout'; c.date = null; }
    else {
      if ($('#snKind').value === 'bad') c.kind = 'bad';
      if ('prev' in old && !old.auto && c.date === old.date) c.prev = old.prev; // date untouched: today's reset can still be undone
    }
    const i = S.since.findIndex((x) => x.id === c.id);
    if (i >= 0) S.since[i] = c; else S.since.push(c);
    closeSheet(); commit();
  },
  rmSince() { const id = ui.sheet.c.id; S.since = S.since.filter((x) => x.id !== id); closeSheet(); commit(); },

  // progress
  weigh() {
    const w = parseFloat($('#bw').value);
    if (!(w > 0) || w > 1500) return toast('Enter your weight');
    S.weights = S.weights.filter((x) => x.date !== today());
    S.weights.push({ date: today(), w, u: U() });
    grant(S, `bw:${today()}`, 10, 'Weigh-in');
    commit();
  },

  // settings
  async copy({ k }) {
    const text = { food: FOOD_PROMPT, rule: PROJECT_RULE, program: PROGRAM_PROMPT }[k], sh = ui.sheet;
    if (await copyText(text, 'Copied. Paste it into Claude.')) return;
    if (sh?.type === 'snap') { if (ui.sheet === sh) { sh.showPrompt = true; draw(); toast('Could not copy. Select the request shown below instead.'); } }
    else if (!ui.sheet) showText('Request for Claude', text);
  },
  async pasteInto({ target }) { try { ui.progText = $('#' + target).value = await navigator.clipboard.readText(); } catch { toast('Paste was blocked. Long-press the box and choose Paste.'); } },
  // Nothing is replaced until the whole change has been shown and confirmed, including anything that was skipped.
  importProgram() {
    const j = extractJson($('#progText').value);
    if (!j) return toast("Couldn't read that. Paste Claude's whole reply.");
    const said = String(j.units ?? j.unit ?? ''), units = /^k/i.test(said) ? 'kg' : /^(lb|pound)/i.test(said) ? 'lb' : U();
    let res;
    try { res = normalizeProgram(j, units, S.program.days); } catch (err) { return toast(err.message); }
    const p = res.program, t = j.targets && typeof j.targets === 'object' ? j.targets : {}, tg = {};
    for (const [k, a] of [['kcal', t.kcal ?? t.calories], ['protein', t.protein], ['carbs', t.carbs], ['fat', t.fat]]) if (+a > 0 && +a < 20000) tg[k] = Math.round(+a);
    const bw = +j.bodyweight > 0 && +j.bodyweight < 1500 && !S.weights.some((w) => w.date === today()) ? +j.bodyweight : 0;
    const list = [`${p.days.length} training days, ${p.days.reduce((a, d) => a + d.exercises.length, 0)} exercises, weights in ${units}`,
      `Replaces ${S.program.name} (${S.program.days.length} days). Your workout history stays.`,
      ...(Object.keys(tg).length ? [`Sets daily targets: ${Object.entries(tg).map(([k, v]) => `${v}${k === 'kcal' ? ' kcal' : 'g ' + k}`).join(', ')}`] : []),
      ...(bw ? [`Logs today's bodyweight: ${bw} ${units}`] : []), ...res.notes];
    openSheet({ type: 'confirm', title: `Import ${p.name}?`, msg: res.notes.length ? 'Part of the pasted plan could not be used as written. Check the list before replacing your program.' : 'Check the change before replacing your program.', list, yes: res.notes.length ? 'Import anyway' : 'Import', run: () => {
      S.program = p;
      S.sample = false;
      Object.assign(S.targets, tg);
      if (bw && !S.weights.some((w) => w.date === today())) S.weights.push({ date: today(), w: bw, u: units });
      ui.progText = '';
      tab = 'train';
      toast(`Imported ${p.days.length} training days`);
    } });
    draw();
  },
  // For a stuck copy: fetch the new version first, and only then reload. The offline copy is never thrown away,
  // and nothing outside this app is touched.
  async update() {
    if (!('serviceWorker' in navigator) || location.protocol !== 'https:') return location.reload();
    if (navigator.onLine === false) return toast("You're offline. Keeping the copy on this phone.");
    toast('Fetching the latest version…');
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      await reg?.update();
    } catch { return toast("Couldn't reach the server. Keeping the copy on this phone."); }
    flush();
    location.replace(location.pathname + '?v=' + Date.now());
  },
  exportMd() { download(`training-log-${today()}.md`, summaryMd(), 'text/markdown'); },
  exportJson() { download(`trainer-backup-${today()}.json`, JSON.stringify(S), 'application/json'); },
  reset() { openSheet({ type: 'confirm', title: 'Erase everything?', msg: 'All workouts, food logs, XP and your program are removed. Export a backup first if you might want them.', yes: 'Erase', run: () => replaceState(defaults(), 'Erased.') }); draw(); },
  undoReplace() { offerRestore(stashed(), 'Bring back the previous log?', 'Bring it back', 'Previous log is back.'); },
  dropUndo() { openSheet({ type: 'confirm', title: 'Delete the undo copy?', msg: 'The log that was replaced by your last restore or erase is removed for good. Your current log is not affected.', yes: 'Delete', run: dropStash }); draw(); },
  retrySave() { persist(); toast(ui.unsaved ? 'Still not saving. Export a backup.' : 'Saved.'); },

  // recovery screen
  retryLoad() { location.reload(); },
  saveRaw() { download(`trainer-saved-data-${today()}.txt`, ui.recovery?.raw ?? '', 'text/plain'); },
  fresh() { openSheet({ type: 'confirm', title: 'Start fresh?', msg: 'Trainer starts again with an empty log. Download the saved data first if you have not: it may still be repairable.', yes: 'Start fresh', run: () => replaceState(defaults(), 'Started fresh.') }); draw(); },
};

// ---------- events ----------
const NAV = new Set(['tab', 'fuel', 'close']); // safe to run on a screen that turned out to be out of date
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-a]');
  if (!el || el.disabled) return;
  if (el.tagName === 'A') ev.preventDefault();
  if (el.matches('section[data-a]') && ev.target.closest('button,input,a')) return;
  const name = el.dataset.a;
  flush();
  // Another tab changed the log: this screen was showing old data, so show the new data instead of acting on the old.
  if (refresh() && (ui.recovery || (!ui.sheet && !NAV.has(name)))) { draw(); return toast(OTHER_TAB); }
  ui.keepFocus = ev.detail === 0; // keyboard activation keeps its place; a tap must not reopen the on-screen keyboard
  try { A[name]?.(el.dataset); } finally { ui.keepFocus = true; }
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && ui.sheet) { ev.preventDefault(); return A.close(); }
  if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches?.('section[data-a]')) { ev.preventDefault(); ev.target.click(); } // cards that act as links
});

document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.dataset.i) { // live set fields: saved as you type, no redraw
    if (refresh()) { draw(); return toast(OTHER_TAB); }
    const set = activeSession()?.entries[t.dataset.e]?.sets[t.dataset.s];
    if (!set) return;
    const v = parseFloat(t.value);
    set[t.dataset.i] = Number.isFinite(v) ? v : '';
    if (!set.done) return saveSoon();
    commit(false); // a ticked set was corrected: settle its XP and any record now
    const ok = validSet(set), row = t.closest('.set');
    row.classList.toggle('done', ok);
    const g = ok ? shortBy(activeSession().entries[t.dataset.e], set) : '';
    row.classList.toggle('short', g === 'short');
    row.classList.toggle('miss', g === 'miss');
    row.closest('.card').classList.toggle('maxed', leveled(activeSession().entries[t.dataset.e]));
    $('.tick', row).setAttribute('aria-pressed', ok);
  } else if (t.dataset.bind === 'profile.name') { refresh(); S.profile.name = t.value; saveSoon(); }
  else if (t.id === 'progText') ui.progText = t.value;
  else if (t.id === 'foodText' && ui.sheet) ui.sheet.text = t.value;
});

document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.id === 'photo' && t.files[0]) {
    if (ui.sheet.url) URL.revokeObjectURL(ui.sheet.url);
    ui.sheet.file = t.files[0];
    ui.sheet.url = URL.createObjectURL(t.files[0]);
    draw();
  } else if (t.id === 'snAuto') { $('#snManual').hidden = t.value === 'workout'; }
  else if (t.id === 'chartEx') { ui.chartEx = t.value; draw(); }
  else if (t.dataset.bind && t.dataset.bind !== 'profile.name') setting(t);
  else if (t.id === 'restore' && t.files[0]) {
    t.files[0].text().then((txt) => offerRestore(txt, 'Restore this backup?', 'Restore', 'Backup restored.'), () => toast('Could not read that file.'));
    t.value = '';
  }
});

// Coming back to the front: pick up anything another tab saved, then settle rewards for the current day.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return flush();
  const changed = refresh();
  if (ui.recovery) return draw();
  if (ui.sheet) { if (changed) ui.stale = true; return; }
  commit(tab !== 'settings' || changed);
});
window.addEventListener('pagehide', flush);
window.addEventListener('storage', (ev) => {
  if (ev.storageArea !== localStorage || ui.unsaved || ui.recovery || !foreignWrite(ev)) return;
  adopt();
  redrawSoon();
});

navigator.storage?.persist?.();
// Updates: check for a new version at launch and whenever the app comes back to the front. Once it is ready the page
// reloads, but only when no sheet is open and nothing is being typed (see tick), so a draft is never thrown away.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) ui.reload = true; });
}
commit();
