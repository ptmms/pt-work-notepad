// 도우미: 요약, 태그 추천, 회의록 정리, 월간 정리, 건수 집계, 문장 조립, 문구, 계산기 (모두 이 컴퓨터 안에서 처리한다)
import { db, uid, ymd, save, today, dayDiff, putNote, putRec, recs, newRec, subjectOf } from './store.js';
import { DEPTS, SCALES } from './dept.js';
import { STEPS, TYPES, textOf, isSecret, INOUT, parseTags } from './recs.js';
import { suggest, splitMeeting } from './smart.js';
import { allTags, addWork } from './ops.js';
import * as AI from './ai.js';
import { RECUR, recurText, nextDue, rangeOf, tally, toCsv, addDays, parseDay, ageOn, BBS } from './work.js';
import { line, toText } from './editor.js';

let C;
const dept = () => DEPTS[db.prefs.dept || 'pt'];
const LIST = [
  ['', '메모 정리'], ['sum', '세 줄 요약', '긴 글을 세 줄로 줄이기'], ['tag', '태그 추천', '적은 낱말을 보고 붙이기'], ['find', '모두 찾기', '모든 기록과 첨부 이름 검색'],
  ['', '회의록과 보고서'], ['meeting', '회의록 정리', '안건, 결정, 할 일로 나누기'], ['log', '업무 일지', '오늘 한 일을 모은 초안'], ['month', '월간 업무 정리', '한 달 업무를 모은 초안'], ['stats', '건수 집계', '일·주·월 건수, 엑셀용 저장'],
  ['', '기록 도구'], ['build', '문장 조립', '눌러서 기록 문장 만들기'], ['phrase', '자주 쓰는 문구', '저장해 두고 바로 복사'], ['calc', '계산기', '나이, 날짜, 보행 속도 등']
];
const copy = (text, msg = '복사했습니다.') => C.guard('복사하지 못했습니다.', async () => { const t = typeof text === 'function' ? text() : text; if (!t.trim()) { C.toast('복사할 내용이 없습니다.'); return; } await navigator.clipboard.writeText(t); C.toast(msg); });
/** 결과 줄: 복사하거나 메모에 넣는다 */
const acts = (get) => C.h('div', { class: 'two' }, C.h('button', { type: 'button', class: 'primary', onclick: copy(get) }, '복사'), C.h('button', { type: 'button', class: 'ghost', onclick: C.guard('메모에 넣지 못했습니다.', async () => { const t = get(); if (t.trim()) await C.put(t); else C.toast('넣을 내용이 없습니다.'); }) }, '메모에 넣기'));

/* 문장 조립 */
let pick = {};
function build(out) {
  const { h } = C, B = dept().build, text = h('textarea', { class: 'result', rows: 4, 'aria-label': '만들어진 문장', placeholder: '아래에서 고르면 문장이 만들어집니다. 직접 고칠 수도 있습니다.', spellcheck: false });
  if (pick.id !== db.prefs.dept) pick = { id: db.prefs.dept };
  const val = () => Object.fromEntries(B.groups.map(([k]) => [k, pick[k] || []])), make = () => { text.value = B.make(val()); };
  const boxes = B.groups.map(([k, name, items, many]) => {
    const bs = items.map((x) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String((pick[k] || []).includes(x)), onclick: (e) => {
      const cur = pick[k] || [], on = cur.includes(x); pick[k] = on ? cur.filter((y) => y !== x) : many ? items.filter((y) => y === x || cur.includes(y)) : [x];
      bs.forEach((b) => b.setAttribute('aria-pressed', String(pick[k].includes(b.textContent)))); e.currentTarget.focus(); make();
    } }, x));
    return h('div', { class: 'group' }, h('h3', {}, name, many ? h('small', {}, ' 여러 개 가능') : null), h('div', { class: 'chips' }, ...bs));
  });
  make();
  out.append(h('div', { class: 'stick' }, text, acts(() => text.value), h('button', { type: 'button', class: 'mini', onclick: () => { pick = { id: db.prefs.dept }; C.redraw(); } }, '처음부터')), ...boxes, h('p', { class: 'hint' }, '실제로 시행한 내용과 맞는지 확인한 뒤 병원 전산에 붙여넣으세요.'));
}

