// 오늘 업무: 인계 모으기, 치료 시간표와 혼잡도, 타이머, 퇴근 전 점검
import { db, uid, ymd, save, putDay, typesNow, today, dayDiff, dueOn, subjectOf, recs } from './store.js';
import { slotsOf, orderOf, isPast, isNow, addDays, gap, tally } from './work.js';
import { STATES } from './clean.js';
import { DEPTS } from './dept.js';
import { line, MARKS } from './editor.js';
import { LEVELS } from './recs.js';
import { works, setSt } from './ops.js';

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

const hash = (t) => { let a = 5381, b = 52711; for (const c of t) { const x = c.codePointAt(0); a = (a * 33) ^ x; b = (b * 31) ^ x; } return `m-${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`; };
/** 인계 기록과 메모에 표시한 인계 줄을 한 목록으로 */
export function allHands() {
  const a = recs((r) => r.type === 'hand').map((r) => ({ id: r.id, date: r.date || '', done: r.st === 'done', level: r.level, who: r.who || '', to: r.to || '', text: r.title, on: r.doneOn, at: r.created, files: r.files.length, tags: r.tags, act: () => C.openRec(r.id), flip: () => setSt(r.id, r.st === 'done' ? 'plan' : 'done') }));
  const b = handoffs().map((x) => ({ id: hash(x.key), date: x.n.date, done: x.done, level: 'norm', who: '', to: '', text: x.m.t, note: C.nameOf(x.n), at: x.n.created, files: 0, tags: [], act: () => C.openNote(x.n.id, x.m.i), flip: () => setHand(x.key, !x.done) }));
  return [...a, ...b].sort((x, y) => (y.level === 'top') - (x.level === 'top') || y.date.localeCompare(x.date) || y.at - x.at);
}
const way = (x) => [x.who, x.to].filter(Boolean).join(' → ');
export const handRow = (x) => C.row({ tag: x.done ? '확인' : x.level === 'norm' ? '인계' : LEVELS[x.level], cls: x.done ? 'gray' : x.level === 'top' ? 'bad' : x.level === 'mid' ? 'warn' : 'navy', text: x.text, sub: [way(x) || (x.note && `메모: ${x.note}`), x.date && C.dateText(x.date), x.done && x.on && `${C.dateText(x.on)} 확인`, x.files && `첨부 ${x.files}개`].filter(Boolean).join(', '), act: x.act, chk: { on: x.done, label: '확인', fn: C.guard('저장하지 못했습니다.', x.flip) } });
export const handRec = (x) => ({ id: x.id, title: x.text, who: x.who, to: x.to, date: x.date, level: x.level, tags: x.tags, created: x.at, updated: Date.now() });
const byDate = (l) => { const m = new Map(); for (const x of l) { if (!m.has(x.date)) m.set(x.date, []); m.get(x.date).push(x); } return [...m]; };
const oneLine = (x) => `${x.done ? '☑' : '☐'} ${x.level === 'top' ? '(긴급) ' : ''}${x.text.replace(/\s*\n\s*/g, ' ')}${way(x) ? ` [${way(x)}]` : ''}`;
export const handText = (l) => byDate(l).map(([d, a]) => `[${MARKS.hand}] ${d ? C.dateText(d) : '날짜 없음'}\n${a.map(oneLine).join('\n')}`).join('\n\n');
export const handGroups = (l) => byDate(l).map(([d, a]) => [d ? C.dateText(d) : '날짜 없음', a.map(oneLine)]);

/* ---------- 홈에 보이는 줄 ---------- */
export const setDay = (d) => { day = d === today() ? '' : d; };
export const missRows = (row) => { const t = today(); return [...db.days.keys()].filter((d) => d < t && d >= addDays(t, -30)).sort().slice(-5).filter(noRec).map((d) => row({ tag: '미기록', cls: 'bad', text: `${C.dateText(d)} ${dept().kind} ${noRec(d)}건의 기록 확인`, act: () => { setDay(d); C.setView('plan', 'table'); } })); };
export function recurRow({ r, due }, row) {
  const g = gap(today(), due), put = async (v) => { const x = db.recurs.find((y) => y.id === r.id); if (x) { x.done = v; C.render(); await save('recurs'); } }, old = r.done;
  return row({ tag: g < 0 ? `${-g}일 지남` : g ? `D-${g}` : '오늘', cls: g < 0 ? 'bad' : g ? 'warn' : 'teal', text: r.text, sub: '반복 업무', act: () => C.setView('plan', 'recur'), chk: { on: false, fn: C.guard('저장하지 못했습니다.', async () => { await put(due); C.toast('반복 업무를 끝냈습니다.', '되돌리기', C.guard('되돌리지 못했습니다.', () => put(old))); }) } });
}
/** 홈 위쪽에 쓰는 오늘 건수 */
export const tableLine = (d) => { const l = entries(d); if (!l.length) return ' 비어 있음'; const n = l.filter((e) => e.st === 'done').length, m = noRec(d); return ` ${l.length}건 중 ${n}건 완료${m ? `, 미기록 ${m}` : ''}`; };

