// 도구: 문장 조립, 자주 쓰는 문구, 계산기, 건수 집계, 매뉴얼, 반복 업무, 문서·평가 틀
import { db, uid, ymd, save, today, dayDiff } from './store.js';
import { DEPTS, SCALES, MANUALS, docsOf } from './dept.js';
import { RECUR, recurText, nextDue, rangeOf, tally, toCsv, addDays, parseDay, ageOn, BBS } from './work.js';
import { toText } from './editor.js';

let C;
const dept = () => DEPTS[db.prefs.dept || 'pt'];
const LIST = [
  ['build', '문장 조립', '눌러서 기록 문장 만들기'], ['phrase', '자주 쓰는 문구', '저장해 두고 바로 복사'], ['stats', '건수 집계', '일·주·월 건수, 엑셀용 저장'],
  ['calc', '계산기', '나이, 날짜, 보행 속도 등'], ['manual', '매뉴얼 보관함', '장비, 금기사항, 응급 연락'], ['recur', '반복 업무', '매주·매월·매년 돌아오는 일'],
  ['docs', '문서 초안', '회의록, 수리 요청, 물품 신청'], ['scale', '평가 도구 틀', 'ROM, MMT, NRS, BBS, MAS']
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
  if (!by.length) { out.append(C.blank('집계할 내용이 없습니다', '오늘 화면의 시간표에서 완료를 누르면 여기에 모입니다.')); return; }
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
    box('재평가 날짜', h('div', { class: 'inline' }, from, h('label', { class: 'unit' }, gapN, '일 뒤')), eo, h('div', { class: 'two' }, h('button', { type: 'button', class: 'primary', onclick: C.guard('저장하지 못했습니다.', async () => { const d = re(); if (!d) return; db.todos.push({ id: uid(), text: '재평가', subjectId: '', due: d, done: false, created: Date.now(), doneOn: '' }); C.render(); await save('todos'); C.toast('재평가를 할 일에 넣었습니다.'); }) }, '할 일에 넣기'), h('button', { type: 'button', class: 'ghost', onclick: copy(() => re()) }, '날짜 복사'))),
    box('만 나이', birth, ao),
    pt && box('BBS 합계', bo, acts(bbs), h('details', { class: 'more' }, h('summary', {}, '14개 항목 점수 넣기'), ...rows, h('button', { type: 'button', class: 'mini', onclick: () => { cs.b.fill(''); C.redraw(); } }, '점수 지우기')), h('p', { class: 'hint' }, '채점 기준과 해석은 원래 평가지를 따르세요.'))].filter(Boolean));
  run(); if (cs.b.some((x) => x !== '')) out.querySelector('.calc .more').open = true;
}

/* 매뉴얼 */
let mq = '';
function manual(out) {
  const { h } = C, box = h('div', {}), all = [...db.notes.values()].filter((n) => n.manual).sort((a, b) => a.title.localeCompare(b.title, 'ko'));
  const show = () => { const q = mq.toLowerCase(), l = all.filter((n) => !q || n.title.toLowerCase().includes(q) || n.text.toLowerCase().includes(q));
    box.replaceChildren(...(l.length ? l.map((n) => h('button', { type: 'button', class: 'item', onclick: () => C.openNote(n.id) }, h('span', { class: 't' }, C.nameOf(n)), h('span', { class: 'p' }, n.text.replace(/\s+/g, ' ').slice(0, 120)))) : [C.blank(q ? '찾는 매뉴얼이 없습니다' : '저장한 매뉴얼이 없습니다', q ? '검색어를 바꿔 보세요.' : '팀에서 검토한 내용을 아래 틀에 적어 두세요.')])); };
  out.append(h('input', { type: 'search', class: 'wide', placeholder: '매뉴얼 검색', 'aria-label': '매뉴얼 검색', value: mq, maxLength: 100, oninput: (e) => { mq = e.target.value.trim(); show(); } }), box, h('h2', {}, '새 매뉴얼'),
    ...cards(MANUALS, async (t, html) => { const n = await C.create(html, t === '빈 매뉴얼' ? '' : t, '', ymd(), true); await C.openNote(n.id); }));
  show();
}
const cards = (list, fn) => list.map(([t, d, html]) => C.h('button', { type: 'button', class: 'item', onclick: C.guard('만들지 못했습니다.', () => fn(t, html)) }, C.h('span', { class: 't' }, t), C.h('span', { class: 'p' }, d)));
const docs = (out) => out.append(C.h('p', { class: 'hint' }, '고르면 빈칸이 있는 메모가 만들어집니다. 채운 뒤 복사하거나 인쇄하세요.'), ...cards(docsOf(), async (t, html) => { const n = await C.create(html, t); await C.openNote(n.id); }));
const scale = (out) => out.append(C.h('p', { class: 'hint' }, '고르면 점수 칸이 있는 메모가 만들어집니다. 쓰던 메모에 넣으려면 도구 줄의 문구 버튼을 누르세요. ROM의 정상 범위는 참고값입니다.'), ...cards(SCALES.map(([t, html]) => [t, toText(html).split('\n').slice(1, 4).map((x) => x.replace(/^• /, '').split(':')[0]).join(', '), html]), async (t, html) => { const n = await C.create(html, t); await C.openNote(n.id); }));