/* 자주 쓰는 문구 */
function phrase(out) {
  const { h, icon } = C, input = h('input', { placeholder: '자주 쓰는 문구 입력', 'aria-label': '새 문구', maxLength: 500, required: true });
  out.append(h('form', { class: 'inline', onsubmit: C.guard('저장하지 못했습니다.', async (e) => { e.preventDefault(); const t = input.value.trim(); if (!t || !C.safe(t, () => add(t))) return; await add(t); }) }, input, h('button', { class: 'primary' }, '추가')),
    h('p', { class: 'hint' }, '문구를 누르면 복사됩니다. 메모를 쓸 때는 도구 줄의 문구 버튼으로 바로 넣을 수 있습니다.'),
    ...(db.phrases.length ? db.phrases.map((p) => h('div', { class: 'rowcard' }, h('button', { type: 'button', class: 'x', onclick: copy(p.text, '문구를 복사했습니다.') }, p.text),
      h('button', { type: 'button', class: 'icon', 'aria-label': `${p.text} 삭제`, title: '삭제', onclick: C.guard('삭제하지 못했습니다.', async () => {
        const i = db.phrases.indexOf(p); db.phrases = db.phrases.filter((x) => x.id !== p.id); C.redraw(); await save('phrases');
        C.toast('문구를 삭제했습니다.', '되돌리기', C.guard('되돌리지 못했습니다.', async () => { db.phrases.splice(i, 0, p); C.redraw(); await save('phrases'); }));
      }) }, icon('x')))) : [C.blank('저장한 문구가 없습니다', '자주 적는 문장을 위에서 추가하세요.')]));
  async function add(t) { if (db.phrases.some((x) => x.text === t)) { C.toast('이미 있는 문구입니다.'); return; } db.phrases.unshift({ id: uid(), text: t }); C.redraw(); await save('phrases'); }
}

/* 건수 집계 */
let sk = 'day', sd = '';
function stats(out) {
  const { h } = C, day = sd || today(), [a, b] = rangeOf(sk, day), { by, rows } = tally(db.days, a, b), sum = by.reduce((x, [, y]) => ({ done: x.done + y.done, cancel: x.cancel + y.cancel, norec: x.norec + y.norec }), { done: 0, cancel: 0, norec: 0 });
  const date = h('input', { type: 'date', value: day, 'aria-label': '기준 날짜', onchange: (e) => { if (e.target.value) { sd = e.target.value; C.redraw(); } } }), most = Math.max(1, ...by.map(([, x]) => x.done));
  out.append(h('div', { class: 'inline' }, h('span', { class: 'seg big', role: 'group', 'aria-label': '기간' }, ...[['day', '일'], ['week', '주'], ['month', '월']].map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String(sk === k), onclick: () => { sk = k; C.redraw(); } }, n))), date),
    h('p', { class: 'hint' }, a === b ? C.dateText(a) : `${C.dateText(a)} ~ ${C.dateText(b)}`),
    h('div', { class: 'nums' }, ...[['완료', sum.done], ['취소', sum.cancel], ['미기록', sum.norec]].map(([n, v]) => h('div', {}, h('b', {}, String(v)), n))));
  if (!by.length) { out.append(C.blank('집계할 내용이 없습니다', '일정의 시간표에서 완료를 누르면 여기에 모입니다.')); return; }
  out.append(h('table', { class: 'stat' }, h('thead', {}, h('tr', {}, ...['종류', '완료', '취소', '미기록'].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, ...by.map(([n, x]) => { const c = h('th', { scope: 'row' }, h('span', {}, n), h('i', {})); c.lastChild.style.width = `${(x.done / most) * 100}%`; return h('tr', {}, c, ...[x.done, x.cancel, x.norec].map((v) => h('td', {}, String(v)))); }))),
    h('button', { type: 'button', class: 'primary wide', onclick: C.guard('저장하지 못했습니다.', () => C.download(`${dept().kind} 건수 ${a}${a === b ? '' : `_${b}`}.csv`, toCsv([['날짜', '요일', '종류', '완료', '취소', '미기록'], ...rows.map((r) => [r.day, '일월화수목금토'[parseDay(r.day).getDay()], r.type, r.done, r.cancel, r.norec]), ['합계', '', '', sum.done, sum.cancel, sum.norec]]), 'text/csv;charset=utf-8')) }, '엑셀용 파일로 저장'));
}

