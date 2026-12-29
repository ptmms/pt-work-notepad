// 메뉴별 화면: 홈, 메모, 일정, 인계, 회의, 장비, 교육, 자료실, 민원
import { db, today, ymd, dayDiff, recs, guardOn, save, BOX } from './store.js';
import { TYPES, LEVELS, STEPS, INOUT, canCheck, dayOf, onDay, progress, qiStage, textOf, hasSt, packHand } from './recs.js';
import { recurNow, recurText, occursIn, addDays, parseDay, ymdOf, rangeOf, dueOn } from './work.js';
import { DAYKIND } from './clean.js';
import { holidayOf } from './smart.js';
import { MARKS } from './editor.js';
import { DEPTS, MANUALS, docsOf, SCALES } from './dept.js';
import * as T from './today.js';
import * as O from './ops.js';
import * as K from './tools.js';

let C;
export const initPages = (ctx) => { C = ctx; };
export const MENU = [['home', '홈', '업무 홈'], ['memo', '메모', '빠른 메모'], ['plan', '일정', '일정 및 업무 관리'], ['hand', '인계', '인수인계 및 업무 공유'], ['meet', '회의', '회의 및 교육 관리'], ['equip', '장비', '치료 장비 관리'], ['edu', '교육', '교육 및 평가'], ['lib', '자료', '자료실 및 업무 매뉴얼'], ['voice', '민원', '민원 및 특이사항'], ['ai', '도우미', 'AI 업무 도우미']];
/** 메뉴별 거르기 버튼. 첫 번째가 기본이다. */
export const TABS = {
  memo: { '': '전체', star: '즐겨찾기', memo: '일반', work: '업무', meet: '회의', hand: '인계', equip: '장비', edu: '교육', notice: '공지', marks: '표시한 줄' },
  plan: { month: '월간', week: '주간·일일', work: '업무', table: '시간표', recur: '반복' },
  hand: { '': '전체', top: '긴급', open: '미처리', done: '확인됨' },
  meet: { '': '전체', ...TYPES.meet.subs, next: '후속 조치' }, equip: { '': '전체', ...TYPES.equip.subs }, edu: { '': '전체', ...TYPES.edu.subs },
  lib: { '': '전체', manual: '지침서', ref: '참고자료', rule: '공지·규정', form: '서식' }, voice: { '': '전체', ...TYPES.voice.subs }
};
/** 추가 버튼: 이름과 처음 유형 */
export const ADD = {
  home: ['새 기록', () => ({ type: 'memo' })], memo: ['새 기록', (t) => ({ type: TYPES[t] ? t : 'memo' })], plan: ['업무 추가', () => ({ type: 'work', due: pickDay || '' })], hand: ['인계 쓰기', () => ({ type: 'hand' })],
  meet: ['회의록 쓰기', (t) => ({ type: 'meet', sub: TYPES.meet.subs[t] ? t : 'team' })], equip: ['장비 기록', (t) => ({ type: 'equip', sub: t || 'check' })], edu: ['교육 기록', (t) => ({ type: 'edu', sub: t || 'new' })],
  lib: ['자료 넣기', (t) => (t === 'rule' ? { type: 'memo', box: 'rule' } : { type: 'memo', box: t || 'ref' })], voice: ['민원 기록', (t) => ({ type: 'voice', sub: t || 'pat' })], ai: null
};