/* 반복 업무 */
function recur(out) {
  const { h, icon } = C, text = h('input', { placeholder: '예: 전기치료 장비 점검', 'aria-label': '반복 업무', maxLength: 200, required: true });
  const kind = h('select', { 'aria-label': '주기', onchange: () => sync() }, ...Object.entries(RECUR).map(([k, n]) => h('option', { value: k }, n))), wd = h('select', { 'aria-label': '요일' }, ...[1, 2, 3, 4, 5, 6, 0].map((d) => h('option', { value: String(d) }, `${'일월화수목금토'[d]}요일`)));
  const mon = h('select', { 'aria-label': '월' }, ...Array.from({ length: 12 }, (_, i) => h('option', { value: String(i + 1) }, `${i + 1}월`))), md = h('select', { 'aria-label': '일' }, ...Array.from({ length: 31 }, (_, i) => h('option', { value: String(i + 1) }, i === 30 ? '31일(말일)' : `${i + 1}일`)));
  const lead = h('select', { 'aria-label': '미리 알림' }, ...[[0, '당일'], [1, '1일 전부터'], [3, '3일 전부터'], [7, '7일 전부터'], [14, '14일 전부터'], [30, '30일 전부터']].map(([v, n]) => h('option', { value: String(v) }, n))); lead.value = '3'; kind.value = 'month';
  const sync = () => { wd.hidden = kind.value !== 'week'; md.hidden = kind.value === 'week'; mon.hidden = kind.value !== 'year'; }; sync();
  const add = async () => { db.recurs.push({ id: uid(), text: text.value.trim(), kind: kind.value, day: Number(kind.value === 'week' ? wd.value : md.value), month: Number(mon.value), lead: Number(lead.value), from: today(), done: '' }); C.redraw(); await save('recurs'); C.toast('반복 업무를 넣었습니다.'); };
  out.append(h('form', { class: 'card form', onsubmit: C.guard('저장하지 못했습니다.', async (e) => { e.preventDefault(); const t = text.value.trim(); if (t && C.safe(t, add)) await add(); }) }, text, h('div', { class: 'inline' }, kind, mon, wd, md, lead, h('button', { class: 'primary' }, '추가'))),
    h('p', { class: 'hint' }, '정한 날이 가까워지면 오늘 화면에 나오고, 크롬 알림도 하루 한 번 보냅니다.'),
    ...(db.recurs.length ? db.recurs.map((r) => { const d = nextDue(r, today()); return h('div', { class: 'rowcard' }, h('div', { class: 'x' }, r.text, h('small', {}, `${recurText(r)}, 다음 ${d ? C.dateText(d) : '-'}`)),
      h('button', { type: 'button', class: 'icon', 'aria-label': `${r.text} 삭제`, title: '삭제', onclick: C.guard('삭제하지 못했습니다.', async () => {
        const i = db.recurs.indexOf(r); db.recurs = db.recurs.filter((x) => x.id !== r.id); C.redraw(); await save('recurs');
        C.toast('반복 업무를 삭제했습니다.', '되돌리기', C.guard('되돌리지 못했습니다.', async () => { db.recurs.splice(i, 0, r); C.redraw(); await save('recurs'); }));
      }) }, icon('x'))); }) : [C.blank('반복 업무가 없습니다', '장비 점검, 보수교육, 보고서 마감처럼 돌아오는 일을 넣어 두세요.')]));
}

/* 편집기 도구 줄의 문구 메뉴 */
export function fillPhraseMenu(box, ed, shut) {
  const { h } = C, b = (t, f) => h('button', { type: 'button', onclick: () => { shut(); f(); } }, t);
  box.replaceChildren(h('strong', {}, '자주 쓰는 문구'), ...(db.phrases.length ? db.phrases.map((p) => b(p.text, () => ed.insert(p.text))) : [h('p', { class: 'hint' }, '도구의 자주 쓰는 문구에서 추가하세요.')]),
    ...(db.prefs.dept === 'common' ? [] : [h('strong', {}, '평가 도구 틀'), ...SCALES.map(([t, html]) => b(t, () => ed.block(html)))]));
}
const VIEW = { build, phrase, stats, calc, manual, recur, docs, scale };
export const initTools = (ctx) => { C = ctx; };
export function drawTools(out, id) {
  const { h, icon } = C;
  if (!VIEW[id]) { out.append(h('div', { class: 'grid' }, ...LIST.filter(([k]) => k !== 'scale' || db.prefs.dept !== 'common').map(([k, n, d]) => h('button', { type: 'button', class: 'tile', onclick: () => C.openTool(k) }, h('b', {}, n), h('small', {}, d))))); return; }
  out.append(h('div', { class: 'thead' }, h('button', { type: 'button', class: 'icon', 'aria-label': '도구 목록으로', title: '도구 목록으로', onclick: () => C.openTool('') }, icon('back')), h('h2', {}, LIST.find(([k]) => k === id)[1])));
  VIEW[id](out);
}
