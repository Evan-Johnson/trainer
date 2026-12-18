import { load, save, defaults, uid, today, addDays, weekStart, prettyDate, normalizeProgram, extractJson, parseFood } from './store.js';
import { levelInfo, totalXp, xpOn, grant, takePending, evaluate, dailyQuests, weeklyChallenges, ACHIEVEMENTS, RANKS, recDays, weekDays, choreDone, choreKey, dailyChores, weeklyChores, choresDoneOn, choresClear, streak, totals, mealsOn, finished, doneSets, volume } from './game.js';

let S = load();
let tab = 'home';
const ui = { foodDate: today(), sheet: null, chartEx: null, restEnd: 0 };

const $ = (q, r = document) => r.querySelector(q);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Math.round(n).toLocaleString();
const U = () => S.profile.units;
const VERSION = '1.6';

const FOOD_PROMPT = 'Estimate the calories and macros for the food in this photo. Reply with ONLY a JSON code block and no other text, in exactly this shape: {"items":[{"name":"Grilled chicken breast (6 oz)","kcal":280,"p":52,"c":0,"f":6}]} Use one item per distinct food. All numbers are whole numbers; p, c and f are grams of protein, carbs and fat. If a portion size is unclear, make your best estimate.';
const PROJECT_RULE = 'Standing rule for food photos: whenever I send a photo of food or a menu item with no other question, estimate its calories and macros and reply with ONLY a JSON code block in exactly this shape, so I can paste it into my tracker app: {"items":[{"name":"Grilled chicken breast (6 oz)","kcal":280,"p":52,"c":0,"f":6}]} Use one item per distinct food, whole numbers, with p, c and f in grams.';
const PROGRAM_PROMPT = 'Write out my current training program with my current working weights as ONLY a JSON code block and no other text, in exactly this shape: {"name":"Program name","targets":{"kcal":2400,"protein":180,"carbs":240,"fat":75},"bodyweight":185,"days":[{"name":"Push","exercises":[{"name":"Bench Press","sets":3,"reps":"6-8","weight":185}]}]} Include every training day and every exercise. "weight" is the load I am currently using (0 for bodyweight moves). "targets" are my current daily calorie and macro targets, and "bodyweight" is my latest weigh-in.';

// ---------- helpers ----------
const activeSession = () => S.sessions.find((x) => x.id === S.active) || null;
const exKey = (n) => n.toLowerCase().trim();
const REC = { sauna: { icon: '♨️', label: 'Sauna', min: 15 }, plunge: { icon: '🧊', label: 'Cold plunge', min: 3 } };
const recToday = (k) => S.recovery.find((r) => r.type === k && r.date === today());

function nextDay() {
  const days = S.program.days;
  const last = finished(S).at(-1);
  const i = last ? days.findIndex((d) => d.id === last.dayId) : -1;
  return days[(i + 1) % days.length] || null;
}

function lastEntry(name, notId) {
  for (let i = S.sessions.length - 1; i >= 0; i--) {
    const ses = S.sessions[i];
    if (ses.id === notId) continue;
    const e = ses.entries.find((x) => exKey(x.name) === exKey(name) && x.sets.some((y) => y.done));
    if (e) return e;
  }
  return null;
}

function toast(msg, cls = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + cls;
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 3200);
}

function commit(render = true) {
  const before = levelInfo(totalXp(S));
  evaluate(S);
  save(S);
  for (const g of takePending()) toast(`+${g.amt} XP  ${g.why}`, 'xp');
  const after = levelInfo(totalXp(S));
  if (after.lvl > before.lvl) levelUp(after, after.rank > before.rank);
  if (render) draw();
}

