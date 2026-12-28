// 오늘 화면: 챙길 일, 치료 시간표, 타이머, 퇴근 전 점검
import { db, uid, ymd, save, putDay, typesNow, today, dayDiff, dueOn, subjectOf } from './store.js';
import { slotsOf, orderOf, isPast, isNow, addDays, recurNow, gap, tally } from './work.js';
import { STATES } from './clean.js';
import { DEPTS } from './dept.js';
import { line } from './editor.js';

let C, day = '', extra = false, tick = 0, audio = null;
const dept = () => DEPTS[db.prefs.dept || 'pt'];
const entries = (d) => db.days.get(d) || [];
const noRec = (d) => entries(d).filter((e) => e.st === 'done' && !e.rec).length;
const unset = (d) => entries(d).filter((e) => !e.st && isPast(d, e.t, db.prefs.from, db.prefs.to, db.prefs.step)).length;
const checksLeft = () => { const n = new Date(), t = ymd(n); return db.routines.filter((r) => dueOn(r.rep, n) && !r.done.includes(t)); };
export const resetDay = () => { day = ''; };

/* ---------- 인계 ---------- */
export const handKey = (n, m) => `${n.id}|${m.t}`;
/** 모든 메모의 인계 줄을 최신 날짜부터 */
export function handoffs() {
  const out = [], done = new Set(db.hdone);
  for (const n of db.notes.values()) if (!n.manual) for (const m of n.marks) if (m.m === 'hand') { const key = handKey(n, m); out.push({ n, m, key, done: done.has(key) }); }
  return out.sort((a, b) => b.n.date.localeCompare(a.n.date) || a.n.created - b.n.created || a.m.i - b.m.i);
}
export async function setHand(key, on) {
  const live = new Set(handoffs().map((x) => x.key)); // 지운 메모의 기록은 이때 함께 정리한다
  db.hdone = db.hdone.filter((k) => k !== key && live.has(k)); if (on) db.hdone.push(key);
  C.render(); await save('hdone');
}

/* ---------- 챙길 일 ---------- */
const go = (d) => { day = d === today() ? '' : d; C.render(); requestAnimationFrame(() => document.getElementById('timetable')?.scrollIntoView({ block: 'start' })); };
function care(out) {
  const { h } = C, t = today(), rows = [];
  const row = (tag, cls, text, act, ...more) => rows.push(h('div', { class: 'cr' }, h('span', { class: `tag ${cls}` }, tag), h('button', { type: 'button', class: 'x', onclick: act }, text), ...more));
  for (const d of [...db.days.keys()].filter((d) => d < t && d >= addDays(t, -30)).sort().slice(-5)) { const n = noRec(d); if (n) row('미기록', 'bad', `${C.dateText(d)} 치료 ${n}건의 기록 확인`, () => go(d)); }
  for (const { r, due } of recurNow(db.recurs, t)) {
    const g = gap(t, due);
    row(g < 0 ? `${-g}일 지남` : g ? `D-${g}` : '오늘', g <= 0 ? 'bad' : '', r.text, () => C.openTool('recur'),
      h('button', { type: 'button', class: 'mini', onclick: C.guard('저장하지 못했습니다.', async () => {
        const put = async (v) => { const x = db.recurs.find((y) => y.id === r.id); if (x) { x.done = v; C.render(); await save('recurs'); } }, old = r.done;
        await put(due); C.toast('반복 업무를 끝냈습니다.', '되돌리기', C.guard('되돌리지 못했습니다.', () => put(old)));
      }) }, '완료'));
  }
  const soon = db.todos.filter((x) => !x.done && x.due && dayDiff(x.due) <= 0).sort((a, b) => a.due.localeCompare(b.due));
  for (const x of soon.slice(0, 5)) row(dayDiff(x.due) < 0 ? `${-dayDiff(x.due)}일 지남` : '오늘', 'bad', x.text, () => C.setView('todos'),
    h('button', { type: 'button', class: 'mini', onclick: C.guard('저장하지 못했습니다.', async () => { await C.checkTodo(x); }) }, '완료'));
  const hand = handoffs().filter((x) => !x.done);
  for (const x of hand.slice(0, 3)) row('인계', 'hand', x.m.t, () => C.openNote(x.n.id, x.m.i), h('button', { type: 'button', class: 'mini', onclick: C.guard('저장하지 못했습니다.', () => setHand(x.key, true)) }, '확인'));
  const more = [hand.length > 3 && [`인계 ${hand.length}건 모두 보기`, C.showHand], soon.length > 5 && [`할 일 ${soon.length}건 모두 보기`, () => C.setView('todos')], checksLeft().length && [`체크리스트 ${checksLeft().length}개 남음`, C.openDaily]].filter(Boolean);
  out.append(h('h2', {}, '지금 챙길 일'), h('div', { class: 'card' }, ...(rows.length ? rows : [h('p', { class: 'none' }, '밀린 일이 없습니다.')]),
    more.length ? h('div', { class: 'links' }, ...more.map(([a, f]) => h('button', { type: 'button', onclick: f }, a))) : null));
}

