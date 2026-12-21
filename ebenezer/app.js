(() => {
'use strict';

const KEY = 'ebenezer.v1';
const SB_URL = 'https://hdbqxeffrpkthmxnwucd.supabase.co';
const SB_KEY = 'sb_publishable_6u_WNJdWPA1w5LblrfYXuQ_ei_jg227';
const ME_KEY = 'ebenezer.me', STEPS_KEY = 'ebenezer.steps';
const LOCK_AFTER = 5 * 60 * 1000; // ask for the PIN again after 5 minutes away

// Scripture quotations are from the ESV.
const SECTIONS = [
  { title: 'Remember', verse: 'Till now the LORD has helped us.', ref: '1 Samuel 7:12', questions: [
    { id: 'q1', who: 'together', text: "Where did we clearly see God's faithfulness this year?", hint: 'A day you can point to' },
    { id: 'q2', who: 'together', text: 'Which prayer was answered, and which are we still waiting on?',
      fields: [['a', 'Answered'], ['b', 'Still waiting']] },
    { id: 'q3', who: 'each', text: 'What was your high point, and your hardest moment?',
      fields: [['a', 'High point'], ['b', 'Hardest moment']] },
    { id: 'q4', who: 'each', text: 'One way I saw {other} grow this year', plain: 'One way I saw you grow this year' },
  ]},
  { title: 'Reflect', verse: 'Search me, O God, and know my heart!', ref: 'Psalm 139:23', questions: [
    { id: 'q5', who: 'each', text: 'When did you feel most loved by {other} this year?', plain: 'When I felt most loved by you' },
    { id: 'q6', who: 'each', text: "What's one thing {other} could do better for you?", plain: 'One thing you could do better for me' },
    { id: 'q7', who: 'each', text: 'What crowded out what matters most?', hint: 'God, us, rest' },
    { id: 'q15', who: 'each', text: 'When it got hard, what did you reach for?', hint: 'Work, the phone, food, being right, God',
      plain: 'What I reached for when it got hard' },
    { id: 'q8', who: 'each', text: 'Is anything unspoken or unforgiven that we should lay down before the new year?',
      plain: 'Anything to lay down before the new year', skip: 'Nothing this year', then: 'mend' },
  ]},
  { title: 'Rejoice', verse: 'The LORD has done great things for us; we are glad.', ref: 'Psalm 126:3', questions: [
    { id: 'q9', who: 'each', text: 'One word for our year', short: true },
    { id: 'q10', who: 'each', text: "The memory we'll still talk about in ten years" },
    { id: 'q11', who: 'together', text: 'The verse, song or sermon that carried us' },
  ]},
  { title: 'Look ahead', verse: 'Behold, I am doing a new thing; now it springs forth, do you not perceive it?', ref: 'Isaiah 43:19', questions: [
    { id: 'q12', who: 'together', text: 'How did we do with what we promised last year?', needsPrev: true },
    { id: 'q13', who: 'together', text: 'What do we sense God inviting us into next year?' },
    { id: 'q16', who: 'together', text: 'Who will we look after next year?', hint: 'One person or one family, by name' },
  ]},
  { title: 'Pray', verse: 'Pour out your heart before him; God is a refuge for us.', ref: 'Psalm 62:8', questions: [
    { id: 'q14', who: 'each', text: 'What will you pray for {other} next year?', plain: 'What I will pray for you',
      hint: 'Their work and health, and who they are becoming', then: 'pray' },
    { id: 'p1', who: 'each', text: 'Write your prayer', plain: 'Our prayers', done: 'Amen',
      hint: 'Thank him. Ask him. Name things, and say it the way you talk.' },
  ]},
  { title: 'The covenant', verse: 'A threefold cord is not quickly broken.', ref: 'Ecclesiastes 4:12', questions: [
    { id: 'c_verse', who: 'together', text: 'Our verse for the year', fields: [['a', 'The words'], ['b', 'Where they are found']] },
    { id: 'c_habit', who: 'together', text: "One habit we'll keep together", hint: 'Praying together on Sunday nights, say' },
    { id: 'c_promise', who: 'each', text: 'My promise to {other}', plain: 'My promise to you', hint: 'Small enough to start in January' },
  ]},
];
const ALL_Q = SECTIONS.flatMap(s => s.questions);

const STONES = [
  'M9 44C6 24 27 9 58 8c31-1 53 13 53 35 0 21-22 30-53 30C30 73 12 64 9 44Z',
  'M8 40C9 20 32 7 61 9c29 2 50 15 50 34 0 20-24 29-52 29C29 72 7 61 8 40Z',
  'M11 46C7 27 24 11 55 9c33-2 56 12 55 33-1 21-21 31-52 31-28 0-43-9-47-27Z',
];

let state = { names: [], years: {} };
let view = { name: 'home' };
const app = document.getElementById('app');

// ---- PIN gate and online store (Supabase) ----
// Answers live online and are readable only with the PIN. The phone keeps only
// who is holding it and which step each year is on.
let gate = 'checking', pin = null, pinMsg = '';
const storedMe = localStorage.getItem(ME_KEY);
let me = storedMe === '0' || storedMe === '1' ? Number(storedMe) : null;
let sent = {}, pending = {}, inflight = {}, pushTimer = null, hiddenAt = 0;
localStorage.removeItem(KEY); // answers are no longer kept on the phone

async function rpc(fn, body) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { apikey: SB_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  if (!r.ok) throw new Error(`${fn} ${r.status}`);
  return r.json();
}

// One row per piece, so two phones never overwrite each other's answers.
function flatten(s) {
  const out = {};
  if (s.names.length) out.names = s.names;
  Object.values(s.years).forEach(y => {
    out[`y:${y.year}`] = { year: y.year, startedAt: y.startedAt, sealed: y.sealed };
    Object.entries(y.answers).forEach(([id, a]) => {
      if (Array.isArray(a)) a.forEach((v, p) => { if (v) out[`a:${y.year}:${id}:${p}`] = v; });
      else if (a) out[`a:${y.year}:${id}`] = a;
    });
  });
  return out;
}
function localSteps() { try { return JSON.parse(localStorage.getItem(STEPS_KEY)) || {}; } catch (e) { return {}; } }
function unflatten(m, old) {
  const s = { names: m.names || [], years: {} }, ls = localSteps();
  Object.entries(m).forEach(([k, v]) => {
    if (k.startsWith('y:')) s.years[v.year] = Object.assign({}, v, { answers: {},
      step: (old.years[v.year] && old.years[v.year].step) || ls[v.year] || 0 });
  });
  Object.entries(m).forEach(([k, v]) => {
    if (!k.startsWith('a:')) return;
    const [, yr, id, p] = k.split(':');
    const y = s.years[yr];
    if (!y) return;
    if (p === undefined) y.answers[id] = v;
    else {
      if (!y.answers[id]) y.answers[id] = [{ vals: {} }, { vals: {} }];
      y.answers[id][Number(p)] = v;
    }
  });
  return s;
}
const blank = v => !!(v && v.vals && !v.skipped && !Object.values(v.vals).some(x => String(x || '').trim()));
const mine = k => { const m = k.match(/^a:\d+:\w+:(\d)$/); return !m || Number(m[1]) === me; };
const shape = s => JSON.stringify(Object.entries(flatten(s)).filter(([, v]) => !blank(v)).sort());

function save(all) {
  localStorage.setItem(STEPS_KEY, JSON.stringify(Object.fromEntries(Object.values(state.years).map(y => [y.year, y.step || 0]))));
  Object.entries(flatten(state)).forEach(([k, v]) => {
    if (!all && !mine(k)) return;
    const j = JSON.stringify(v), base = k in inflight ? inflight[k] : sent[k];
    if (base === j || (base === undefined && blank(v))) delete pending[k];
    else pending[k] = j;
  });
  clearTimeout(pushTimer);
  pushTimer = setTimeout(push, 400);
}
async function push() {
  if (!pin || !Object.keys(pending).length) return;
  inflight = pending; pending = {};
  const items = {};
  Object.entries(inflight).forEach(([k, j]) => { items[k] = JSON.parse(j); });
  try {
    if (!await rpc('eb_put', { p_pin: pin, p_items: items })) throw new Error('refused');
    Object.assign(sent, inflight); inflight = {};
    syncNote('');
  } catch (e) {
    pending = Object.assign(inflight, pending); inflight = {};
    syncNote('Not saved yet. Trying again…');
    clearTimeout(pushTimer);
    pushTimer = setTimeout(push, 3000);
  }
}
function syncNote(t) { document.getElementById('sync').textContent = t; }

// Pull the other phone's answers every few seconds.
async function poll() {
  if (gate !== 'open' || document.hidden) return;
  let m;
  try { m = await rpc('eb_get', { p_pin: pin }); } catch (e) { return; }
  if (!m || gate !== 'open') return;
  Object.keys(m).forEach(k => { sent[k] = JSON.stringify(m[k]); });
  const merged = Object.assign({}, m);
  Object.entries(Object.assign({}, inflight, pending)).forEach(([k, j]) => { merged[k] = JSON.parse(j); });
  const next = unflatten(merged, state);
  if (shape(next) === shape(state)) return;
  state = next;
  const a = document.activeElement;
  if (!(a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && app.contains(a))) render();
}

async function boot() {
  gate = 'checking'; render();
  try { gate = (await rpc('eb_status')) ? 'pin' : 'setpin'; } catch (e) { gate = 'offline'; }
  render();
}
async function unlock(p) {
  const m = await rpc('eb_get', { p_pin: p });
  if (!m) return false;
  pin = p; gate = 'open'; pinMsg = '';
  sent = {}; pending = {}; inflight = {};
  Object.keys(m).forEach(k => { sent[k] = JSON.stringify(m[k]); });
  state = unflatten(m, { names: [], years: {} });
  go('home');
  return true;
}
function lock() {
  pin = null; gate = 'pin'; pinMsg = '';
  state = { names: [], years: {} };
  go('home');
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); clearTimeout(pushTimer); push(); }
  else if (gate === 'open' && Date.now() - hiddenAt > LOCK_AFTER) lock();
  else poll();
});

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fieldsOf = q => q.fields || [['a', '']];
const sealedYears = () => Object.values(state.years).filter(y => y.sealed).sort((a, b) => b.year - a.year);
const prevSealed = year => sealedYears().find(y => y.year < year) || null;