function levelUp(li, promoted) {
  const el = document.createElement('div');
  el.className = 'levelup';
  el.innerHTML = `<div><div class="lu-small">${promoted ? 'PROMOTED' : 'LEVEL UP'}</div><div class="lu-num">${li.lvl}</div><div class="lu-title">${esc(li.title)}</div></div>`;
  document.body.append(el);
  navigator.vibrate?.([80, 60, 160]);
  setTimeout(() => el.remove(), 2400);
}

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
    return `<div class="quest ${q.done ? 'done' : ''}"><div class="q-ic">${q.done ? '✓' : weekly ? '★' : '◆'}</div>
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
      <div class="streak" title="Day streak">🔥 <b>${st}</b></div></div>
    <div class="lvl"><div class="lvl-badge">${li.lvl}</div><div class="grow">
      <div class="row between"><b>${esc(li.title)}</b><span class="muted small">${fmt(li.cur)} / ${fmt(li.need)} XP</span></div>
      ${bar(li.cur, li.need, 'xpbar')}<div class="muted small">+${fmt(xpOn(S, today()))} XP today${li.next ? ` · ${esc(li.next.title)} at level ${li.next.lvl}` : ''}</div></div></div>
  </header>
  ${S.sample ? `<div class="note">You're looking at a sample program. Load your real one in <a href="#" data-a="tab" data-t="settings">Settings → Import from Claude</a>.</div>` : ''}
  <section class="card">
    <div class="row between"><h2>${act ? 'Workout in progress' : 'Next workout'}</h2><span class="muted small">${esc(S.program.name)}</span></div>
    ${act ? `<p>${esc(act.dayName)} · ${doneSets(act)} sets logged</p><button class="btn primary" data-a="tab" data-t="train">Resume</button>`
      : nd ? `<p><b>${esc(nd.name)}</b> <span class="muted">· ${nd.exercises.length} exercises</span></p><p class="muted small">${nd.exercises.map((e) => esc(e.name)).join(' · ')}</p>
        <button class="btn primary" data-a="start" data-d="${nd.id}">Start workout</button>` : '<p class="muted">No program yet.</p>'}
  </section>
  <section class="card" data-a="tab" data-t="food">
    <div class="row between"><h2>Fuel today</h2><span class="muted small">${fmt(t.kcal)} / ${fmt(tg.kcal)} kcal</span></div>
    ${bar(t.kcal, tg.kcal, 'kcal')}
    <div class="macros">
      <div><span class="small muted">Protein</span>${bar(t.p, tg.protein, 'p')}<span class="small">${fmt(t.p)} / ${tg.protein}g</span></div>
      <div><span class="small muted">Carbs</span>${bar(t.c, tg.carbs, 'c')}<span class="small">${fmt(t.c)} / ${tg.carbs}g</span></div>
      <div><span class="small muted">Fat</span>${bar(t.f, tg.fat, 'f')}<span class="small">${fmt(t.f)} / ${tg.fat}g</span></div>
    </div>
  </section>
  <section class="card"><div class="row between"><h2>Recovery</h2><span class="muted small">days this week</span></div>
    <div class="grid2">${Object.entries(REC).map(([k, r]) => { const t = recToday(k), goal = Math.round(+S.settings[k]) || 0, n = recDays(S, k, Array.from({ length: 7 }, (_, i) => addDays(weekStart(), i)));
      return `<button class="btn rec ${t ? 'primary' : 'ghost'}" data-a="rec" data-k="${k}"><span>${r.icon} ${r.label}</span><span class="small">${n}${goal ? ' / ' + goal : ''} · ${t ? `${t.min} min today` : 'tap to log'}</span></button>`; }).join('')}</div></section>
  ${S.chores.length ? (() => { const dc = dailyChores(S), n = choresDoneOn(S, today()), wk = weeklyChores(S), wn = wk.filter((c) => choreDone(S, c)).length;
    return `<section class="card" data-a="tab" data-t="duties"><div class="row between"><h2>House duties</h2><span class="muted small">${dc.length ? `${n} / ${dc.length} today` : ''}${dc.length && wk.length ? ' · ' : ''}${wk.length ? `${wn} / ${wk.length} this week` : ''}</span></div>
    ${dc.length ? bar(n, dc.length) : bar(wn, wk.length)}<div class="muted small">${choresClear(S) ? 'Inspection passed for today.' : 'Tap to tick off chores for XP.'}</div></section>`; })() : ''}
  <section class="card"><h2>Daily orders</h2>${questList(dailyQuests(S))}<div class="muted small">Finish all three for a +50 XP bonus.</div></section>
  <section class="card"><h2>Weekly missions</h2>${questList(weeklyChallenges(S), true)}</section>`;
}

function vSession(ses) {
  const xp = S.xp.filter((x) => x.key.includes(`:${ses.id}:`)).reduce((a, x) => a + x.amt, 0);
  return `
  <header class="row between pad"><div><div class="muted small">${prettyDate(ses.date)} · +${xp} XP so far</div><h1>${esc(ses.dayName)}</h1></div>
    <button class="btn primary" data-a="finish">Finish</button></header>
  <div id="rest" class="rest" hidden></div>
  ${ses.entries.map((e, ei) => {
    const last = lastEntry(e.name, ses.id);
    const lastTxt = last ? 'Last: ' + last.sets.filter((x) => x.done).map((x) => `${x.w}×${x.r}`).join(', ') : 'First time logging this';
    return `<section class="card"><div class="row between"><h2>${esc(e.name)}</h2><span class="muted small">${esc(e.target || '')}</span></div>
      <div class="muted small">${esc(lastTxt)}</div>
      <div class="set-head"><span></span><span>${U()}</span><span></span><span>reps</span><span></span></div>
      ${e.sets.map((x, si) => `<div class="set ${x.done ? 'done' : ''}"><span class="n">${si + 1}</span>
        <input type="number" inputmode="decimal" step="any" value="${x.w ?? ''}" data-i="w" data-e="${ei}" data-s="${si}" aria-label="${esc(e.name)} set ${si + 1} weight">
        <span class="x">×</span>
        <input type="number" inputmode="numeric" value="${x.r ?? ''}" data-i="r" data-e="${ei}" data-s="${si}" aria-label="${esc(e.name)} set ${si + 1} reps">
        <button class="tick" data-a="tick" data-e="${ei}" data-s="${si}" aria-label="Mark set ${si + 1} done" aria-pressed="${!!x.done}">✓</button></div>`).join('')}
      <div class="row gap"><button class="btn ghost small" data-a="addset" data-e="${ei}">+ Set</button>
        ${e.sets.length > 1 ? `<button class="btn ghost small" data-a="rmset" data-e="${ei}">− Set</button>` : ''}</div></section>`;
  }).join('')}
  <div class="row gap pad"><button class="btn ghost" data-a="addex">+ Add exercise</button><button class="btn ghost danger" data-a="discard">Discard workout</button></div>`;
}

function vTrain() {
  const act = activeSession();
  if (act) return vSession(act);
  const nd = nextDay(), hist = finished(S).slice(-8).reverse();
  return `
  <header class="pad"><div class="muted small">Program</div><h1>${esc(S.program.name)}</h1></header>
  ${S.program.days.map((d) => `<section class="card ${nd && d.id === nd.id ? 'next' : ''}">
    <div class="row between"><h2>${esc(d.name)}</h2>${nd && d.id === nd.id ? '<span class="pill">Up next</span>' : ''}</div>
    <table class="plan">${d.exercises.map((e) => `<tr><td>${esc(e.name)}</td><td>${e.sets} × ${esc(e.reps)}</td><td>${e.weight ? e.weight + ' ' + U() : 'BW'}</td></tr>`).join('')}</table>
    <div class="row gap"><button class="btn primary" data-a="start" data-d="${d.id}">Start</button><button class="btn ghost" data-a="editday" data-d="${d.id}">Edit</button></div></section>`).join('')}
  <div class="pad"><button class="btn ghost" data-a="addday">+ Add training day</button></div>
  <section class="card"><h2>Recent workouts</h2>${hist.length ? hist.map((x) => `<div class="hist"><div><b>${esc(x.dayName)}</b><div class="muted small">${prettyDate(x.date)}</div></div>
    <div class="small right">${doneSets(x)} sets<br><span class="muted">${fmt(volume(x))} ${U()}</span></div></div>`).join('') : '<p class="muted">Nothing logged yet. Your first workout earns the Enlisted badge.</p>'}</section>`;
}

function vFood() {
  const d = ui.foodDate, t = totals(S, d), tg = S.targets, meals = mealsOn(S, d);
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
  <div class="row gap pad"><button class="btn primary grow" data-a="snap">📷 Photo with Claude</button><button class="btn ghost" data-a="manual">+ Manual</button></div>
  ${recent.length ? `<div class="chips pad">${recent.map((m) => `<button class="chip" data-a="again" data-id="${m.id}">+ ${esc(m.name)}</button>`).join('')}</div>` : ''}
  <section class="card"><h2>Logged</h2>${meals.length ? meals.map((m) => `<div class="hist"><div><b>${esc(m.name)}</b>
    <div class="muted small">P ${m.p} · C ${m.c} · F ${m.f}</div></div><div class="row gap"><b>${fmt(m.kcal)}</b>
    <button class="btn ghost small" data-a="delmeal" data-id="${m.id}" aria-label="Delete ${esc(m.name)}">✕</button></div></div>`).join('') : '<p class="muted">Nothing logged for this day.</p>'}</section>`;
}