/* 계산기 */
const cs = { b: Array(14).fill('') }; // 화면을 다시 그려도 남도록 여기에 둔다. 저장하지는 않는다.
function calc(out) {
  const { h } = C, box = (title, ...k) => h('section', { class: 'card calc' }, h('h3', {}, title), ...k);
  const inp = (key, type, props) => h('input', { type, value: cs[key] ?? '', ...props, oninput: (e) => { cs[key] = e.target.value; run(); } });
  // 보행 속도
  const ro = h('output', {}), dist = inp('dist', 'number', { min: 1, max: 100, step: 'any' }); if (!cs.dist) { cs.dist = '10'; dist.value = '10'; }
  const ts = [1, 2, 3].map((i) => inp(`t${i}`, 'number', { min: 0.1, step: 'any', placeholder: `${i}회`, 'aria-label': `${i}회 시간(초)` }));
  const walk = () => { const t = [1, 2, 3].map((i) => Number(cs[`t${i}`])).filter((x) => x > 0), d = Number(cs.dist); if (!t.length || !(d > 0)) return ''; const avg = t.reduce((a, b) => a + b, 0) / t.length; return `보행 속도 ${(d / avg).toFixed(2)} m/s (${d}m, 평균 ${avg.toFixed(1)}초, ${t.length}회)`; };
  // BBS
  const bo = h('output', {}), bbs = () => { const n = cs.b.filter((x) => x !== '').length, s = cs.b.reduce((a, x) => a + Number(x || 0), 0); return n ? `BBS ${s}/56${n < 14 ? ` (${n}/14항목 입력)` : ''}` : ''; };
  const rows = BBS.map((n, i) => { const s = h('select', { onchange: (e) => { cs.b[i] = e.target.value; run(); } }, h('option', { value: '' }, '-'), ...[0, 1, 2, 3, 4].map((v) => h('option', { value: String(v) }, String(v)))); s.value = cs.b[i]; return h('label', { class: 'bbs' }, h('span', {}, `${i + 1}. ${n}`), s); });
  // 나이, 재평가일
  const ao = h('output', {}), birth = inp('birth', 'date', { max: ymd(), 'aria-label': '생년월일' }), age = () => (cs.birth && cs.birth <= ymd() ? `만 ${ageOn(cs.birth, ymd())}세` : '');
  const eo = h('output', {}), from = inp('from', 'date', { 'aria-label': '시작일' }), gapN = inp('gap', 'number', { min: 1, max: 365, 'aria-label': '간격(일)' });
  if (!cs.from) { cs.from = ymd(); from.value = cs.from; } if (!cs.gap) { cs.gap = '14'; gapN.value = '14'; }
  const re = () => { const n = Number(cs.gap); return cs.from && Number.isInteger(n) && n > 0 && n <= 3650 ? addDays(cs.from, n) : ''; };
  function run() { ro.textContent = walk() || '시간을 1회 이상 넣으세요.'; bo.textContent = bbs() || '항목별 점수를 고르세요.'; ao.textContent = age() || '생년월일을 넣으세요. 저장하지 않습니다.'; const d = re(); eo.textContent = d ? `재평가일 ${C.dateText(d)}${dayDiff(d) >= 0 ? ` (D-${dayDiff(d)})` : ''}` : '날짜와 간격을 넣으세요.'; }
  const pt = db.prefs.dept !== 'common';
  out.append(...[pt && box('보행 속도', h('div', { class: 'inline' }, h('label', { class: 'unit' }, '거리', dist, 'm'), h('label', { class: 'unit' }, '시간(초)', ...ts)), ro, acts(walk)),
    box('재평가 날짜', h('div', { class: 'inline' }, from, h('label', { class: 'unit' }, gapN, '일 뒤')), eo, h('div', { class: 'two' }, h('button', { type: 'button', class: 'primary', onclick: C.guard('저장하지 못했습니다.', async () => { const d = re(); if (!d) return; await addWork({ title: '재평가', due: d }); C.render(); C.toast('재평가를 업무에 넣었습니다.'); }) }, '업무에 넣기'), h('button', { type: 'button', class: 'ghost', onclick: copy(() => re()) }, '날짜 복사'))),
    box('만 나이', birth, ao),
    pt && box('BBS 합계', bo, acts(bbs), h('details', { class: 'more' }, h('summary', {}, '14개 항목 점수 넣기'), ...rows, h('button', { type: 'button', class: 'mini', onclick: () => { cs.b.fill(''); C.redraw(); } }, '점수 지우기')), h('p', { class: 'hint' }, '채점 기준과 해석은 원래 평가지를 따르세요.'))].filter(Boolean));
  run(); if (cs.b.some((x) => x !== '')) out.querySelector('.calc .more').open = true;
}