function defaultYear() {
  const d = new Date();
  return d.getMonth() <= 1 ? d.getFullYear() - 1 : d.getFullYear();
}

function buildSteps(year) {
  const prev = prevSealed(year);
  const steps = [];
  if (prev) steps.push({ type: 'last', prev });
  SECTIONS.forEach(sec => {
    steps.push({ type: 'intro', sec });
    sec.questions.forEach(q => {
      if (q.needsPrev && !prev) return;
      if (q.who === 'together') {
        steps.push({ type: 'answer', q, sec, person: null });
      } else {
        // Each of you answers on your own phone; the reveal waits for both.
        steps.push({ type: 'answer', q, sec, person: me });
        steps.push({ type: 'reveal', q, sec });
      }
      if (q.then === 'pray') steps.push({ type: 'pray', sec });
      if (q.then === 'mend' && said(year, q)) steps.push({ type: 'mend', sec });
    });
  });
  steps.push({ type: 'seal', sec: SECTIONS[SECTIONS.length - 1] });
  return steps;
}

// ---- answers ----
// True once either of you has written something for a question you could have skipped.
function said(year, q) {
  const a = state.years[year] && state.years[year].answers[q.id];
  return Array.isArray(a) && a.some(s => s && !s.skipped && complete(q, s));
}
function slot(y, q, person, create) {
  if (q.who === 'together') {
    if (!y.answers[q.id] && create) y.answers[q.id] = { vals: {} };
    return y.answers[q.id];
  }
  if (!y.answers[q.id] && create) y.answers[q.id] = [{ vals: {} }, { vals: {} }];
  return y.answers[q.id] && y.answers[q.id][person];
}
function complete(q, s) {
  return !!s && (s.skipped || fieldsOf(q).every(([id]) => (s.vals[id] || '').trim()));
}
function answerHtml(q, s) {
  if (!s) return '';
  if (s.skipped) return `<p class="ans muted">${esc(q.skip)}</p>`;
  return fieldsOf(q).map(([id, label]) =>
    `${label ? `<p class="label">${esc(label)}</p>` : ''}<p class="ans">${esc((s.vals[id] || '').trim())}</p>`).join('');
}
const val = (y, id, person, field = 'a') => {
  const a = y.answers[id];
  const s = Array.isArray(a) ? a[person] : a;
  return s && !s.skipped ? (s.vals[field] || '').trim() : '';
};
const verseRef = y => val(y, 'c_verse', null, 'b');
const wordsOf = y => [val(y, 'q9', 0), val(y, 'q9', 1)].filter(Boolean).join(' · ');