/* ---------- 혼잡도 ---------- */
const LOAD = { 0: '혼잡도', 1: '여유', 2: '보통', 3: '혼잡' };
const loadOf = (d, t) => db.busy[d]?.[t] || 0;
function loadBtn(d, t) {
  const v = loadOf(d, t);
  return C.h('button', { type: 'button', class: `load l${v}`, 'data-key': `load-${t}`, 'aria-label': `${t} 혼잡도 ${v ? LOAD[v] : '표시 안 함'}`, title: '누를 때마다 여유, 보통, 혼잡으로 바뀝니다', onclick: C.guard('저장하지 못했습니다.', async () => {
    const x = { ...db.busy[d] }, n = (v + 1) % 4; if (n) x[t] = n; else delete x[t]; db.busy = { ...db.busy, [d]: x }; if (!Object.keys(x).length) delete db.busy[d]; C.render(); await save('busy');
  }) }, v ? LOAD[v] : '·');
}
/** 최근 30일 동안 자주 혼잡했던 시각 */
function crowded() {
  const n = {}, from = addDays(today(), -30); for (const [d, x] of Object.entries(db.busy)) if (d >= from) for (const [t, v] of Object.entries(x)) if (v === 3) n[t] = (n[t] || 0) + 1;
  return Object.entries(n).filter(([, v]) => v > 1).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, v]) => `${t} (${v}번)`).sort();
}