/* ---------- 공통 줄 ---------- */
const md = (d) => { const x = parseDay(d); return `${x.getMonth() + 1}/${x.getDate()}`; };
const dday = (d) => { const n = dayDiff(d); return n === 0 ? '오늘' : n > 0 ? `D-${n}` : `${-n}일 지남`; };
const tone = { plan: 'navy', run: 'teal', done: 'gray', hold: 'warn' };
export function row({ tag, cls = '', text, sub, act, chk, star, bar, right, cur }) {
  const { h, icon } = C;
  return h('div', { class: `rw${chk?.on ? ' done' : ''}${cur ? ' cur' : ''}` }, chk ? h('input', { type: 'checkbox', checked: chk.on, 'aria-label': `${text} ${chk.label || '완료'}`, onchange: chk.fn }) : null, tag ? h('span', { class: `tag ${cls}` }, tag) : null,
    h(act ? 'button' : 'div', { ...(act ? { type: 'button', onclick: act } : {}), class: 'x' }, h('span', { class: 't' }, text), sub ? h('small', {}, sub) : null, bar === null || bar === undefined ? null : meter(bar)), star ? h('span', { class: 'star', title: '즐겨찾기' }, icon('star')) : null, ...[right].flat());
}
function meter(v) { const m = C.h('span', { class: 'meter', role: 'progressbar', 'aria-valuenow': v, 'aria-valuemin': 0, 'aria-valuemax': 100 }, C.h('i', {})); m.firstChild.style.width = `${v}%`; return m; }
export function sec(title, rows, empty, ...more) {
  const { h } = C, list = rows.filter(Boolean); if (!list.length && !empty && !more.some(Boolean)) return '';
  return h('section', { class: 'sec' }, title ? h('h2', {}, title) : null, list.length || empty ? h('div', { class: 'card rows' }, ...(list.length ? list : [h('p', { class: 'none' }, empty)])) : null, ...more);
}
const links = (...l) => { const x = l.filter(Boolean); return x.length ? C.h('div', { class: 'links' }, ...x.map(([t, f]) => C.h('button', { type: 'button', onclick: f }, t))) : null; };
function subOf(r) {
  const d = dayOf(r), when = d ? `${C.dateText(d)}${r.at ? ` ${r.at}` : ''}${r.end && r.end !== d ? ` ~ ${md(r.end)}` : ''}` : '';
  const who = r.type === 'hand' ? [r.who, r.to].filter(Boolean).join(' → ') : r.type === 'work' ? r.who && `담당 ${r.who}` : r.who;
  const own = { meet: r.sub === 'qi' ? `목표, 실행, 평가, 결과 중 ${qiStage(r)}단계` : r.decide ? `결정 ${r.decide.split('\n').filter((x) => x.trim()).length}건` : '', equip: r.sub === 'inout' ? INOUT[r.kind] : r.sub === 'fix' && r.result ? r.result.split('\n')[0].slice(0, 40) : '', edu: r.items?.length ? (r.sub === 'comp' ? `항목 ${r.items.length}개 중 ${r.items.filter((x) => x.n).length}개 평가` : `${r.items.length}개 중 ${r.items.filter((x) => x.on).length}개 ${r.sub === 'duty' ? '이수' : '완료'}`) : '', voice: (r.act || '').split('\n')[0].slice(0, 40) }[r.type];
  return [who, when, own, r.type === 'hand' && r.st === 'done' && r.doneOn ? `${md(r.doneOn)} 확인` : '', r.files.length ? `첨부 ${r.files.length}개` : '', r.tags.slice(0, 3).map((t) => `#${t}`).join(' ')].filter(Boolean).join(', ');
}
/** 기록 한 줄. by가 있으면 앞 꼬리표를 유형 이름으로 쓴다. */
export function recRow(r, by) {
  const st = hasSt(r.type, r.sub), top = r.level === 'top' && r.st !== 'done';
  let tag = by ? TYPES[r.type].name : st ? STEPS[r.st] : r.type === 'hand' ? (r.st === 'done' ? '확인' : '인계') : r.type === 'equip' && r.sub === 'inout' ? INOUT[r.kind] : TYPES[r.type].name, cls = st ? tone[r.st] : r.st === 'done' ? 'gray' : 'navy';
  if (r.type === 'equip' && r.sub === 'supply') return supplyRow(r, by);
  if (!top && r.st !== 'done' && !by && (r.sub === 'check' || r.type === 'work') && dayOf(r) && dayDiff(dayOf(r)) <= 3 && r.st !== 'hold') { tag = dday(dayOf(r)); cls = dayDiff(dayOf(r)) <= 0 ? 'bad' : 'warn'; }
  if (top) { tag = LEVELS.top; cls = 'bad'; } else if (r.level === 'mid' && r.st !== 'done' && !st) { tag = LEVELS.mid; cls = 'warn'; }
  return row({ tag, cls, text: r.title, sub: subOf(r), act: () => C.openRec(r.id), chk: canCheck(r) ? { on: r.st === 'done', fn: O.check(r), label: r.type === 'hand' ? '확인' : '완료' } : null, star: r.star, bar: progress(r), cur: C.openRecId() === r.id });
}
function supplyRow(r, by) {
  const { h } = C, low = r.qty < r.min, put = (n) => C.guard('저장하지 못했습니다.', async () => { const x = db.recs.get(r.id); if (!x) return; await O.patch(r.id, { qty: Math.max(0, x.qty + n) }); });
  return row({ tag: by ? '장비' : low ? '부족' : '충분', cls: low ? 'bad' : 'teal', text: r.title, sub: `남은 수량 ${r.qty}, 최소 ${r.min}${r.tags.length ? `, ${r.tags.map((t) => `#${t}`).join(' ')}` : ''}`, act: () => C.openRec(r.id), star: r.star, right: by ? null : h('span', { class: 'step' }, h('button', { type: 'button', 'aria-label': `${r.title} 하나 빼기`, onclick: put(-1) }, '−'), h('button', { type: 'button', 'aria-label': `${r.title} 하나 더하기`, onclick: put(1) }, '+')) });
}
export function noteRow(n, tag = '일반') {
  const pv = n.text.replace(/\s+/g, ' ').trim(), name = C.nameOf(n);
  return row({ tag: n.level === 'top' ? '긴급' : n.level === 'mid' ? '중요' : tag, cls: n.level === 'top' ? 'bad' : n.level === 'mid' ? 'warn' : 'gray', text: name, sub: [C.dateText(n.date), n.files.length ? `첨부 ${n.files.length}개` : '', n.tags.slice(0, 3).map((t) => `#${t}`).join(' '), n.title ? pv.slice(0, 60) : ''].filter(Boolean).join(', '), act: () => C.openNote(n.id), star: n.pinned, cur: C.S.open === n.id });
}
const full = new Set(); // '더 보기'를 누른 묶음
/** 진행 중인 기록을 먼저, 끝낸 기록은 접어서 보여 준다. */
function group(key, title, list, empty, make = recRow) {
  const { h } = C, open = list.filter((r) => r.st !== 'done'), done = list.filter((r) => r.st === 'done'), cut = full.has(key) ? 1e9 : 30;
  open.sort((a, b) => (b.level === 'top') - (a.level === 'top') || (dayOf(a) || '9999').localeCompare(dayOf(b) || '9999') || b.created - a.created); done.sort((a, b) => (b.doneOn || dayOf(b)).localeCompare(a.doneOn || dayOf(a)) || b.updated - a.updated);
  const box = done.length ? h('details', { class: 'done-box', open: full.has(`${key}!`), ontoggle: (e) => { if (e.target.open) full.add(`${key}!`); else full.delete(`${key}!`); } }, h('summary', {}, `끝낸 기록 ${done.length}개`), h('div', { class: 'card rows' }, ...done.slice(0, cut).map((r) => make(r)))) : null;
  return sec(title, open.slice(0, cut).map((r) => make(r)), empty, open.length > cut || done.length > cut ? links(['더 보기', () => { full.add(key); C.render(); }]) : null, box);
}
const byNew = (a, b) => (dayOf(b) || '').localeCompare(dayOf(a) || '') || b.created - a.created;
const plainNotes = () => [...db.notes.values()].filter((n) => !n.manual && !n.box);