/* ---------- 시간표 ---------- */
const write = (d, list) => putDay(d, list.sort((a, b) => orderOf(a.t, db.prefs.from) - orderOf(b.t, db.prefs.from)));
const change = (d, fn) => C.guard('시간표를 저장하지 못했습니다.', async (e) => { const list = fn(entries(d).map((x) => ({ ...x })), e); if (!list) return; const p = write(d, list); C.render(); await p; });
function picker(value, first, props) {
  const { h } = C, all = typesNow(), list = value && !all.includes(value) ? [value, ...all] : all;
  const s = h('select', props, h('option', { value: '' }, first), ...list.map((t) => h('option', { value: t }, t))); s.value = value; return s;
}
function table(out) {
  const { h, icon } = C, P = db.prefs, t = today(), d = day || t, list = entries(d), times = new Set(slotsOf(P.from, P.to, P.step)); list.forEach((e) => times.add(e.t));
  const step = (n) => h('button', { type: 'button', class: 'icon', 'aria-label': n < 0 ? '전날' : '다음 날', title: n < 0 ? '전날' : '다음 날', onclick: () => { const x = addDays(d, n); day = x === t ? '' : x; C.render(); } }, icon(n < 0 ? 'back' : 'next'));
  const done = list.filter((e) => e.st === 'done').length, miss = noRec(d);
  out.append(h('div', { class: 'thead', id: 'timetable' }, h('h2', {}, dept().table), step(-1), h('span', {}, d === t ? '오늘' : C.dateText(d)), step(1), day ? h('button', { type: 'button', class: 'mini', onclick: () => { day = ''; C.render(); } }, '오늘로') : null,
    h('span', { class: 'sum' }, `완료 ${done}`, miss ? h('b', {}, ` 미기록 ${miss}`) : null)));
  const box = h('div', { class: 'card tt' });
  const order = [...times].sort((a, b) => orderOf(a, P.from) - orderOf(b, P.from));
  for (const time of order) {
    const here = list.filter((e) => e.t === time), now = isNow(d, time, P.from, P.to, P.step);
    for (const [i, e] of (here.length ? here : [null]).entries()) {
      const late = e && !e.st && isPast(d, time, P.from, P.to, P.step);
      box.append(h('div', { class: `tr${now ? ' now' : ''}${e?.st ? ` ${e.st}` : ''}${late ? ' late' : ''}${e ? '' : ' no'}` }, h('time', {}, i ? '' : time),
        picker(e?.type || '', e ? '비우기' : '비어 있음', { 'data-key': `${time}-${i}`, 'aria-label': `${time} ${dept().kind} 종류`, onchange: change(d, (l, ev) => {
          const v = ev.target.value; if (!e) return v ? [...l, { id: uid(), t: time, type: v, st: '', rec: false }] : null;
          return v ? l.map((x) => (x.id === e.id ? { ...x, type: v } : x)) : l.filter((x) => x.id !== e.id);
        }) }),
        e ? h('span', { class: 'seg', role: 'group', 'aria-label': '상태' }, ...Object.entries(STATES).map(([k, n]) => h('button', { type: 'button', class: k, 'data-key': `${e.id}-${k}`, 'aria-pressed': String(e.st === k), onclick: change(d, (l) => l.map((x) => (x.id === e.id ? { ...x, st: x.st === k ? '' : k, rec: k === 'done' && x.st !== k ? x.rec : false } : x))) }, n))) : null,
        e?.st === 'done' ? h('button', { type: 'button', class: `rec${e.rec ? ' ok' : ''}`, 'data-key': `${e.id}-rec`, 'aria-pressed': String(e.rec), title: '병원 전산에 기록했으면 누르세요', onclick: change(d, (l) => l.map((x) => (x.id === e.id ? { ...x, rec: !x.rec } : x))) }, e.rec ? '기록됨' : '미기록') : null));
    }
  }
  const before = [addDays(d, -7), ...[...db.days.keys()].filter((x) => x < d).sort().reverse()].find((x) => entries(x).length);
  const acts = h('div', { class: 'links' }, !list.length && before ? h('button', { type: 'button', onclick: change(d, () => entries(before).map((e) => ({ ...e, id: uid(), st: '', rec: false }))) }, `${C.dateText(before)} 시간표 불러오기`) : null,
    h('button', { type: 'button', 'aria-expanded': String(extra), onclick: () => { extra = !extra; C.render(); } }, '다른 시간·겹친 치료 추가'.replace('치료', dept().kind)));
  if (extra) {
    const at = h('input', { type: 'time', value: P.from, required: true, 'aria-label': '시각' }), ty = picker('', '종류 고르기', { required: true, 'aria-label': '종류' });
    acts.append(h('form', { class: 'inline', onsubmit: (e) => { e.preventDefault(); const v = { id: uid(), t: at.value, type: ty.value, st: '', rec: false }; extra = false; change(d, (l) => [...l, v])(); } }, at, ty, h('button', { class: 'primary' }, '추가')));
  }
  box.append(acts); out.append(box);
}