/* ---------- 시간표 ---------- */
const write = (d, list) => putDay(d, list.sort((a, b) => orderOf(a.t, db.prefs.from) - orderOf(b.t, db.prefs.from)));
const change = (d, fn) => C.guard('시간표를 저장하지 못했습니다.', async (e) => { const list = fn(entries(d).map((x) => ({ ...x })), e); if (!list) return; const p = write(d, list); C.render(); await p; });
function picker(value, first, props) {
  const { h } = C, all = typesNow(), list = value && !all.includes(value) ? [value, ...all] : all;
  const s = h('select', props, h('option', { value: '' }, first), ...list.map((t) => h('option', { value: t }, t))); s.value = value; return s;
}
export function drawTable(out) {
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
      box.append(h('div', { class: `tr${now ? ' now' : ''}${e?.st ? ` ${e.st}` : ''}${late ? ' late' : ''}${e ? '' : ' no'}` }, h('time', {}, i ? '' : time), i ? h('span', { class: 'load' }) : loadBtn(d, time),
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
  const jam = crowded(); if (jam.length) box.append(h('p', { class: 'none' }, `최근 30일에 자주 혼잡한 시간: ${jam.join(', ')}`));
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
export function drawTimers(out) {
  const { h, icon } = C, now = Date.now(), form = h('form', { class: 'inline', onsubmit: C.guard('타이머를 켜지 못했습니다.', async (e) => { e.preventDefault(); const v = Number(own.value); if (Number.isInteger(v) && v >= 1 && v <= 180) await addTimer(v); }) });
  const own = h('input', { type: 'number', min: 1, max: 180, required: true, placeholder: '분', 'aria-label': '직접 넣는 시간(분)' });
  const what = picker(label, '이름 없음', { 'aria-label': '타이머 이름', onchange: (e) => { label = e.target.value; } });
  form.append(what, ...PRESET.map((m) => h('button', { type: 'button', class: 'mini', onclick: C.guard('타이머를 켜지 못했습니다.', () => addTimer(m)) }, `${m}분`)), own, h('button', { class: 'mini' }, '시작'));
  out.append(h('h2', {}, '타이머'), h('div', { class: 'card' }, ...db.timers.map((t) => { const x = h('strong', {}, t.end > now ? clock(t.end - now) : '끝남'); x.dataset.end = t.end;
    return h('div', { class: `tm${t.end <= now ? ' over' : ''}` }, x, h('span', {}, `${t.label}${t.label === `${t.min}분` ? '' : ` ${t.min}분`}`), h('button', { type: 'button', class: 'icon', 'aria-label': `${t.label} 타이머 지우기`, title: '지우기', onclick: C.guard('지우지 못했습니다.', () => stopTimer(t.id)) }, icon('x'))); }), form));
}

/* ---------- 퇴근 전 점검 ---------- */
const mineHand = (t) => allHands().filter((x) => x.date === t);
export function openCheckout() {
  const { h, $ } = C, t = today(), left = works((x) => x.st !== 'done' && x.st !== 'hold' && x.due && dayDiff(x.due) <= 0).length, hand = mineHand(t).length, lost = checksLeft().length, miss = noRec(t), un = unset(t);
  const shut = (f) => () => { $('outDlg').close(); f(); };
  const it = (ok, yes, no, f) => h('div', { class: `ck${ok ? ' ok' : ''}` }, C.icon(ok ? 'check' : 'warn'), h('span', {}, ok ? yes : no), ok ? null : h('button', { type: 'button', class: 'mini', onclick: shut(f) }, '보기'));
  $('outList').replaceChildren(
    it(!miss, '치료 기록을 모두 확인했습니다.', `미기록 치료가 ${miss}건 있습니다.`, () => { setDay(t); C.setView('plan', 'table'); }),
    it(!un, '지난 시간대의 상태를 모두 표시했습니다.', `완료·취소를 표시하지 않은 시간이 ${un}건 있습니다.`, () => { setDay(t); C.setView('plan', 'table'); }),
    it(!left, '오늘까지인 업무를 모두 끝냈습니다.', `오늘까지인 업무가 ${left}개 남았습니다.`, () => C.setView('plan', 'work')),
    it(!lost, '체크리스트를 모두 끝냈습니다.', `체크리스트가 ${lost}개 남았습니다.`, C.openDaily),
    it(hand > 0, `인계 ${hand}건을 적었습니다.`, '오늘 적은 인계가 없습니다. 전달할 내용이 있는지 확인하세요.', () => C.newRec({ type: 'hand' })));
  $('outDlg').showModal();
}
/** 완료 표시를 바탕으로 업무 일지 초안을 만든다. */
export async function draftLog() {
  const t = today(), { by } = tally(db.days, t, t), sum = by.reduce((a, [, x]) => a + x.done, 0), off = by.reduce((a, [, x]) => a + x.cancel, 0), miss = noRec(t);
  const checks = db.routines.filter((r) => r.done.includes(t) || r.done.includes(ymd())).map((r) => r.text), done = recs((x) => x.st === 'done' && x.doneOn === t && x.type !== 'hand' && x.type !== 'voice'), left = works((x) => x.st !== 'done' && x.due && dayDiff(x.due) <= 1);
  const b = (a) => a.map((x) => line(x, 'b')).join('') || line('', 'b'), k = dept().kind;
  const html = line('오늘 한 일', 'h') + b([...(sum ? [`${k} 완료 ${sum}건: ${by.filter(([, x]) => x.done).map(([n, x]) => `${n} ${x.done}`).join(', ')}`] : []), ...(off ? [`${k} 취소 ${off}건`] : []), ...(miss ? [`미기록 ${miss}건`] : []), ...(checks.length ? [`점검 완료: ${checks.join(', ')}`] : []), ...done.map((x) => x.title)])
    + line('인계한 내용', 'h') + b(mineHand(t).map((x) => x.text)) + line('남은 일', 'h') + (left.map((x) => line(x.title, 'c')).join('') || line('', 'c')) + line('특이사항', 'h') + line();
  const n = await C.create(html, '업무 일지', subjectOf(`${db.prefs.dept}-admin`)?.id || '', t);
  C.$('outDlg').close(); await C.openNote(n.id); C.toast('업무 일지 초안을 만들었습니다. 내용을 확인하고 고쳐 주세요.');
}

export function initToday(ctx) { C = ctx; chrome.alarms.get('recur').then((a) => a || chrome.alarms.create('recur', { delayInMinutes: 1, periodInMinutes: 60 })).catch((err) => console.warn('[업무 메모장] 알림 준비 실패', err)); db.timers = db.timers.filter((t) => t.end > Date.now() - 36e5); }