/* 세 줄 요약 */
let st = { text: '', out: '', id: '' };
function sum(out) {
  const { h } = C, src = h('textarea', { rows: 8, maxLength: 20000, placeholder: '요약할 글을 붙여넣거나 아래에서 메모를 고르세요.', 'aria-label': '요약할 글', value: st.text, oninput: () => { st.text = src.value; } }), res = h('textarea', { rows: 4, class: 'result', 'aria-label': '요약 결과', placeholder: '요약 결과가 여기에 나옵니다.', value: st.out, oninput: () => { st.out = res.value; } });
  const list = [...[...db.notes.values()].map((n) => ({ id: n.id, t: C.nameOf(n), u: n.updated, x: () => toText(n.html) })), ...recs().map((r) => ({ id: r.id, t: r.title.split('\n')[0].slice(0, 60), u: r.updated, x: () => textOf(r) }))].sort((a, b) => b.u - a.u).slice(0, 50);
  const sel = h('select', { 'aria-label': '메모 고르기', onchange: () => { const x = list.find((y) => y.id === sel.value); if (x) { src.value = st.text = x.x(); st.id = x.id; } } }, h('option', { value: '' }, '최근 기록에서 고르기'), ...list.map((x) => h('option', { value: x.id }, x.t)));
  const lines = () => st.text.split('\n').map((x) => x.replace(/^\s*[•☐☑-]\s*/, '').trim()).filter(Boolean).map((x) => ({ text: x, raw: x, t: '', m: '' })), show = (a) => { res.value = st.out = a.map((x) => `- ${x}`).join('\n'); };
  const enough = () => { if (st.text.trim().length >= 40) return true; C.toast('요약할 글이 너무 짧습니다.'); return false; };
  const ai = h('button', { type: 'button', class: 'primary', onclick: async () => {
    if (!enough()) return; ai.disabled = true; ai.textContent = '정리 중';
    try { const s = await AI.builtinState(); if (s !== 'available') { C.askAi(s, () => show(AI.pick(lines(), 3))); return; } show(await AI.builtin(st.text, [])); C.toast('AI 요약은 틀릴 수 있으니 원문과 비교하세요.'); }
    catch (err) { console.error('[업무 메모장] 요약 실패', err); show(AI.pick(lines(), 3)); C.toast('AI를 쓰지 못해 핵심 문장으로 정리했습니다.'); } finally { ai.disabled = false; ai.textContent = 'AI로 요약'; }
  } }, 'AI로 요약');
  out.append(sel, src, h('div', { class: 'two gapy' }, ai, h('button', { type: 'button', class: 'ghost', onclick: () => { if (enough()) show(AI.pick(lines(), 3)); } }, '핵심 문장 고르기')), res, acts(() => res.value), h('p', { class: 'hint' }, 'AI 요약은 크롬 내장 AI가 되는 컴퓨터에서만 쓸 수 있고, 글은 외부로 보내지 않습니다. 핵심 문장 고르기는 어디서나 됩니다.'));
}
/* 태그 추천 */
function tag(out) {
  const { h } = C, used = allTags(), list = [...[...db.notes.values()].filter((n) => !n.tags.length).map((n) => ({ n, u: n.updated, name: C.nameOf(n), s: suggest(`${n.title}\n${n.text}`, used).tags })), ...recs((r) => !r.tags.length).map((r) => ({ r, u: r.updated, name: r.title.split('\n')[0], s: suggest(textOf(r), used).tags }))].filter((x) => x.s.length).sort((a, b) => b.u - a.u).slice(0, 40);
  const put = async (x, tags) => { if (x.n) { const n = db.notes.get(x.n.id); if (n) await putNote({ ...n, tags }); } else { const r = db.recs.get(x.r.id); if (r) await putRec({ ...r, tags }); } };
  const all = h('button', { type: 'button', class: 'primary', onclick: C.guard('저장하지 못했습니다.', async () => { for (const x of list) await put(x, parseTags(x.s.join(' '))); C.redraw(); C.toast(`${list.length}개에 태그를 붙였습니다.`); }) }, `모두 붙이기 (${list.length}개)`);
  out.append(h('p', { class: 'hint' }, '태그가 없는 기록에 적힌 낱말을 보고 추천합니다. 메모를 쓸 때도 태그 칸 아래에 추천이 나옵니다.'), ...(list.length ? [all, h('div', { class: 'card rows gapy' }, ...list.map((x) => { const left = [...x.s]; const el = h('div', { class: 'rw' }, h('div', { class: 'x' }, h('span', { class: 't' }, x.name), h('span', { class: 'chips' }, ...left.map((t) => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'true', onclick: (e) => { const i = left.indexOf(t); if (i < 0) left.push(t); else left.splice(i, 1); e.currentTarget.setAttribute('aria-pressed', String(i < 0)); } }, `#${t}`)))), h('button', { type: 'button', class: 'mini', onclick: C.guard('저장하지 못했습니다.', async () => { await put(x, parseTags(left.join(' '))); C.redraw(); }) }, '붙이기')); return el; }))] : [C.blank('추천할 기록이 없습니다', '모든 기록에 태그가 있거나 알아볼 낱말이 없습니다.')]));
}
/* 회의록 정리 */
let mt = { text: '', got: null };
function meeting(out) {
  const { h } = C, src = h('textarea', { rows: 8, maxLength: 20000, placeholder: '회의 중에 적은 메모를 붙여넣으세요. 한 줄에 하나씩 적으면 잘 나뉩니다.', 'aria-label': '회의 메모', value: mt.text, oninput: () => { mt.text = src.value; } });
  out.append(src, h('button', { type: 'button', class: 'primary gapy', onclick: () => { if (!mt.text.trim()) { C.toast('회의 메모를 먼저 적어 주세요.'); return; } mt.got = splitMeeting(mt.text); C.redraw(); } }, '나누기'));
  if (!mt.got) { out.append(h('p', { class: 'hint' }, '결정, 하기로, 담당, 까지 같은 낱말을 기준으로 나눕니다. 결과를 확인하고 고친 뒤 저장하세요.')); return; }
  const f = {}, box = (k, n) => h('label', { class: 'fld' }, h('span', { class: 'lb' }, n), f[k] = h('textarea', { rows: 3, maxLength: 5000, value: mt.got[k].join('\n'), oninput: (e) => { mt.got[k] = e.target.value.split('\n'); } })), ls = (k) => mt.got[k].map((x) => x.trim()).filter(Boolean);
  const name = h('input', { value: `${C.dateText(today())} 회의`, maxLength: 200, 'aria-label': '회의명' });
  out.append(h('label', { class: 'fld' }, h('span', { class: 'lb' }, '회의명'), name), box('agenda', '안건'), box('decide', '결정사항'), box('todo', '할 일 (후속 조치로 저장)'), box('etc', '그 밖의 내용'), h('button', { type: 'button', class: 'primary wide', onclick: C.guard('저장하지 못했습니다.', () => go()) }, '회의록으로 저장'));
  async function go(sure) {
    if (!name.value.trim()) { C.toast('회의명을 적어 주세요.'); return; } if (!sure && !C.safe(`${name.value}\n${Object.values(mt.got).flat().join('\n')}`, () => go(true))) return;
    const r = newRec({ type: 'meet', sub: 'team', title: name.value, date: today(), st: 'done', doneOn: today(), agenda: [...ls('agenda'), ...ls('etc')].join('\n'), decide: ls('decide').join('\n') }), todo = ls('todo');
    await putRec(r); for (const t of todo) await addWork({ title: t.slice(0, 300), ref: r.id }); mt = { text: '', got: null }; C.setView('meet'); C.toast(`회의록을 저장했습니다.${todo.length ? ` 후속 조치 ${todo.length}건을 업무에 넣었습니다.` : ''}`);
  }
}
/* 월간 업무 정리 */
let mm = '';
export function monthly(m) {
  const [a, b] = rangeOf('month', `${m}-01`), on = (d) => d >= a && d <= b, day = (r) => (r.type === 'work' ? r.doneOn || r.due : r.date) || '', all = recs((r) => !isSecret(r)), pick2 = (f) => all.filter(f).sort((x, y) => day(x).localeCompare(day(y))), b1 = (l) => l.map((x) => line(x, 'b')).join('') || line('해당 없음', 'b'), s = (t, l) => line(t, 'h') + b1(l), cut = (x) => x.split('\n')[0].slice(0, 120), when = (r) => { const d = day(r); return d ? `${Number(d.slice(5, 7))}/${Number(d.slice(8))} ` : ''; };
  const { by } = tally(db.days, a, b), total = by.reduce((x, [, y]) => x + y.done, 0), works = pick2((r) => r.type === 'work' && r.st === 'done' && on(r.doneOn || '')), left = pick2((r) => r.type === 'work' && r.st !== 'done' && (r.due || '') <= b && r.due), meets = pick2((r) => r.type === 'meet' && r.sub !== 'qi' && on(day(r))), qi = pick2((r) => r.sub === 'qi' && (r.date || '') <= b && (r.st !== 'done' || on(r.doneOn || ''))), eq = pick2((r) => r.type === 'equip' && r.sub !== 'supply' && on(day(r))), edu = pick2((r) => r.type === 'edu' && on(day(r))), voices = recs((r) => r.type === 'voice' && on(day(r)));
  return s(`${dept().kind} 건수`, total ? [`완료 ${total}건: ${by.filter(([, x]) => x.done).map(([n, x]) => `${n} ${x.done}`).join(', ')}`] : []) + s('완료한 주요 업무', works.map((r) => `${when(r)}${cut(r.title)}${r.who ? ` (${r.who})` : ''}`))
    + s('회의와 결정사항', meets.flatMap((r) => [`${when(r)}${TYPES.meet.subs[r.sub]}: ${cut(r.title)}`, ...(r.decide || '').split('\n').filter((x) => x.trim()).map((x) => `결정: ${x.trim()}`)])) + s('QI 활동', qi.map((r) => `${cut(r.title)}: ${r.result ? `결과 ${cut(r.result)}` : r.check ? `평가 ${cut(r.check)}` : r.doing ? `실행 ${cut(r.doing)}` : `목표 ${cut(r.goal || '-')}`}`))
    + s('장비', eq.map((r) => `${when(r)}${r.sub === 'inout' ? INOUT[r.kind] : TYPES.equip.subs[r.sub]}: ${cut(r.title)} (${r.sub === 'inout' ? cut(r.body || '-') : r.result ? cut(r.result) : STEPS[r.st]})`)) + s('교육', edu.map((r) => `${when(r)}${TYPES.edu.subs[r.sub]}: ${cut(r.title)}${r.items?.length ? ` (${r.items.length}개 중 ${r.items.filter((x) => x.on).length}개 완료)` : ''}`))
    + (voices.length ? s('민원과 개선', [`접수 ${voices.length}건, 처리 완료 ${voices.filter((r) => r.st === 'done').length}건 (내용은 민원 메뉴에서 확인)`]) : '') + s('다음 달로 이어지는 업무', left.map((r) => `${cut(r.title)}${r.due ? ` (기한 ${Number(r.due.slice(5, 7))}/${Number(r.due.slice(8))})` : ''}`)) + line('총평과 계획', 'h') + line();
}
function monthTool(out) {
  const { h } = C, m = mm || today().slice(0, 7), html = monthly(m), inp = h('input', { type: 'month', value: m, 'aria-label': '정리할 달', onchange: (e) => { if (/^\d{4}-\d{2}$/.test(e.target.value)) { mm = e.target.value; C.redraw(); } } });
  out.append(h('div', { class: 'inline' }, inp, h('button', { type: 'button', class: 'primary', onclick: C.guard('만들지 못했습니다.', async () => { const n = await C.createMemo(html, `${m.slice(0, 4)}년 ${Number(m.slice(5))}월 업무 정리`, {}, subjectOf(`${db.prefs.dept}-admin`)?.id || ''); await C.openNote(n.id); }) }, '메모로 만들기'), h('button', { type: 'button', class: 'ghost', onclick: copy(toText(html)) }, '복사')),
    h('p', { class: 'hint' }, '적어 둔 기록만 모은 초안입니다. 확인하고 고쳐서 쓰세요.'), h('pre', { class: 'card pre' }, toText(html)));
}