/* ---------- 타이머 ---------- */
const PRESET = [5, 10, 15, 20, 30];
const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
let label = '';
const rang = new Set(); // 이미 울린 타이머
function beep() { // 화면이 열려 있으면 소리로도 알린다
  try {
    if (!audio || audio.state !== 'running') return;
    [0, 0.35, 0.7].forEach((at) => { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at; o.frequency.value = 880; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.28); });
  } catch (err) { console.warn('[업무 메모장] 소리 재생 실패', err); }
}
async function addTimer(min) {
  if (db.timers.length >= 12) { C.toast('타이머는 12개까지 켤 수 있습니다. 끝난 것을 지워 주세요.'); return; }
  try { audio ||= new AudioContext(); audio.resume(); } catch (err) { console.warn('[업무 메모장] 소리 준비 실패', err); }
  const t = { id: uid(), label: label || `${min}분`, min, end: Date.now() + min * 60000 };
  db.timers.push(t); C.render(); await save('timers'); await chrome.alarms.create(`timer:${t.id}`, { when: t.end });
}
const stopTimer = async (id) => { rang.delete(id); db.timers = db.timers.filter((t) => t.id !== id); C.render(); await save('timers'); await chrome.alarms.clear(`timer:${id}`); chrome.notifications.clear(`timer:${id}`); };
export function runTimers() { // 켠 타이머가 있을 때만 1초마다 움직인다
  const on = db.timers.some((t) => t.end > Date.now() - 1000);
  if (on && !tick) tick = setInterval(step, 1000); else if (!on && tick) { clearInterval(tick); tick = 0; }
}
function step() {
  const now = Date.now();
  document.querySelectorAll('[data-end]').forEach((x) => { const left = Number(x.dataset.end) - now; x.textContent = left > 0 ? clock(left) : '끝남'; x.closest('.tm').classList.toggle('over', left <= 0); });
  for (const t of db.timers) if (t.end <= now && t.end > now - 60000 && !rang.has(t.id)) { rang.add(t.id); beep(); }
  runTimers();
}
function timers(out) {
  const { h, icon } = C, now = Date.now(), form = h('form', { class: 'inline', onsubmit: C.guard('타이머를 켜지 못했습니다.', async (e) => { e.preventDefault(); const v = Number(own.value); if (Number.isInteger(v) && v >= 1 && v <= 180) await addTimer(v); }) });
  const own = h('input', { type: 'number', min: 1, max: 180, required: true, placeholder: '분', 'aria-label': '직접 넣는 시간(분)' });
  const what = picker(label, '이름 없음', { 'aria-label': '타이머 이름', onchange: (e) => { label = e.target.value; } });
  form.append(what, ...PRESET.map((m) => h('button', { type: 'button', class: 'mini', onclick: C.guard('타이머를 켜지 못했습니다.', () => addTimer(m)) }, `${m}분`)), own, h('button', { class: 'mini' }, '시작'));
  out.append(h('h2', {}, '타이머'), h('div', { class: 'card' }, ...db.timers.map((t) => { const x = h('strong', {}, t.end > now ? clock(t.end - now) : '끝남'); x.dataset.end = t.end;
    return h('div', { class: `tm${t.end <= now ? ' over' : ''}` }, x, h('span', {}, `${t.label}${t.label === `${t.min}분` ? '' : ` ${t.min}분`}`), h('button', { type: 'button', class: 'icon', 'aria-label': `${t.label} 타이머 지우기`, title: '지우기', onclick: C.guard('지우지 못했습니다.', () => stopTimer(t.id)) }, icon('x'))); }), form));
}