/* ---------- ① 홈 ---------- */
export function home(out) {
  const { h } = C, t = today(), real = ymd(), now = new Date();
  const checks = db.routines.filter((r) => dueOn(r.rep, now) && !r.done.includes(real)), timed = checks.filter((r) => r.at).sort((a, b) => a.at.localeCompare(b.at));
  const now2 = recs((r) => r.st !== 'done' && dayOf(r) && onDay(r, t) && ['work', 'meet', 'edu', 'equip'].includes(r.type) && (r.type !== 'equip' || r.sub === 'check')).sort((a, b) => (a.at || '99').localeCompare(b.at || '99'));
  const rec2 = recurNow(db.recurs, t), jobs = [...timed.map((r) => ({ at: r.at, el: row({ tag: r.at, cls: 'navy', text: r.text, sub: '매일 체크리스트', act: C.openDaily, chk: { on: false, fn: C.guard('저장하지 못했습니다.', () => C.checkRoutine(r.id)) } }) })), ...now2.map((r) => ({ at: r.at || '99', el: row({ tag: r.at || '오늘', cls: r.level === 'top' ? 'bad' : 'teal', text: r.title, sub: [TYPES[r.type].name, r.who].filter(Boolean).join(', '), act: () => C.openRec(r.id), chk: canCheck(r) ? { on: false, fn: O.check(r) } : null }) }))].sort((a, b) => a.at.localeCompare(b.at));
  const todayRecur = rec2.filter((x) => x.due === t).map((x) => T.recurRow(x, row));
  out.append(h('div', { class: 'hello' }, h('span', {}, `${dept().table}${T.tableLine(t)}`), h('button', { type: 'button', class: 'ghost', onclick: T.openCheckout }, '퇴근 전 점검')));
  out.append(sec('오늘 일정 및 할 일', [...jobs.map((x) => x.el), ...todayRecur], '오늘 정해 둔 일정이 없습니다.', links(checks.length && [`체크리스트 ${checks.length}개 남음`, C.openDaily], [`${dept().table} 보기`, () => C.setView('plan', 'table')])));
  // 미완료: 지난 업무, 보류, 고장, 미확인 인계, 기록 확인
  const hand = T.allHands().filter((x) => !x.done), late = recs((r) => r.st !== 'done' && hasSt(r.type, r.sub) && ((dayOf(r) && dayOf(r) < t && !(r.end >= t) && (r.type === 'work' || r.sub === 'check')) || (r.type === 'work' && r.st === 'hold') || r.sub === 'fix' || (r.type === 'work' && r.level === 'top' && !r.due)))
    .sort((a, b) => (b.level === 'top') - (a.level === 'top') || (dayOf(a) || '9').localeCompare(dayOf(b) || '9')), lateRecur = rec2.filter((x) => x.due < t).map((x) => T.recurRow(x, row)), low = recs((r) => r.sub === 'supply' && r.qty < r.min);
  const top = hand.filter((x) => x.level === 'top'), rest = hand.filter((x) => x.level !== 'top');
  out.append(sec('미완료 업무', [...top.map(T.handRow), ...late.slice(0, 6).map((r) => recRow(r)), ...lateRecur, ...T.missRows(row), ...rest.slice(0, 3).map(T.handRow)], '밀린 업무가 없습니다.',
    links(late.length > 6 && [`밀린 기록 ${late.length}건`, () => C.setView('plan', 'work')], hand.length > 3 && [`인계 ${hand.length}건 모두 보기`, () => C.setView('hand')], low.length && [`부족한 소모품 ${low.length}개`, () => C.setView('equip', 'supply')])));
  const until = addDays(t, 30), soon = recs((r) => (r.type === 'meet' || r.type === 'edu') && r.st !== 'done' && r.date > t && r.date <= until && r.sub !== 'qi').sort((a, b) => a.date.localeCompare(b.date) || (a.at || '').localeCompare(b.at || ''));
  out.append(sec('다가오는 회의 및 교육', soon.slice(0, 5).map((r) => row({ tag: dday(r.date), cls: 'teal', text: r.title, sub: `${C.dateText(r.date)}${r.at ? ` ${r.at}` : ''}`, act: () => C.openRec(r.id) })), '30일 안에 잡힌 회의나 교육이 없습니다.'));
  const news = notices(t).slice(0, 5);
  out.append(sec('팀 공지사항', news.map((r) => recRow(r)), '게시 중인 공지가 없습니다.', links(['공지 쓰기', () => C.newRec({ type: 'notice' })])));
  const last = [...plainNotes().map((n) => [n.updated, () => noteRow(n)]), ...recs((r) => r.type !== 'notice').map((r) => [r.updated, () => recRow(r, true)])].sort((a, b) => b[0] - a[0]).slice(0, 5);
  out.append(sec('최근 메모', last.map(([, f]) => f()), '아직 적은 메모가 없습니다.'));
  if (db.timers.length) { T.drawTimers(out); T.runTimers(); }
}
const dept = () => DEPTS[db.prefs.dept || 'pt'];
const notices = (t) => recs((r) => r.type === 'notice' && (!r.date || r.date <= t) && (!r.end || r.end >= t)).sort((a, b) => (b.level === 'top') - (a.level === 'top') || byNew(a, b));