/* 반복 업무 */
export function recur(out) {
  const { h, icon } = C, text = h('input', { placeholder: '예: 전기치료 장비 점검', 'aria-label': '반복 업무', maxLength: 200, required: true });
  const kind = h('select', { 'aria-label': '주기', onchange: () => sync() }, ...Object.entries(RECUR).map(([k, n]) => h('option', { value: k }, n))), wd = h('select', { 'aria-label': '요일' }, ...[1, 2, 3, 4, 5, 6, 0].map((d) => h('option', { value: String(d) }, `${'일월화수목금토'[d]}요일`)));
  const mon = h('select', { 'aria-label': '월' }, ...Array.from({ length: 12 }, (_, i) => h('option', { value: String(i + 1) }, `${i + 1}월`))), md = h('select', { 'aria-label': '일' }, ...Array.from({ length: 31 }, (_, i) => h('option', { value: String(i + 1) }, i === 30 ? '31일(말일)' : `${i + 1}일`)));
  const lead = h('select', { 'aria-label': '미리 알림' }, ...[[0, '당일'], [1, '1일 전부터'], [3, '3일 전부터'], [7, '7일 전부터'], [14, '14일 전부터'], [30, '30일 전부터']].map(([v, n]) => h('option', { value: String(v) }, n))); lead.value = '3'; kind.value = 'month';
  const sync = () => { wd.hidden = kind.value !== 'week'; md.hidden = kind.value === 'week'; mon.hidden = kind.value !== 'year'; }; sync();
  const add = async () => { db.recurs.push({ id: uid(), text: text.value.trim(), kind: kind.value, day: Number(kind.value === 'week' ? wd.value : md.value), month: Number(mon.value), lead: Number(lead.value), from: today(), done: '' }); C.redraw(); await save('recurs'); C.toast('반복 업무를 넣었습니다.'); };
  out.append(h('form', { class: 'card form', onsubmit: C.guard('저장하지 못했습니다.', async (e) => { e.preventDefault(); const t = text.value.trim(); if (t && C.safe(t, add)) await add(); }) }, text, h('div', { class: 'inline' }, kind, mon, wd, md, lead, h('button', { class: 'primary' }, '추가'))),
    h('p', { class: 'hint' }, '정한 날이 가까워지면 업무 홈과 달력에 나오고, 크롬 알림도 하루 한 번 보냅니다.'),
    ...(db.recurs.length ? db.recurs.map((r) => { const d = nextDue(r, today()); return h('div', { class: 'rowcard' }, h('div', { class: 'x' }, r.text, h('small', {}, `${recurText(r)}, 다음 ${d ? C.dateText(d) : '-'}`)),
      h('button', { type: 'button', class: 'icon', 'aria-label': `${r.text} 삭제`, title: '삭제', onclick: C.guard('삭제하지 못했습니다.', async () => {
        const i = db.recurs.indexOf(r); db.recurs = db.recurs.filter((x) => x.id !== r.id); C.redraw(); await save('recurs');
        C.toast('반복 업무를 삭제했습니다.', '되돌리기', C.guard('되돌리지 못했습니다.', async () => { db.recurs.splice(i, 0, r); C.redraw(); await save('recurs'); }));
      }) }, icon('x'))); }) : [C.blank('반복 업무가 없습니다', '장비 점검, 보수교육, 보고서 마감처럼 돌아오는 일을 넣어 두세요.')]));
}