// ---- pieces ----
function stoneSvg(year) {
  return `<svg class="stone" viewBox="0 0 120 80" aria-hidden="true"><path d="${STONES[year % STONES.length]}"/><text x="60" y="48" text-anchor="middle">${year}</text></svg>`;
}
function covenantHtml(y) {
  return `
    <blockquote class="verse">${esc(val(y, 'c_verse'))}</blockquote><p class="ref">${esc(verseRef(y))}</p>
    <p class="label">Together</p><p class="ans">${esc(val(y, 'c_habit'))}</p>
    ${[0, 1].map(p => `<p class="label">${esc(state.names[p])}</p><p class="ans">${esc(val(y, 'c_promise', p))}</p>`).join('')}`;
}
function sealedOn(y) {
  return new Date(y.sealed.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

// ---- views ----
function render() {
  const vy = state.years[view.year];
  if (view.name === 'flow' && !vy) view = { name: 'home' };
  else if (view.name === 'flow' && vy.sealed) view = { name: 'laid', year: view.year };
  const v = view.name;
  document.body.className = v;
  app.innerHTML = (gate !== 'open' ? gateView
    : state.names.length < 2 ? setupView
    : me === null ? whoView
    : v === 'flow' ? flowView
    : v === 'year' ? yearView
    : v === 'sheet' ? sheetView
    : v === 'laid' ? laidView
    : v === 'pick' ? pickView
    : homeView)();
  app.querySelectorAll('textarea').forEach(grow);
  window.scrollTo(0, 0);
  const first = app.querySelector('[data-focus]');
  if (first) first.focus({ preventScroll: true });
}

const MARK = `<svg class="mark" viewBox="0 0 100 130" role="img" aria-label="C and S">
  <path class="mark-stone" d="M19 117C12 86 13 42 29 21c11-13 32-14 43-2 16 18 18 61 11 98-21 4-44 4-64 0Z"/>
  <path class="mark-ground" d="M4 119c5-1 10-1.5 15-2M83 117c5 0 9 1 13 2"/>
  <text x="50" y="55" text-anchor="middle">C</text>
  <text class="amp" x="50" y="76" text-anchor="middle">&amp;</text>
  <text x="50" y="105" text-anchor="middle">S</text></svg>`;

function masthead() {
  return `<header class="mast">${MARK}<h1>Ebenezer</h1>
    <p class="verse">Till now the LORD has helped us.</p><p class="ref">1 Samuel 7:12</p></header>`;
}

function gateView() {
  if (gate === 'checking') return `${masthead()}<p class="foot small">Opening…</p>`;
  if (gate === 'offline') return `${masthead()}<p class="foot small">Can't reach the server.</p>
    <div class="actions"><button class="btn" data-act="retry">Try again</button></div>`;
  const setting = gate === 'setpin';
  return `${masthead()}
    <form class="form" data-form="${gate}">
      <label><span class="label">${setting ? 'Choose a PIN, 4 to 8 digits' : 'PIN'}</span>
        <input name="pin" type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="off" data-focus></label>
      ${setting ? `<label><span class="label">Once more</span>
        <input name="pin2" type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="off"></label>` : ''}
      ${pinMsg ? `<p class="small">${esc(pinMsg)}</p>` : ''}
      <button class="btn" type="submit">${setting ? 'Set PIN' : 'Open'}</button>
    </form>`;
}

function whoView() {
  return `${masthead()}
    <div class="form"><h2>Who's holding this phone?</h2>
      ${[0, 1].map(p => `<button class="btn${p ? ' ghost' : ''}" data-act="me" data-p="${p}">${esc(state.names[p])}</button>`).join('')}
    </div>`;
}

function setupView() {
  return `${masthead()}
    <form class="form" data-form="setup">
      <label><span class="label">Your name</span><input name="a" autocomplete="off" data-focus></label>
      <label><span class="label">And yours</span><input name="b" autocomplete="off"></label>
      <button class="btn" type="submit">Begin</button>
    </form>
    <p class="foot"><button class="link" data-act="import">Open a saved copy</button></p>`;
}

function homeView() {
  const year = defaultYear();
  const cur = state.years[year];
  const stones = sealedYears().map(y => `
    <button class="stone-row" data-act="open" data-year="${y.year}">
      ${stoneSvg(y.year)}
      <span><span class="word">${esc(wordsOf(y))}</span><span class="small">${esc(verseRef(y))}</span></span>
    </button>`).join('');
  const open = Object.values(state.years).filter(y => !y.sealed && y.year !== year)
    .map(y => `<button class="btn ghost" data-act="start" data-year="${y.year}">Carry on with ${y.year}</button>`).join('');
  const main = cur && cur.sealed ? ''
    : `<button class="btn" data-act="start" data-year="${year}">${cur ? 'Carry on with' : 'Look back on'} ${year}</button>`;
  return `${masthead()}
    <section class="stones">${stones}</section>
    <div class="actions">${main}${open}</div>
    <section class="love">
      <p class="verse">Love is patient and kind; love does not envy or boast; it is not arrogant or rude. It does not insist on its own way; it is not irritable or resentful; it does not rejoice at wrongdoing, but rejoices with the truth. Love bears all things, believes all things, hopes all things, endures all things. Love never ends.</p>
      <p class="ref">1 Corinthians 13:4–8</p>
    </section>
    <p class="foot">
      <button class="link" data-act="pick">Another year</button>
      <button class="link" data-act="export">Save a copy</button>
      <button class="link" data-act="import">Open a copy</button>
      <button class="link" data-act="switchme">${esc(state.names[me])} · switch</button>
      <button class="link" data-act="lock">Lock</button>
    </p>
    <p class="credit">Scripture from the ESV</p>`;
}

function pickView() {
  return `<nav class="top"><button class="link" data-act="home">Back</button></nav>
    <form class="form" data-form="pick">
      <h2>Which year are we looking back on?</h2>
      <label><span class="label">Year</span><input name="year" inputmode="numeric" pattern="[0-9]{4}" value="${defaultYear()}" data-focus></label>
      <button class="btn" type="submit">Begin</button>
    </form>`;
}

function flowView() {
  const y = state.years[view.year];
  const steps = buildSteps(y.year);
  if (y.step >= steps.length) y.step = steps.length - 1;
  const st = steps[y.step];
  const top = `<nav class="top"><button class="link" data-act="${y.step ? 'back' : 'home'}">Back</button>
    <span class="small">${st.sec ? esc(st.sec.title) : ''}</span>
    <button class="link" data-act="home">Close</button></nav>`;
  let body = '';

  if (st.type === 'last') {
    body = `<p class="label">What we promised in ${st.prev.year}</p>
      ${covenantHtml(st.prev)}
      <button class="btn" data-act="next">Begin ${y.year}</button>`;
  } else if (st.type === 'intro') {
    body = `<div class="intro"><h2>${esc(st.sec.title)}</h2>
      <p class="verse">${esc(st.sec.verse)}</p><p class="ref">${esc(st.sec.ref)}</p></div>
      <button class="btn" data-act="next">Go on</button>`;
  } else if (st.type === 'pass') {
    body = `<div class="intro"><h2>Pass the phone to ${esc(state.names[st.to])}</h2></div>
      <button class="btn" data-act="next">I'm ${esc(state.names[st.to])}</button>`;
  } else if (st.type === 'pray') {
    body = `<div class="intro"><h2>Pray for each other now</h2></div>
      <button class="btn" data-act="next">Amen</button>`;
  } else if (st.type === 'mend') {
    body = `<div class="intro"><h2>Talk about it now</h2>
      <p class="small hint">If you did wrong, name it, say what it cost, and ask to be forgiven.</p></div>
      <button class="btn" data-act="next">Go on</button>`;
  } else if (st.type === 'answer') {
    const q = st.q, s = slot(y, q, st.person, true);
    const who = st.person == null ? '' : `<p class="label who">${esc(state.names[st.person])}</p>`;
    const text = q.text.replace('{other}', st.person == null ? '' : state.names[1 - st.person]);
    const inputs = fieldsOf(q).map(([id, label], i) => `<label>
      ${label ? `<span class="label">${esc(label)}</span>` : ''}
      ${q.short ? `<input data-field="${id}" autocomplete="off" value="${esc(s.vals[id] || '')}" ${i ? '' : 'data-focus'}>`
        : `<textarea data-field="${id}" rows="2" ${i ? '' : 'data-focus'}>${esc(s.vals[id] || '')}</textarea>`}
      </label>`).join('');
    body = `<div class="form">${who}<h2>${esc(text)}</h2>
      ${q.hint ? `<p class="small hint">${esc(q.hint)}</p>` : ''}
      ${inputs}
      <button class="btn" data-act="next" ${complete(q, s) && !s.skipped ? '' : 'disabled'}>Next</button>
      ${q.skip ? `<button class="link center" data-act="skip">${esc(q.skip)}</button>` : ''}</div>`;
  } else if (st.type === 'reveal') {
    const q = st.q;
    const waiting = [0, 1].filter(p => !complete(q, slot(y, q, p)));
    if (waiting.length) body = `<div class="intro"><h2>Waiting for ${esc(state.names[waiting[0]])}</h2></div>`;
    else body = `<h2>${esc(q.plain || q.text)}</h2>
      ${[0, 1].map(p => `<div class="said"><p class="label who">${esc(state.names[p])}</p>${answerHtml(q, slot(y, q, p))}</div>`).join('')}
      <button class="btn" data-act="next">${q.done || 'Next'}</button>`;
  } else if (st.type === 'seal') {
    body = `<p class="label">${y.year}</p>${covenantHtml(y)}
      <form class="form seal" data-form="seal">
        <p class="small">Type your names to seal it. After that it can't be changed.</p>
        ${[0, 1].map(p => `<label><span class="label">${esc(state.names[p])}</span><input name="n${p}" autocomplete="off" autocapitalize="words"></label>`).join('')}
        <button class="btn" type="submit" disabled>Seal ${y.year}</button>
      </form>`;
  }
  return top + `<section class="step">${body}</section>`;
}

function laidView() {
  const y = state.years[view.year];
  return `<section class="laid">${stoneSvg(y.year)}
    <p class="verse">Till now the LORD has helped us.</p>
    <div class="actions"><button class="btn" data-act="sheet" data-year="${y.year}">Print our covenant</button>
    <button class="link center" data-act="home">Home</button></div></section>`;
}

function yearView() {
  const y = state.years[view.year];
  const sections = SECTIONS.slice(0, -1).map(sec => [sec, sec.questions.filter(q => y.answers[q.id])])
    .filter(([, qs]) => qs.length).map(([sec, qs]) => `
    <section class="read"><h2>${esc(sec.title)}</h2>
    ${qs.map(q => `
      <h3>${esc(q.plain || q.text)}</h3>
      ${q.who === 'together' ? answerHtml(q, slot(y, q))
        : [0, 1].map(p => `<div class="said"><p class="label who">${esc(state.names[p])}</p>${answerHtml(q, slot(y, q, p))}</div>`).join('')}`).join('')}
    </section>`).join('');
  return `<nav class="top"><button class="link" data-act="home">Back</button>
      <button class="link" data-act="sheet" data-year="${y.year}">Print our covenant</button></nav>
    <header class="year-head">${stoneSvg(y.year)}<p class="word">${esc(wordsOf(y))}</p></header>
    <section class="read">${covenantHtml(y)}<p class="small">Sealed ${sealedOn(y)}</p></section>
    ${sections}`;
}

// One page to print and keep: the covenant only.
function sheetView() {
  const y = state.years[view.year];
  return `<nav class="top noprint"><button class="link" data-act="open" data-year="${y.year}">Back</button>
      <button class="link" data-act="print">Print</button></nav>
    <article class="sheet">
      <p class="sheet-year">${y.year}</p>
      <div><blockquote class="sheet-verse">${esc(val(y, 'c_verse'))}</blockquote>
        <p class="sheet-ref">${esc(verseRef(y))}</p></div>
      <div class="sheet-body">
        <p class="label">Together</p><p class="ans">${esc(val(y, 'c_habit'))}</p>
        <div class="sheet-two">
          ${[0, 1].map(p => `<div><p class="label">${esc(state.names[p])}</p><p class="ans">${esc(val(y, 'c_promise', p))}</p></div>`).join('')}
        </div>
      </div>
      <footer><p class="sheet-names">${esc(state.names[0])} &amp; ${esc(state.names[1])}</p>
        <p class="small">${sealedOn(y)}</p>
        <p class="sheet-foot">Till now the LORD has helped us. <span>1 Samuel 7:12</span></p></footer>
    </article>`;
}

// ---- events ----
function grow(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
function go(name, year) { view = { name, year }; render(); }

function startYear(year) {
  if (!state.years[year]) state.years[year] = { year, step: 0, answers: {}, sealed: null, startedAt: new Date().toISOString() };
  save();
  go(state.years[year].sealed ? 'year' : 'flow', year);
}

app.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act, year = Number(b.dataset.year);
  const y = state.years[view.year];
  if (act === 'home') go('home');
  else if (act === 'retry') boot();
  else if (act === 'me') { me = Number(b.dataset.p); localStorage.setItem(ME_KEY, me); render(); }
  else if (act === 'switchme') { me = null; localStorage.removeItem(ME_KEY); render(); }
  else if (act === 'lock') lock();
  else if (act === 'pick') go('pick');
  else if (act === 'start') startYear(year);
  else if (act === 'open') go('year', year);
  else if (act === 'sheet') go('sheet', year);
  else if (act === 'print') window.print();
  else if (act === 'export') exportCopy();
  else if (act === 'import') document.getElementById('file').click();
  else if (act === 'next') { y.step++; save(); render(); }
  else if (act === 'back') { y.step--; save(); render(); }
  else if (act === 'skip') {
    const st = buildSteps(y.year)[y.step];
    const s = slot(y, st.q, st.person, true);
    s.skipped = true; s.vals = {};
    y.step++; save(); render();
  }
});

app.addEventListener('input', e => {
  const t = e.target;
  if (t.tagName === 'TEXTAREA') grow(t);
  if (t.dataset.field) {
    const y = state.years[view.year];
    const st = buildSteps(y.year)[y.step];
    const s = slot(y, st.q, st.person, true);
    s.vals[t.dataset.field] = t.value;
    delete s.skipped;
    save();
    app.querySelector('[data-act="next"]').disabled = !complete(st.q, s);
  }
  const seal = t.closest('[data-form="seal"]');
  if (seal) seal.querySelector('button').disabled = !namesMatch(seal);
});

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const namesMatch = f => same(f.n0.value, state.names[0]) && same(f.n1.value, state.names[1]);

app.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target, kind = f.dataset.form;
  if (kind === 'pin' || kind === 'setpin') {
    const p = f.pin.value.trim();
    pinMsg = '';
    (async () => {
      try {
        if (kind === 'setpin') {
          if (!/^[0-9]{4,8}$/.test(p)) { pinMsg = 'Use 4 to 8 digits.'; return render(); }
          if (p !== f.pin2.value.trim()) { pinMsg = "Those don't match."; return render(); }
          if (!await rpc('eb_set_pin', { p_pin: p })) { gate = 'pin'; pinMsg = 'A PIN is already set.'; return render(); }
        }
        if (!await unlock(p)) { pinMsg = 'Wrong PIN.'; render(); }
      } catch (err) { pinMsg = "Can't reach the server."; render(); }
    })();
  } else if (kind === 'setup') {
    const a = f.a.value.trim(), b = f.b.value.trim();
    if (!a || !b) return;
    state.names = [a, b];
    me = 0; localStorage.setItem(ME_KEY, 0);
    save();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    go('home');
  } else if (kind === 'pick') {
    const year = Number(f.year.value);
    if (year >= 1900 && year <= 2200) startYear(year);
  } else if (kind === 'seal' && namesMatch(f)) {
    const y = state.years[view.year];
    y.sealed = { at: new Date().toISOString() };
    save();
    go('laid', y.year);
  }
});

function exportCopy() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ebenezer-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

document.getElementById('file').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const s = JSON.parse(await file.text());
    if (!Array.isArray(s.names) || s.names.length !== 2 || typeof s.years !== 'object') throw new Error('shape');
    if (Object.keys(state.years).length && !confirm('This replaces what is saved on this phone. Go ahead?')) return;
    state = s; save(true); go('home');
  } catch (err) {
    alert("That file isn't an Ebenezer copy.");
  }
});

setInterval(poll, 2500);
boot();
})();