/* ---------- ② 메모 ---------- */
export function findAll(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), hit = (s) => { const x = s.toLowerCase(); return words.every((w) => x.includes(w)); };
  return { notes: [...db.notes.values()].filter((n) => hit(`${n.title}\n${n.text}\n${n.tags.map((t) => `#${t}`).join(' ')}\n${n.files.map((f) => f.name).join(' ')}`)), recs: recs((r) => hit(textOf(r))) };
}
export function memo(out, tab) {
  if (tab === 'marks') { C.drawMarks(out); return; }
  const { h } = C, q = C.S.q, src = q ? findAll(q) : { notes: plainNotes(), recs: recs() }, t = ymd();
  const notes = (tab === '' || tab === 'memo' || tab === 'star') ? src.notes.filter((n) => tab !== 'star' || n.pinned) : [], rl = tab === 'memo' ? [] : src.recs.filter((r) => (tab === 'star' ? r.star : !tab || r.type === tab));
  const all = [...notes.map((n) => ({ d: n.date, c: n.created, s: n.pinned, el: () => noteRow(n, n.manual ? '지침' : BOX[n.box] === '메모' ? '일반' : BOX[n.box]) })), ...rl.map((r) => ({ d: ymdOf(new Date(r.created)), c: r.created, s: r.star, el: () => recRow(r, !tab || tab === 'star') }))].sort((a, b) => b.d.localeCompare(a.d) || b.c - a.c);
  const tags = O.allTags().slice(0, 10); if (tags.length && !tab) out.append(h('div', { class: 'tagline' }, ...tags.map((x) => h('button', { type: 'button', 'aria-pressed': String(q === `#${x}`), onclick: () => C.search(q === `#${x}` ? '' : `#${x}`) }, `#${x}`))));
  if (!all.length) { out.append(C.blank(q ? '찾는 메모가 없습니다' : '아직 기록이 없습니다', q ? '검색어를 바꿔 보세요.' : '위의 버튼을 눌러 첫 기록을 적어 보세요.')); return; }
  const cut = full.has(`memo${tab}`) ? all : all.slice(0, 80), g = new Map();
  for (const x of cut) { const d = dayDiff(x.d), k = !tab && !q && x.s ? '즐겨찾기' : x.d > t ? '예정' : d === 0 ? '오늘' : d >= -7 ? '지난 7일' : `${x.d.slice(0, 4)}년 ${Number(x.d.slice(5, 7))}월`; if (!g.has(k)) g.set(k, []); g.get(k).push(x.el()); }
  for (const k of [...g.keys()].sort((a, b) => (b === '즐겨찾기') - (a === '즐겨찾기'))) out.append(sec(k, g.get(k)));
  if (cut.length < all.length) out.append(links([`나머지 ${all.length - cut.length}개 보기`, () => { full.add(`memo${tab}`); C.render(); }]));
}

/* ---------- ③ 일정 ---------- */
let month = '', pickDay = '', week = '';
export const resetPlan = () => { month = ''; pickDay = ''; week = ''; };
const SHORT = { work: ['업무', 'navy'], meet: ['회의', 'teal'], edu: ['교육', 'teal'] };
/** a~b 날짜마다 보여 줄 일정 */
function eventsIn(a, b) {
  const map = new Map(), put = (d, e) => { if (d < a || d > b) return; if (!map.has(d)) map.set(d, []); map.get(d).push(e); };
  for (const r of recs((x) => ['work', 'meet', 'edu', 'equip'].includes(x.type) && x.sub !== 'supply' && dayOf(x))) {
    const s = r.type === 'equip' ? { check: ['점검', 'warn'], fix: ['수리', 'bad'], inout: [INOUT[r.kind]?.slice(0, 2), 'navy'] }[r.sub] : r.sub === 'qi' ? ['QI', 'teal'] : r.sub === 'ext' ? ['학회', 'teal'] : SHORT[r.type], d0 = dayOf(r);
    let d = d0 < a ? a : d0; const z = r.end && r.end > d0 && r.type !== 'work' ? r.end : d0; for (let i = 0; d <= z && d <= b && i < 400; i++, d = addDays(d, 1)) put(d, { s: s[0], c: s[1], at: r.at || '', r, el: () => recRow(r, true) });
  }
  for (const r of db.recurs) for (const d of occursIn(r, a, b)) put(d, { s: '반복', c: 'gray', at: '', el: () => row({ tag: '반복', cls: 'gray', text: r.text, sub: recurText(r), act: () => C.setView('plan', 'recur') }) });
  for (const l of map.values()) l.sort((x, y) => (x.at || '99').localeCompare(y.at || '99'));
  return map;
}
const redDay = (d) => { const k = db.cal[d]?.k; return k === 'off' || (!k && !!holidayOf(d)) || parseDay(d).getDay() === 0 || (k === 'work' && !!holidayOf(d)); };
function dayBox(d, list) {
  const { h } = C, mark = db.cal[d], name = holidayOf(d), off = name || parseDay(d).getDay() % 6 === 0;
  const put = C.guard('저장하지 못했습니다.', async (k, t) => { const c = { ...db.cal }; if (k) c[d] = { k, t: t ?? c[d]?.t ?? '' }; else delete c[d]; db.cal = c; C.render(); await save('cal'); });
  const memoIn = mark ? h('input', { placeholder: mark.k === 'work' ? '근무자' : '휴일 이름', 'aria-label': mark.k === 'work' ? '근무자' : '휴일 이름', maxLength: 60, value: mark.t, 'data-key': 'dayname', onchange: (e) => { const v = e.target.value.trim(); if (C.safe(v, () => put(mark.k, v))) put(mark.k, v); } }) : null;
  return sec(`${C.dateText(d)}${name ? ` ${name}` : ''}`, (list || []).map((e) => e.el()), '잡힌 일정이 없습니다.', h('div', { class: 'inline dayset' }, h('div', { class: 'pick', role: 'group', 'aria-label': '근무 표시' }, ...[['', off ? '쉬는 날' : '평일'], ...Object.entries(DAYKIND)].map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String((mark?.k || '') === k), onclick: () => put(k) }, n))), memoIn),
    links(['이날 업무 추가', () => C.newRec({ type: 'work', due: d })], ['이날 회의 추가', () => C.newRec({ type: 'meet', date: d })], [`${dept().table} 보기`, () => { T.setDay(d); C.setView('plan', 'table'); }]));
}
const stepper = (text, f, home2) => { const { h, icon } = C, b = (n, i, l) => h('button', { type: 'button', class: 'icon', 'aria-label': l, title: l, onclick: () => { f(n); C.render(); } }, icon(i)); return h('div', { class: 'thead' }, b(-1, 'back', '이전'), h('h2', {}, text), b(1, 'next', '다음'), home2 ? h('button', { type: 'button', class: 'mini', onclick: () => { f(0); C.render(); } }, '오늘로') : null); };
export function plan(out, tab) {
  const { h } = C, t = today();
  if (tab === 'month') {
    const m = month || t.slice(0, 7), [a, b] = rangeOf('month', `${m}-01`), s = addDays(a, -parseDay(a).getDay()), e = addDays(b, 6 - parseDay(b).getDay()), ev = eventsIn(s, e), sel = pickDay && pickDay >= s && pickDay <= e ? pickDay : m === t.slice(0, 7) ? t : a;
    const grid = h('div', { class: 'cal', role: 'grid', 'aria-label': `${m} 달력` }, ...'일월화수목금토'.split('').map((x) => h('span', { class: 'wk' }, x)));
    for (let d = s; d <= e; d = addDays(d, 1)) {
      const l = ev.get(d) || [], k = db.cal[d], name = k?.k === 'work' ? '근무' : k?.k === 'off' ? k.t || '휴일' : holidayOf(d), lab = [name && { s: name, c: k?.k === 'work' ? 'duty' : 'off' }, ...l].filter(Boolean), day = d;
      const btn = h('button', { type: 'button', class: `cd${redDay(d) ? ' red' : ''}${parseDay(d).getDay() === 6 ? ' sat' : ''}${d === t ? ' now' : ''}${d.slice(0, 7) === m ? '' : ' out'}`, 'aria-pressed': String(d === sel), 'aria-label': `${C.dateText(d)}${name ? ` ${name}` : ''}, 일정 ${l.length}건`, 'data-key': d, onclick: () => { pickDay = day; if (day.slice(0, 7) !== m) month = day.slice(0, 7); C.render(); } }, h('b', {}, String(Number(d.slice(8)))), ...lab.slice(0, 2).map((x) => h('i', { class: x.c }, x.s)), lab.length > 2 ? h('em', {}, `+${lab.length - 2}`) : null);
      grid.append(btn);
    }
    out.append(h('section', { class: 'sec' }, stepper(`${m.slice(0, 4)}년 ${Number(m.slice(5))}월`, (n) => { pickDay = ''; const x = parseDay(`${m}-01`); month = n ? ymdOf(new Date(x.getFullYear(), x.getMonth() + n, 1)).slice(0, 7) : ''; }, m !== t.slice(0, 7)), grid), dayBox(sel, ev.get(sel)));
  } else if (tab === 'week') {
    const w = rangeOf('week', week || t), ev = eventsIn(...w), one = (d) => { const l = ev.get(d) || [], n = holidayOf(d), k = db.cal[d]; return sec(`${C.dateText(d)}${d === t ? ' 오늘' : ''}${n ? ` ${n}` : ''}${k ? `, ${DAYKIND[k.k]}${k.t ? ` ${k.t}` : ''}` : ''}`, l.map((x) => x.el()), d === t ? '오늘 잡힌 일정이 없습니다.' : '일정 없음'); };
    const days = Array.from({ length: 7 }, (_, i) => addDays(w[0], i));
    out.append(stepper(`${C.dateText(w[0])} ~ ${md(w[1])}`, (n) => { week = n ? addDays(week || t, n * 7) : ''; }, !(t >= w[0] && t <= w[1])), ...(days.includes(t) ? [one(t), ...days.filter((d) => d !== t).map(one)] : days.map(one)));
  } else if (tab === 'work') {
    const l = O.works((r) => !C.S.q || textOf(r).toLowerCase().includes(C.S.q.toLowerCase())), g = (k, n, f, e) => group(`w${k}`, n, l.filter(f), e);
    out.append(g('l', '기한이 지난 업무', (r) => r.st !== 'done' && r.st !== 'hold' && r.due && r.due < t), g('n', '진행할 업무', (r) => r.st !== 'done' && r.st !== 'hold' && !(r.due && r.due < t), '진행할 업무가 없습니다.'), g('h', '보류한 업무', (r) => r.st === 'hold'), g('d', '', (r) => r.st === 'done'));
  } else if (tab === 'table') { T.drawTable(out); T.drawTimers(out); T.runTimers(); } else K.recur(out);
}