/* 편집기 도구 줄의 문구 메뉴 */
export function fillPhraseMenu(box, ed, shut) {
  const { h } = C, b = (t, f) => h('button', { type: 'button', onclick: () => { shut(); f(); } }, t);
  box.replaceChildren(h('strong', {}, '자주 쓰는 문구'), ...(db.phrases.length ? db.phrases.map((p) => b(p.text, () => ed.insert(p.text))) : [h('p', { class: 'hint' }, '도우미의 자주 쓰는 문구에서 추가하세요.')]),
    ...(db.prefs.dept === 'common' ? [] : [h('strong', {}, '평가 도구 틀'), ...SCALES.map(([t, html]) => b(t, () => ed.block(html)))]));
}
const VIEW = { sum, tag, meeting, month: monthTool, build, phrase, stats, calc };
export const initTools = (ctx) => { C = ctx; };
export function drawTools(out, id) {
  const { h, icon } = C;
  if (!VIEW[id]) {
    let grid = null;
    for (const [k, n, d] of LIST) { if (!k) { grid = h('div', { class: 'grid' }); out.append(h('section', { class: 'sec' }, h('h2', {}, n), grid)); continue; } grid.append(h('button', { type: 'button', class: 'tile', onclick: () => (k === 'log' ? C.guard('업무 일지를 만들지 못했습니다.', C.draftLog)() : k === 'find' ? C.findNow() : C.openTool(k)) }, h('b', {}, n), h('small', {}, d))); }
    out.append(h('p', { class: 'hint' }, '메모 내용은 외부로 보내지 않습니다.')); return;
  }
  out.append(h('div', { class: 'thead' }, h('button', { type: 'button', class: 'icon', 'aria-label': '도우미 목록으로', title: '도우미 목록으로', onclick: () => C.openTool('') }, icon('back')), h('h2', {}, LIST.find(([k]) => k === id)[1])));
  VIEW[id](out);
}