function choreRows(list) {
  return list.map((c) => { const done = choreDone(S, c);
    return `<div class="chore ${done ? 'done' : ''}" data-a="chore" data-id="${c.id}"><button class="tick" aria-label="Mark ${esc(c.name)} done" aria-pressed="${done}">✓</button>
      <div class="ch-t">${esc(c.name)}</div><div class="q-xp">+${c.xp}</div>
      <button class="btn ghost small" data-a="editchore" data-id="${c.id}" aria-label="Edit ${esc(c.name)}">✎</button></div>`; }).join('');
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
  ${dc.length ? `<section class="card"><div class="row between"><h2>This week</h2><span class="muted small">daily duties done</span></div>
    <div class="week7">${weekDays().map((x) => `<div class="${choresClear(S, x) ? 'clear' : ''} ${x === d ? 'now' : ''} ${x > d ? 'future' : ''}"><span>${new Date(x + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'narrow' })}</span><b>${x > d ? '·' : choresDoneOn(S, x)}</b></div>`).join('')}</div></section>` : ''}`;
}

function vProgress() {
  const li = levelInfo(totalXp(S));
  const ws = [...S.weights].sort((a, b) => a.date.localeCompare(b.date));
  const names = [...new Set(S.sessions.flatMap((x) => x.entries.filter((e) => e.sets.some((y) => y.done)).map((e) => e.name)))];
  const sel = names.includes(ui.chartEx) ? ui.chartEx : names[0];
  const exPts = sel ? S.sessions.map((x) => {
    const e = x.entries.find((y) => exKey(y.name) === exKey(sel));
    const best = e ? Math.max(0, ...e.sets.filter((y) => y.done).map((y) => (y.w ? y.w * (1 + y.r / 30) : y.r))) : 0;
    return best ? { x: x.date.slice(5), y: best } : null;
  }).filter(Boolean) : [];
  return `
  <header class="pad"><div class="muted small">Level ${li.lvl} · ${esc(li.title)}</div><h1>Progress</h1></header>
  <section class="card stats"><div><b>${finished(S).length}</b><span>workouts</span></div><div><b>${S.prs.length}</b><span>titans slain</span></div>
    <div><b>${streak(S)}</b><span>day streak</span></div><div><b>${fmt(totalXp(S))}</b><span>total XP</span></div></section>
  <section class="card"><h2>Ranks</h2><div class="ranks">${RANKS.map(([lv, name], i) => `<div class="rank ${i < li.rank ? 'past' : i === li.rank ? 'now' : ''}"><span class="r-dot">${i <= li.rank ? '✓' : ''}</span><b>${esc(name)}</b><span class="muted small">Level ${lv}</span></div>`).join('')}</div></section>
  <section class="card"><h2>Bodyweight</h2>
    <div class="row gap"><input id="bw" type="number" inputmode="decimal" step="any" placeholder="Today's weight (${U()})" aria-label="Today's bodyweight" value="${S.weights.find((w) => w.date === today())?.w ?? ''}">
      <button class="btn primary" data-a="weigh">Log</button></div>
    <div class="c-weight">${lineChart(ws.slice(-60).map((w) => ({ x: w.date.slice(5), y: w.w })))}</div></section>
  <section class="card"><h2>Strength</h2>${sel ? `<select id="chartEx" aria-label="Exercise">${names.map((n) => `<option ${n === sel ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
    <div class="muted small">Estimated one-rep max per session</div><div class="c-str">${lineChart(exPts)}</div>` : '<p class="muted">Finish a workout to see strength trends.</p>'}</section>
  <section class="card"><h2>Titans slain <span class="muted small">personal records</span></h2>${S.prs.length ? S.prs.slice(-8).reverse().map((p) => `<div class="hist"><b>${esc(p.name)}</b><span>${p.w ? p.w + ' ' + U() + ' × ' : ''}${p.r} <span class="muted small">${prettyDate(p.date)}</span></span></div>`).join('') : '<p class="muted">Beat a previous best on any lift to slay a titan (+50 XP).</p>'}</section>
  <section class="card"><h2>Badges <span class="muted small">${Object.keys(S.ach).length} / ${ACHIEVEMENTS.length}</span></h2>
    <div class="badges">${ACHIEVEMENTS.map((a) => `<div class="badge ${S.ach[a.id] ? 'on' : ''}"><div class="b-ic">${a.icon}</div><b>${esc(a.t)}</b><span class="muted small">${esc(a.d)}</span></div>`).join('')}</div></section>`;
}

function vSettings() {
  const tg = S.targets;
  const f = (label, path, val, type = 'number') => `<label class="field"><span>${label}</span><input type="${type}" ${type === 'number' ? 'inputmode="numeric"' : ''} value="${esc(val)}" data-bind="${path}"></label>`;
  return `
  <header class="pad"><h1>Settings</h1></header>
  <section class="card"><h2>Import from Claude</h2>
    <p class="muted small">1. Copy the request. 2. Paste it into your Evan's Personal Trainer project in the Claude app. 3. Copy Claude's reply and paste it below.</p>
    <button class="btn ghost" data-a="copy" data-k="program">Copy request for Claude</button>
    <textarea id="progText" rows="4" placeholder="Paste Claude's reply here" aria-label="Claude's reply"></textarea>
    <div class="row gap"><button class="btn ghost" data-a="pasteInto" data-target="progText">Paste</button><button class="btn primary" data-a="importProgram">Import program</button></div></section>
  <section class="card"><h2>Food photos</h2>
    <p class="muted small">Optional: add this rule to your Claude project's instructions so any food photo you send there comes back ready to paste.</p>
    <button class="btn ghost" data-a="copy" data-k="rule">Copy project rule</button></section>
  <section class="card"><h2>Daily targets</h2><div class="grid2">${f('Calories', 'targets.kcal', tg.kcal)}${f('Protein (g)', 'targets.protein', tg.protein)}${f('Carbs (g)', 'targets.carbs', tg.carbs)}${f('Fat (g)', 'targets.fat', tg.fat)}</div></section>
  <section class="card"><h2>Weekly recovery goals</h2><p class="muted small">Days per week. Set to 0 to turn a goal off.</p><div class="grid2">${f('Sauna days', 'settings.sauna', S.settings.sauna)}${f('Cold plunge days', 'settings.plunge', S.settings.plunge)}</div></section>
  <section class="card"><h2>Profile</h2><div class="grid2">${f('Name', 'profile.name', S.profile.name, 'text')}${f('Rest timer (sec)', 'settings.rest', S.settings.rest)}</div>
    <label class="field"><span>Units</span><select data-bind="profile.units"><option ${U() === 'lb' ? 'selected' : ''}>lb</option><option ${U() === 'kg' ? 'selected' : ''}>kg</option></select></label></section>
  <section class="card"><h2>Backup and review</h2>
    <p class="muted small">Your data lives only on this phone. Export a backup regularly; the summary is written for uploading to your Claude project.</p>
    <div class="col gap"><button class="btn ghost" data-a="exportMd">Export summary for Claude</button><button class="btn ghost" data-a="exportJson">Export full backup</button>
      <label class="btn ghost">Restore from backup<input id="restore" type="file" accept="application/json,.json" hidden></label>
      <button class="btn ghost danger" data-a="reset">Erase everything</button></div></section>
  <div class="center pad"><button class="btn ghost small" data-a="update">Get latest version</button><p class="muted small">Version ${VERSION} · your logs are kept</p></div>`;
}

// ---------- sheets ----------
function mealForm(m = {}, i = '') {
  const n = (k, label) => `<label class="field"><span>${label}</span><input type="number" inputmode="numeric" data-mf="${k}${i}" value="${m[k] ?? ''}"></label>`;
  return `<label class="field"><span>Name</span><input type="text" data-mf="name${i}" value="${esc(m.name || '')}" placeholder="e.g. Chicken burrito bowl"></label>
    <div class="grid4">${n('kcal', 'kcal')}${n('p', 'Protein')}${n('c', 'Carbs')}${n('f', 'Fat')}</div>`;
}

function vSheet() {
  const sh = ui.sheet;
  if (!sh) return '';
  let body = '';
  if (sh.type === 'snap') {
    body = `<h2>Photo with Claude</h2>
      <ol class="steps">
        <li><b>Take or pick the photo</b><label class="btn ghost">${sh.file ? 'Change photo' : '📷 Choose photo'}<input id="photo" type="file" accept="image/*" hidden></label>
          ${sh.url ? `<img class="thumb" src="${sh.url}" alt="Selected food photo">` : ''}</li>
        <li><b>Send it to Claude</b><span class="muted small">The request is copied for you. If Claude shows only the photo, paste the request and send.</span>
          <button class="btn primary" data-a="share" ${sh.file ? '' : 'disabled'}>Send to Claude</button>
          <button class="btn ghost small" data-a="copy" data-k="food">Just copy the request</button></li>
        <li><b>Copy Claude's reply, then come back</b>
          <button class="btn primary" data-a="pasteFood">Paste reply</button>
          <textarea id="foodText" rows="3" placeholder="Or paste Claude's reply here" aria-label="Claude's reply"></textarea>
          <button class="btn ghost small" data-a="useFoodText">Use this text</button></li>
      </ol>`;
  } else if (sh.type === 'review') {
    body = `<h2>Check and save</h2><p class="muted small">Claude's numbers are estimates. Adjust anything that looks off.</p>
      ${sh.items.map((m, i) => `<div class="review">${mealForm(m, i)}</div>`).join('')}
      <button class="btn primary" data-a="saveReview">Add ${sh.items.length > 1 ? `${sh.items.length} items` : 'to log'}</button>`;
  } else if (sh.type === 'manual') {
    body = `<h2>Add food</h2>${mealForm()}<button class="btn primary" data-a="saveManual">Add to log</button>`;
  } else if (sh.type === 'editday') {
    const d = sh.day;
    body = `<h2>Edit day</h2><label class="field"><span>Day name</span><input type="text" id="dayName" value="${esc(d.name)}"></label>
      <div class="ed-head"><span>Exercise</span><span>Sets</span><span>Reps</span><span>${U()}</span><span></span></div>
      ${d.exercises.map((e, i) => `<div class="ed-row" data-row="${i}"><input type="text" data-ef="name" value="${esc(e.name)}" aria-label="Exercise name">
        <input type="number" inputmode="numeric" data-ef="sets" value="${e.sets}" aria-label="Sets"><input type="text" data-ef="reps" value="${esc(e.reps)}" aria-label="Reps">
        <input type="number" inputmode="decimal" step="any" data-ef="weight" value="${e.weight}" aria-label="Weight"><button class="btn ghost small" data-a="edRm" data-n="${i}" aria-label="Remove ${esc(e.name)}">✕</button></div>`).join('')}
      <button class="btn ghost" data-a="edAdd">+ Exercise</button>
      <div class="row gap"><button class="btn primary grow" data-a="edSave">Save</button><button class="btn ghost danger" data-a="edDelDay">Delete day</button></div>`;
  } else if (sh.type === 'rec') {
    const r = REC[sh.k], t = recToday(sh.k);
    body = `<h2>${r.icon} ${r.label}</h2><label class="field"><span>Minutes</span><input type="number" inputmode="decimal" step="any" id="recMin" value="${t ? t.min : r.min}"></label>
      <div class="row gap"><button class="btn primary grow" data-a="saveRec">${t ? 'Update' : 'Log session'}</button>${t ? '<button class="btn ghost danger" data-a="rmRec">Remove</button>' : ''}</div>`;
  } else if (sh.type === 'chore') {
    const c = sh.c, opt = (v, label, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${label}</option>`;
    body = `<h2>${c.id ? 'Edit duty' : 'New duty'}</h2><label class="field"><span>Chore</span><input type="text" id="chName" value="${esc(c.name)}" placeholder="e.g. Water the plants"></label>
      <div class="grid2"><label class="field"><span>Effort</span><select id="chXp">${opt(10, 'Quick · 10 XP', c.xp)}${opt(20, 'Standard · 20 XP', c.xp)}${opt(30, 'Big job · 30 XP', c.xp)}</select></label>
        <label class="field"><span>Repeats</span><select id="chEvery">${opt('day', 'Every day', c.every)}${opt('week', 'Once a week', c.every)}</select></label></div>
      <div class="row gap"><button class="btn primary grow" data-a="saveChore">Save</button>${c.id ? '<button class="btn ghost danger" data-a="rmChore">Delete</button>' : ''}</div>`;
  } else if (sh.type === 'addex') {
    body = `<h2>Add exercise</h2><label class="field"><span>Name</span><input type="text" id="newEx" placeholder="e.g. Face Pull"></label><button class="btn primary" data-a="saveAddex">Add</button>`;
  } else if (sh.type === 'summary') {
    const x = sh.ses;
    body = `<div class="center"><div class="b-ic big">💪</div><h2>Mission complete</h2><p class="muted">${esc(x.dayName)}</p></div>
      <div class="stats"><div><b>${doneSets(x)}</b><span>sets</span></div><div><b>${fmt(volume(x))}</b><span>${U()} lifted</span></div><div><b>${sh.prs}</b><span>titans slain</span></div><div><b>+${sh.xp}</b><span>XP</span></div></div>
      <button class="btn primary" data-a="close">Nice</button>`;
  } else if (sh.type === 'confirm') {
    body = `<h2>${esc(sh.title)}</h2><p class="muted">${esc(sh.msg)}</p><div class="row gap"><button class="btn ghost grow" data-a="close">Cancel</button><button class="btn primary danger grow" data-a="confirmYes">${esc(sh.yes)}</button></div>`;
  }
  return `<div class="scrim" data-a="close"></div><div class="sheet" role="dialog" aria-modal="true"><button class="sheet-x" data-a="close" aria-label="Close">✕</button>${body}</div>`;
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

function draw() {
  const y = window.scrollY;
  $('#view').innerHTML = VIEWS[tab]();
  $('#sheet').innerHTML = vSheet();
  $('#tabs').innerHTML = TABS.map(([id, ic, label]) => `<button class="${tab === id ? 'on' : ''}" data-a="tab" data-t="${id}" ${tab === id ? 'aria-current="page"' : ''}><span>${ic}</span>${label}</button>`).join('');
  document.body.classList.toggle('locked', !!ui.sheet);
  window.scrollTo(0, y);
  tickRest();
}

// ---------- rest timer ----------
function tickRest() {
  const el = $('#rest');
  if (!el) return;
  const left = Math.ceil((ui.restEnd - Date.now()) / 1000);
  if (left <= 0) {
    if (!el.hidden && ui.restEnd) navigator.vibrate?.(200);
    el.hidden = true;
    ui.restEnd = 0;
    return;
  }
  el.hidden = false;
  el.innerHTML = `Rest <b>${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</b> <button class="btn ghost small" data-a="skipRest">Skip</button>`;
}
setInterval(tickRest, 500);

// ---------- actions ----------
function addMeal(m, src) {
  S.meals.push({ id: uid(), date: ui.foodDate, ts: Date.now(), name: m.name || 'Meal', kcal: +m.kcal || 0, p: +m.p || 0, c: +m.c || 0, f: +m.f || 0, src });
}
function readMeal(i = '') {
  const v = (k) => $(`[data-mf="${k}${i}"]`)?.value ?? '';
  return { name: v('name').trim(), kcal: Math.round(+v('kcal') || 0), p: Math.round(+v('p') || 0), c: Math.round(+v('c') || 0), f: Math.round(+v('f') || 0) };
}
function readDayForm() {
  const d = ui.sheet.day;
  d.name = $('#dayName').value.trim() || d.name;
  d.exercises = [...document.querySelectorAll('.ed-row')].map((row, i) => {
    const v = (k) => $(`[data-ef="${k}"]`, row).value;
    return { id: d.exercises[i]?.id || uid(), name: v('name').trim() || 'Exercise', sets: Math.max(1, parseInt(v('sets')) || 1), reps: v('reps').trim() || '10', weight: parseFloat(v('weight')) || 0 };
  });
}
async function copyText(t, msg = 'Copied') {
  try { await navigator.clipboard.writeText(t); toast(msg); return true; } catch { toast('Could not copy. Long-press to copy instead.'); return false; }
}
function download(name, text, type) {
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) { navigator.share({ files: [file] }).catch(() => {}); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function summaryMd() {
  const from = addDays(today(), -42);
  const L = [`# Training log export (${today()})`, '', `Level ${levelInfo(totalXp(S)).lvl}, ${streak(S)}-day streak. Units: ${U()}.`,
    `Targets: ${S.targets.kcal} kcal, ${S.targets.protein}g protein, ${S.targets.carbs}g carbs, ${S.targets.fat}g fat.`, '', '## Workouts (last 6 weeks)'];
  for (const x of finished(S).filter((s) => s.date >= from)) {
    L.push('', `### ${x.date} ${x.dayName}`);
    for (const e of x.entries) { const done = e.sets.filter((s) => s.done); if (done.length) L.push(`- ${e.name}: ${done.map((s) => `${s.w}x${s.r}`).join(', ')}`); }
  }
  L.push('', '## Personal records', ...S.prs.filter((p) => p.date >= from).map((p) => `- ${p.date} ${p.name}: ${p.w}x${p.r}`));
  L.push('', '## Bodyweight', ...S.weights.filter((w) => w.date >= from).sort((a, b) => a.date.localeCompare(b.date)).map((w) => `- ${w.date}: ${w.w}`));
  L.push('', '## Sauna and cold plunge', ...S.recovery.filter((r) => r.date >= from).sort((a, b) => a.date.localeCompare(b.date)).map((r) => `- ${r.date}: ${REC[r.type].label}, ${r.min} min`));
  L.push('', '## House duties');
  for (let d = from; d <= today(); d = addDays(d, 1)) { const done = S.choreLog.filter((l) => l.date === d); if (done.length) L.push(`- ${d}: ${done.map((l) => l.name).join(', ')}`); }
  L.push('', '## Nutrition by day (kcal / protein / carbs / fat)');
  for (let d = from; d <= today(); d = addDays(d, 1)) { const t = totals(S, d); if (t.kcal) L.push(`- ${d}: ${t.kcal} / ${t.p} / ${t.c} / ${t.f}`); }
  return L.join('\n');
}
function reviewFood(text) {
  const items = parseFood(text);
  if (!items.length) return toast("Couldn't find calories in that text. Copy Claude's whole reply and try again.");
  ui.sheet = { type: 'review', items };
  draw();
}
function closeSheet() {
  if (ui.sheet?.url) URL.revokeObjectURL(ui.sheet.url);
  ui.sheet = null;
}

const A = {
  tab({ t }) { tab = t; closeSheet(); draw(); window.scrollTo(0, 0); },
  close() { closeSheet(); draw(); },

  // training
  start({ d }) {
    if (S.active) { tab = 'train'; return draw(); }
    const day = S.program.days.find((x) => x.id === d);
    if (!day) return;
    const ses = { id: uid(), date: today(), dayId: day.id, dayName: day.name, start: Date.now(), end: null, entries: day.exercises.map((e) => {
      const last = lastEntry(e.name)?.sets.filter((x) => x.done) || [];
      return { name: e.name, target: `${e.sets} × ${e.reps}`, sets: Array.from({ length: e.sets }, (_, i) => {
        const p = last[i] || last.at(-1);
        return { w: p ? p.w : e.weight, r: p ? p.r : parseInt(e.reps) || '', done: false };
      }) };
    }) };
    S.sessions.push(ses);
    S.active = ses.id;
    tab = 'train';
    commit();
    window.scrollTo(0, 0);
  },
  tick({ e, s }) {
    const ses = activeSession(), ent = ses.entries[e], set = ent.sets[s];
    if (set.done) { set.done = false; return commit(); }
    if (!(set.r > 0)) return toast('Enter your reps first');
    set.done = true;
    set.ts = Date.now();
    grant(S, `set:${ses.id}:${e}:${s}`, 5, 'Set logged', true);
    const score = set.w > 0 ? set.w * (1 + set.r / 30) : set.r * 0.01, k = exKey(ent.name), b = S.best[k];
    if (!b || score > b.score + 0.001) {
      if (b && b.sid !== ses.id) {
        S.prs.push({ date: ses.date, name: ent.name, w: set.w || 0, r: set.r, sid: ses.id });
        grant(S, `pr:${ses.id}:${e}:${s}`, 50, `Titan slain! PR: ${ent.name} ${set.w ? set.w + '×' : ''}${set.r}`);
        navigator.vibrate?.([60, 40, 60]);
      }
      S.best[k] = { score, w: set.w || 0, r: set.r, date: ses.date, sid: b && b.sid !== ses.id ? 'pr' : ses.id };
    }
    ui.restEnd = Date.now() + (+S.settings.rest || 0) * 1000;
    commit();
  },
  skipRest() { ui.restEnd = 0; tickRest(); $('#rest').hidden = true; },
  addset({ e }) { const sets = activeSession().entries[e].sets, l = sets.at(-1); sets.push({ w: l?.w ?? 0, r: l?.r ?? '', done: false }); commit(); },
  rmset({ e }) { const sets = activeSession().entries[e].sets; if (!sets.at(-1).done) sets.pop(); else toast('Untick the last set before removing it'); commit(); },
  addex() { ui.sheet = { type: 'addex' }; draw(); $('#newEx')?.focus(); },
  saveAddex() {
    const name = $('#newEx').value.trim();
    if (!name) return;
    const last = lastEntry(name)?.sets.filter((x) => x.done).at(-1);
    activeSession().entries.push({ name, target: '', sets: [{ w: last?.w ?? 0, r: last?.r ?? '', done: false }] });
    closeSheet(); commit();
  },
  finish() {
    const ses = activeSession();
    if (!doneSets(ses)) return toast('Tick at least one set first, or discard the workout');
    ses.end = Date.now();
    S.active = null;
    ui.restEnd = 0;
    grant(S, `wo:x:${ses.id}:done`, 50, 'Workout finished');
    commit(false);
    const mine = S.xp.filter((x) => x.key.includes(`:${ses.id}:`));
    ui.sheet = { type: 'summary', ses, prs: S.prs.filter((p) => p.sid === ses.id).length, xp: mine.reduce((a, x) => a + x.amt, 0) };
    draw();
  },
  discard() { ui.sheet = { type: 'confirm', title: 'Discard this workout?', msg: 'The sets you logged in it will be removed.', yes: 'Discard', run: () => { S.sessions = S.sessions.filter((x) => x.id !== S.active); S.active = null; ui.restEnd = 0; } }; draw(); },
  confirmYes() { const run = ui.sheet.run; closeSheet(); run(); commit(); },
  editday({ d }) { ui.sheet = { type: 'editday', day: structuredClone(S.program.days.find((x) => x.id === d)) }; draw(); },
  addday() { const day = { id: uid(), name: `Day ${S.program.days.length + 1}`, exercises: [{ id: uid(), name: 'New exercise', sets: 3, reps: '8-10', weight: 0 }] }; S.program.days.push(day); save(S); ui.sheet = { type: 'editday', day: structuredClone(day) }; draw(); },
  edAdd() { readDayForm(); ui.sheet.day.exercises.push({ id: uid(), name: '', sets: 3, reps: '8-10', weight: 0 }); draw(); },
  edRm({ n }) { readDayForm(); ui.sheet.day.exercises.splice(+n, 1); draw(); },
  edSave() { readDayForm(); const d = ui.sheet.day, i = S.program.days.findIndex((x) => x.id === d.id); S.program.days[i] = d; S.sample = false; closeSheet(); commit(); },
  edDelDay() { const id = ui.sheet.day.id; ui.sheet = { type: 'confirm', title: 'Delete this training day?', msg: 'Past workouts stay in your history.', yes: 'Delete', run: () => { S.program.days = S.program.days.filter((x) => x.id !== id); } }; draw(); },

  // food
  fday({ n }) { const d = addDays(ui.foodDate, +n); if (d <= today()) ui.foodDate = d; draw(); },
  snap() { ui.sheet = { type: 'snap', file: null, url: null }; draw(); },
  manual() { ui.sheet = { type: 'manual' }; draw(); },
  async share() {
    const f = ui.sheet.file;
    try { await navigator.clipboard.writeText(FOOD_PROMPT); } catch { /* the share text still carries it */ }
    if (navigator.canShare?.({ files: [f] })) {
      try { await navigator.share({ files: [f], text: FOOD_PROMPT }); } catch { /* user closed the share sheet */ }
    } else {
      toast('Sharing is not available here. Request copied: open Claude and attach the photo.');
      window.open('https://claude.ai/new', '_blank');
    }
  },
  async pasteFood() {
    try { reviewFood(await navigator.clipboard.readText()); } catch { toast('Paste was blocked. Paste into the box below instead.'); $('#foodText')?.focus(); }
  },
  useFoodText() { reviewFood($('#foodText').value); },
  saveReview() { ui.sheet.items.map((_, i) => readMeal(i)).filter((m) => m.kcal || m.p || m.c || m.f).forEach((m) => addMeal(m, 'claude')); closeSheet(); commit(); toast('Added to your log'); },
  saveManual() { const m = readMeal(); if (!(m.kcal || m.p || m.c || m.f)) return toast('Enter calories or macros'); addMeal(m, 'manual'); closeSheet(); commit(); },
  again({ id }) { const m = S.meals.find((x) => x.id === id); if (m) { addMeal(m, 'repeat'); commit(); toast(`Added ${m.name}`); } },
  delmeal({ id }) { S.meals = S.meals.filter((x) => x.id !== id); commit(); },

  // recovery
  rec({ k }) { ui.sheet = { type: 'rec', k }; draw(); },
  saveRec() {
    const k = ui.sheet.k, min = Math.max(0, parseFloat($('#recMin').value) || 0), t = recToday(k);
    if (t) t.min = min; else S.recovery.push({ id: uid(), date: today(), type: k, min });
    grant(S, `rec:${today()}:${k}`, 20, `${REC[k].label} session`);
    closeSheet(); commit();
  },
  rmRec() { const k = ui.sheet.k; S.recovery = S.recovery.filter((r) => !(r.type === k && r.date === today())); closeSheet(); commit(); },

  // house duties
  chore({ id }) {
    const c = S.chores.find((x) => x.id === id), d = today();
    if (!c) return;
    if (choreDone(S, c, d)) { // untick: take the entry and its XP back
      const wk = c.every === 'week';
      S.choreLog = S.choreLog.filter((l) => !(l.id === id && (wk ? weekStart(l.date) === weekStart(d) : l.date === d)));
      S.xp = S.xp.filter((x) => x.key !== choreKey(c, d));
    } else {
      S.choreLog.push({ date: d, id, name: c.name, xp: c.xp });
      grant(S, choreKey(c, d), c.xp, `Duty done: ${c.name}`);
      navigator.vibrate?.(30);
    }
    commit();
  },
  addchore() { ui.sheet = { type: 'chore', c: { name: '', xp: 10, every: 'day' } }; draw(); $('#chName')?.focus(); },
  editchore({ id }) { const c = S.chores.find((x) => x.id === id); if (c) { ui.sheet = { type: 'chore', c: { ...c } }; draw(); } },
  saveChore() {
    const name = $('#chName').value.trim();
    if (!name) return toast('Give the duty a name');
    const c = { id: ui.sheet.c.id || uid(), name, xp: +$('#chXp').value || 10, every: $('#chEvery').value === 'week' ? 'week' : 'day' };
    const i = S.chores.findIndex((x) => x.id === c.id);
    if (i >= 0) S.chores[i] = c; else S.chores.push(c);
    closeSheet(); commit();
  },
  rmChore() { const id = ui.sheet.c.id; S.chores = S.chores.filter((x) => x.id !== id); closeSheet(); commit(); },

  // progress
  weigh() {
    const w = parseFloat($('#bw').value);
    if (!(w > 0)) return toast('Enter your weight');
    S.weights = S.weights.filter((x) => x.date !== today());
    S.weights.push({ date: today(), w });
    grant(S, `bw:${today()}`, 10, 'Weigh-in');
    commit();
  },

  // settings
  copy({ k }) { copyText({ food: FOOD_PROMPT, rule: PROJECT_RULE, program: PROGRAM_PROMPT }[k], 'Copied. Paste it into Claude.'); },
  async pasteInto({ target }) { try { $('#' + target).value = await navigator.clipboard.readText(); } catch { toast('Paste was blocked. Long-press the box and choose Paste.'); } },
  importProgram() {
    const j = extractJson($('#progText').value);
    if (!j) return toast("Couldn't read that. Paste Claude's whole reply.");
    try {
      S.program = normalizeProgram(j);
      S.sample = false;
      const t = j.targets || {};
      for (const [k, a] of [['kcal', t.kcal ?? t.calories], ['protein', t.protein], ['carbs', t.carbs], ['fat', t.fat]]) if (+a > 0) S.targets[k] = Math.round(+a);
      if (+j.bodyweight > 0 && !S.weights.some((w) => w.date === today())) S.weights.push({ date: today(), w: +j.bodyweight });
      commit();
      toast(`Imported ${S.program.days.length} training days`);
      tab = 'train'; draw(); window.scrollTo(0, 0);
    } catch (err) { toast(err.message); }
  },
  // Escape hatch for a stuck copy: drop the saved app files (not your data) and load fresh from the site.
  async update() {
    toast('Fetching the latest version…');
    try {
      const regs = await navigator.serviceWorker?.getRegistrations?.() || [];
      await Promise.all(regs.map((r) => r.unregister()));
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch { /* reload anyway */ }
    location.replace(location.pathname + '?v=' + Date.now());
  },
  exportMd() { download(`training-log-${today()}.md`, summaryMd(), 'text/markdown'); },
  exportJson() { download(`trainer-backup-${today()}.json`, JSON.stringify(S), 'application/json'); },
  reset() { ui.sheet = { type: 'confirm', title: 'Erase everything?', msg: 'All workouts, food logs, XP and your program are deleted from this phone. Export a backup first if you might want them.', yes: 'Erase', run: () => { S = defaults(); } }; draw(); },
};

// ---------- events ----------
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-a]');
  if (!el || el.disabled) return;
  if (el.tagName === 'A') ev.preventDefault();
  if (el.matches('section[data-a]') && ev.target.closest('button,input,a')) return;
  A[el.dataset.a]?.(el.dataset);
});

document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.dataset.i) { // live set fields: saved as you type, no redraw
    const set = activeSession()?.entries[t.dataset.e]?.sets[t.dataset.s];
    if (set) { set[t.dataset.i] = t.value === '' ? '' : parseFloat(t.value); save(S); }
  } else if (t.dataset.bind) {
    const [a, b] = t.dataset.bind.split('.');
    S[a][b] = t.type === 'number' ? Math.max(0, parseFloat(t.value) || 0) : t.value;
    save(S);
  }
});

document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.id === 'photo' && t.files[0]) {
    if (ui.sheet.url) URL.revokeObjectURL(ui.sheet.url);
    ui.sheet.file = t.files[0];
    ui.sheet.url = URL.createObjectURL(t.files[0]);
    draw();
  } else if (t.id === 'chartEx') { ui.chartEx = t.value; draw(); }
  else if (t.dataset.bind === 'profile.units') draw();
  else if (t.id === 'restore' && t.files[0]) {
    t.files[0].text().then((txt) => {
      const j = JSON.parse(txt);
      if (!j.program || !Array.isArray(j.sessions)) throw new Error();
      ui.sheet = { type: 'confirm', title: 'Restore this backup?', msg: 'It replaces everything currently on this phone.', yes: 'Restore', run: () => { save(j); S = load(); } };
      draw();
    }).catch(() => toast("That file isn't a trainer backup"));
  }
});

document.addEventListener('visibilitychange', () => { if (!document.hidden && !ui.sheet && tab !== 'settings') commit(); });

navigator.storage?.persist?.();
// Updates: check for a new version at launch and whenever the app comes back to the front, and reload once it is ready.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); });
}
commit();