/* ---------- ④ 인계 ---------- */
export function hand(out, tab) {
  const { h } = C, all = T.allHands(), show = (f) => all.filter(f), group2 = (n, l, e) => sec(n, l.slice(0, full.has(`h${n}`) ? 1e9 : 40).map(T.handRow), e, l.length > 40 && !full.has(`h${n}`) ? links(['더 보기', () => { full.add(`h${n}`); C.render(); }]) : null);
  const top = show((x) => !x.done && x.level === 'top'), open = show((x) => !x.done && x.level !== 'top'), done = show((x) => x.done);
  if (!tab || tab === 'top') out.append(group2('긴급 전달사항', top, '긴급한 전달사항이 없습니다.'));
  if (!tab || tab === 'open') out.append(group2('미처리 업무', tab === 'open' ? [...top, ...open] : open, '확인할 인계가 없습니다.'));
  if (!tab || tab === 'done') out.append(group2('확인된 인계', tab === 'done' ? done : done.slice(0, 5), '확인한 인계가 없습니다.'));
  const now = tab === 'done' ? done : [...top, ...open], b = (n, f, dis) => h('button', { type: 'button', class: 'ghost', disabled: !!dis, onclick: C.guard('처리하지 못했습니다.', f) }, n);
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: C.guard('전달 파일을 읽지 못했습니다.', async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (f.size > 5e6) { C.toast('전달 파일이 너무 큽니다.'); return; } const n = await O.takeHand(JSON.parse(await f.text())); C.render(); C.toast(n < 0 ? '업무 메모장의 전달 파일이 아닙니다.' : n ? `인계 ${n}건을 불러왔습니다.` : '새로 불러올 인계가 없습니다.'); }) });
  out.append(h('section', { class: 'sec' }, h('h2', {}, '보내기와 받기'), h('div', { class: 'two bar' }, b('글로 모두 복사', async () => { await navigator.clipboard.writeText(T.handText(now)); C.toast('인계 내용을 복사했습니다. 메신저에 붙여넣으세요.'); }, !now.length), b('인쇄', () => C.printHand(tab === 'done'), !now.length), b('전달 파일 저장', () => { C.download(`인계 ${ymd()}.json`, JSON.stringify(packHand(now.map(T.handRec))), 'application/json'); }, !now.length), b('전달 파일 불러오기', () => file.click()), file),
    h('p', { class: 'hint' }, `메모의 줄에 ${MARKS.hand} 표시를 해도 여기에 모입니다. 다른 컴퓨터와는 자동으로 공유되지 않으니 글이나 전달 파일로 보내세요. 첨부는 전달 파일에 담기지 않습니다.`)));
}