/* ---------- 퇴근 전 점검 ---------- */
const mineHand = (t) => handoffs().filter((x) => x.n.date === t);
export function openCheckout() {
  const { h, $ } = C, t = today(), left = db.todos.filter((x) => !x.done && x.due && dayDiff(x.due) <= 0).length, hand = mineHand(t).length, lost = checksLeft().length, miss = noRec(t), un = unset(t);
  const shut = (f) => () => { $('outDlg').close(); f(); };
  const it = (ok, yes, no, f) => h('div', { class: `ck${ok ? ' ok' : ''}` }, C.icon(ok ? 'check' : 'warn'), h('span', {}, ok ? yes : no), ok ? null : h('button', { type: 'button', class: 'mini', onclick: shut(f) }, '보기'));
  $('outList').replaceChildren(
    it(!miss, '치료 기록을 모두 확인했습니다.', `미기록 치료가 ${miss}건 있습니다.`, () => { C.setView('today'); go(t); }),
    it(!un, '지난 시간대의 상태를 모두 표시했습니다.', `완료·취소를 표시하지 않은 시간이 ${un}건 있습니다.`, () => { C.setView('today'); go(t); }),
    it(!left, '오늘까지인 할 일이 없습니다.', `오늘까지인 할 일이 ${left}개 남았습니다.`, () => C.setView('todos')),
    it(!lost, '체크리스트를 모두 끝냈습니다.', `체크리스트가 ${lost}개 남았습니다.`, C.openDaily),
    it(hand > 0, `인계 ${hand}건을 적었습니다.`, '오늘 적은 인계가 없습니다. 전달할 내용이 있는지 확인하세요.', () => { C.setView('today'); $('quickKind').value = 'hand'; $('quickText').focus(); }));
  $('outDlg').showModal();
}
/** 완료 표시를 바탕으로 업무 일지 초안을 만든다. */
export async function draftLog() {
  const t = today(), { by } = tally(db.days, t, t), sum = by.reduce((a, [, x]) => a + x.done, 0), off = by.reduce((a, [, x]) => a + x.cancel, 0), miss = noRec(t);
  const checks = db.routines.filter((r) => r.done.includes(t) || r.done.includes(ymd())).map((r) => r.text), done = db.todos.filter((x) => x.done && x.doneOn === t), left = db.todos.filter((x) => !x.done && x.due && dayDiff(x.due) <= 1);
  const b = (a) => a.map((x) => line(x, 'b')).join('') || line('', 'b'), k = dept().kind;
  const html = line('오늘 한 일', 'h') + b([...(sum ? [`${k} 완료 ${sum}건: ${by.filter(([, x]) => x.done).map(([n, x]) => `${n} ${x.done}`).join(', ')}`] : []), ...(off ? [`${k} 취소 ${off}건`] : []), ...(miss ? [`미기록 ${miss}건`] : []), ...(checks.length ? [`점검 완료: ${checks.join(', ')}`] : []), ...done.map((x) => x.text)])
    + line('인계한 내용', 'h') + b(mineHand(t).map((x) => x.m.t)) + line('남은 일', 'h') + (left.map((x) => line(x.text, 'c')).join('') || line('', 'c')) + line('특이사항', 'h') + line();
  const n = await C.create(html, '업무 일지', subjectOf(`${db.prefs.dept}-admin`)?.id || '', t);
  C.$('outDlg').close(); await C.openNote(n.id); C.toast('업무 일지 초안을 만들었습니다. 내용을 확인하고 고쳐 주세요.');
}

export function initToday(ctx) { C = ctx; chrome.alarms.get('recur').then((a) => a || chrome.alarms.create('recur', { delayInMinutes: 1, periodInMinutes: 60 })).catch((err) => console.warn('[업무 메모장] 알림 준비 실패', err)); db.timers = db.timers.filter((t) => t.end > Date.now() - 36e5); }
export function drawToday(out) {
  const { h } = C;
  out.append(h('div', { class: 'hello' }, h('b', {}, C.dateText(today())), h('span', {}, dept().name), h('button', { type: 'button', class: 'ghost', onclick: openCheckout }, '퇴근 전 점검')));
  care(out); table(out); timers(out); runTimers();
}