/* ---------- ⑤~⑦, ⑨ 갈래가 있는 메뉴 ---------- */
const EMPTY = { team: '팀 회의록이 없습니다.', head: '부서장 회의 기록이 없습니다.', qi: 'QI 활동이 없습니다.', ext: '외부 교육이나 학회 기록이 없습니다.', check: '예정된 점검이 없습니다.', fix: '고장이나 수리 중인 장비가 없습니다.', inout: '입고·폐기 기록이 없습니다.', supply: '등록한 소모품이 없습니다.', new: '신규 직원 체크리스트가 없습니다.', stu: '실습생 기록이 없습니다.', duty: '직무교육 기록이 없습니다.', comp: '역량 평가 기록이 없습니다.', pat: '환자·보호자 의견이 없습니다.', issue: '업무 문제 기록이 없습니다.', idea: '개선 제안이 없습니다.' };
const HEAD = { check: '정기 점검', fix: '고장 및 수리', inout: '입고 및 폐기', supply: '소모품 및 비품', new: '신규 직원 체크리스트', stu: '실습생 지도', duty: '직무교육 이수 현황' };
export function locked(out, what) {
  const { h, icon } = C;
  out.append(h('div', { class: 'card gate' }, icon('lock'), h('b', {}, `${what}은 화면 잠금을 켜야 볼 수 있습니다`), h('p', {}, '민감한 내용이라 비밀번호를 정한 컴퓨터에서만 열립니다. 잠금을 끄면 기록은 남아 있고 화면에서만 숨겨집니다.'), h('button', { type: 'button', class: 'primary', onclick: C.openPin }, '화면 잠금 켜기')));
}
export function kinds(type) {
  return (out, tab) => {
    if (type === 'voice' && !guardOn.on) { locked(out, '민원 기록'); return; }
    if (tab === 'comp' && !guardOn.on) { locked(out, '역량 평가'); return; }
    const all = recs((r) => r.type === type);
    for (const [k, n] of Object.entries(TYPES[type].subs)) {
      if ((tab && tab !== k) || (k === 'comp' && !guardOn.on)) continue;
      const l = all.filter((r) => r.sub === k); if (k === 'inout') { out.append(sec(HEAD[k], l.sort(byNew).slice(0, full.has(k) ? 1e9 : 30).map((r) => recRow(r)), EMPTY[k], l.length > 30 && !full.has(k) ? links(['더 보기', () => { full.add(k); C.render(); }]) : null)); continue; }
      if (k === 'supply') { out.append(sec(HEAD[k], l.sort((a, b) => (b.qty < b.min) - (a.qty < a.min) || a.title.localeCompare(b.title, 'ko')).map((r) => recRow(r)), EMPTY[k])); continue; }
      out.append(group(k, HEAD[k] || n, l, EMPTY[k]));
    }
    if (type === 'meet' && (!tab || tab === 'next')) { const ids = new Set(all.map((r) => r.id)); out.append(group('next', '후속 조치', O.works((r) => ids.has(r.ref)), '남은 후속 조치가 없습니다.')); }
    if (type === 'voice') {
      const l = all.filter((r) => r.prevent); if (l.length) out.append(sec('재발 방지 대책', l.sort(byNew).slice(0, 10).map((r) => row({ tag: STEPS[r.st], cls: tone[r.st], text: r.prevent.split('\n')[0], sub: `${r.title.split('\n')[0].slice(0, 40)}${r.result ? `, 결과: ${r.result}` : ''}`, act: () => C.openRec(r.id) }))));
      out.append(C.h('p', { class: 'hint' }, '환자 이름과 등록번호는 적지 않습니다. 날짜와 내용으로만 구분하세요.'));
    }
  };
}

/* ---------- ⑧ 자료실 ---------- */
export function lib(out, tab) {
  const { h } = C, q = C.S.q.toLowerCase(), hit = (s) => !q || s.toLowerCase().includes(q), notes = [...db.notes.values()].filter((n) => hit(`${n.title}\n${n.text}\n${n.tags.join(' ')}\n${n.files.map((f) => f.name).join(' ')}`)).sort((a, b) => b.pinned - a.pinned || a.title.localeCompare(b.title, 'ko')), on = (k) => !tab || tab === k;
  const make = (t, html, meta, title = t) => C.guard('만들지 못했습니다.', async () => { const n = await C.createMemo(html, title, meta); await C.openNote(n.id); });
  const chips = (list, f) => h('div', { class: 'chips' }, ...list.map(([t, a, b]) => h('button', { type: 'button', class: 'chip', title: typeof b === 'string' ? a : '', onclick: f(t, b ?? a) }, t)));
  if (on('manual')) out.append(sec('업무 지침서', notes.filter((n) => n.manual).map((n) => noteRow(n, '지침')), '팀에서 검토한 지침을 아래 틀에 적어 두세요.', h('p', { class: 'lb' }, '새 지침서 틀'), chips(MANUALS, (t, html) => make(t, html, { box: 'manual' }, t === '빈 매뉴얼' ? '' : t))));
  if (on('ref')) out.append(sec('치료 참고자료', notes.filter((n) => n.box === 'ref').map((n) => noteRow(n, '참고')), '참고할 글이나 파일을 넣어 두세요.', ...(db.prefs.dept === 'common' ? [] : [h('p', { class: 'lb' }, '평가 도구 기록 틀'), chips(SCALES, (t, html) => make(t, html, {}))])));
  if (on('rule')) out.append(sec('공지 및 규정', [...recs((r) => r.type === 'notice' && hit(textOf(r))).sort(byNew).slice(0, 30).map((r) => recRow(r)), ...notes.filter((n) => n.box === 'rule').map((n) => noteRow(n, '규정'))], '공지나 규정 파일을 넣어 두세요.', links(['공지 쓰기', () => C.newRec({ type: 'notice' })])));
  if (on('form')) out.append(sec('서식과 자주 쓰는 문서', notes.filter((n) => n.box === 'form').map((n) => noteRow(n, '서식')), '자주 쓰는 서식을 넣어 두세요.', h('p', { class: 'lb' }, '바로 쓰는 문서 틀'), chips(docsOf(), (t, html) => make(t, html, {})), links([`자주 쓰는 문구 ${db.phrases.length}개`, () => C.openTool('phrase')])));
}
