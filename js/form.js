// 작성 화면: 유형을 고르면 그 유형에 맞는 칸만 보인다
import { db, uid, ymd, hm, today, putRec, recs, guardOn } from './store.js';
import { TYPES, LEVELS, STEPS, fieldsOf, hasSt, titleOf, isSecret, cleanRec, parseTags, NEW_STAFF, COMP_ITEMS, LIMIT, textOf } from './recs.js';
import { suggest } from './smart.js';
import { filesBox, stopAll } from './files.js';
import { allTags, addWork, drop, setSt } from './ops.js';
import { DEPTS } from './dept.js';
import { line } from './editor.js';

let C, D = null, fresh = true, dirty = false, area = null, tipTimer = 0, keepTimer = 0;
const NAMES = { memo: '일반', work: '업무', meet: '회의', hand: '인수인계', equip: '장비', voice: '민원', edu: '교육', notice: '공지' };
const PLACE = { '': '메모', manual: '지침서', ref: '참고자료', rule: '규정', form: '서식' };
export const initForm = (ctx) => { C = ctx; };
export const isOpen = () => !!D;
export const isDirty = () => !!D && dirty;
export const openId = () => (D && !fresh ? D.id : '');
const secret = () => D.type !== 'memo' && isSecret(D);
/** 쓰던 내용은 옆 화면을 닫아도 남도록 브라우저를 끄면 사라지는 곳에 잠시 둔다. */
function touch() {
  dirty = true; clearTimeout(keepTimer); keepTimer = setTimeout(keep, 500);
  clearTimeout(tipTimer); tipTimer = setTimeout(tips, 600);
}
export function keep() { clearTimeout(keepTimer); if (D && dirty) chrome.storage.session.set({ draft: { d: D, fresh, at: Date.now() } }).catch((err) => console.warn('[업무 메모장] 임시 저장 실패', err)); }
export async function keepNow() { clearTimeout(keepTimer); if (D && dirty) await chrome.storage.session.set({ draft: { d: D, fresh, at: Date.now() } }); }
export const dropDraft = () => { clearTimeout(keepTimer); return chrome.storage.session.remove('draft').catch(() => {}); };
export async function savedDraft() { const { draft } = await chrome.storage.session.get('draft'); return draft?.d && typeof draft.d === 'object' ? draft : null; }

function setup() { // 유형에 따라 처음 값을 채운다

  if (D.type !== 'memo' && TYPES[D.type].subs && !Object.hasOwn(TYPES[D.type].subs, D.sub || '')) D.sub = Object.keys(TYPES[D.type].subs)[0];
  if (D.type !== 'memo' && !TYPES[D.type].subs) D.sub = '';
  if (fresh && !['work', 'memo'].includes(D.type) && !D.date) D.date = today();
  const list = D.type === 'edu' && fresh ? { new: NEW_STAFF, comp: COMP_ITEMS }[D.sub] : null;
  if (list && (!D.items?.length || D.auto)) { D.items = list.map((t) => ({ id: uid(), t, on: false, n: 0 })); D.auto = true; } else if (D.auto && !list) { D.items = []; D.auto = false; }
}
/** 새로 쓰거나(id 없음) 있는 기록을 연다. */
export function show(rec, preset = {}) {
  stopAll(); area = null; dirty = false; fresh = !rec;
  D = rec ? structuredClone(rec) : { id: uid(), type: 'memo', sub: '', title: '', level: 'norm', st: 'plan', tags: [], star: false, files: [], box: '', ...preset };
  D.items ||= []; D.more ||= []; setup(); draw(); C.$('form').hidden = false; C.$('form').scrollTop = 0;
}
export function resume(draft) { D = draft.d; fresh = draft.fresh === true; dirty = true; D.items ||= []; D.more ||= []; D.tags ||= []; D.files ||= []; draw(); C.$('form').hidden = false; }
export function hide() { stopAll(); clearTimeout(tipTimer); D = null; dirty = false; area = null; C.$('form').hidden = true; C.$('form').replaceChildren(); dropDraft(); }

const seg = (name, opts, get, set, again) => {
  const { h } = C, bs = Object.entries(opts).map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String(get() === k), onclick: () => { set(k); touch(); bs.forEach((b, i) => b.setAttribute('aria-pressed', String(Object.keys(opts)[i] === k))); if (again) draw(); } }, n));
  return h('div', { class: 'pick', role: 'group', 'aria-label': name }, ...bs);
};
const wrap = (label, ...k) => C.h('div', { class: 'fld' }, C.h('span', { class: 'lb' }, label), ...k);
function input(key, label, kind, hint) {
  const { h } = C, on = (e) => { D[key] = e.target.value; touch(); };
  if (kind === 'area' || kind === 'decide') {
    const x = h('textarea', { rows: 3, placeholder: hint || '', maxLength: LIMIT.area, value: D[key] || '', oninput: on, onfocus: () => { area = x; } }); x.dataset.f = key;
    return kind === 'area' ? h('label', { class: 'fld' }, h('span', { class: 'lb' }, label), x) : h('div', { class: 'fld' }, h('label', {}, h('span', { class: 'lb' }, label), x), follow());
  }
  if (kind === 'pick') return wrap(label, seg(label, hint, () => D[key] || Object.keys(hint)[0], (v) => { D[key] = v; }));
  if (kind === 'when') return h('div', { class: 'fld pair' }, h('label', {}, h('span', { class: 'lb' }, label), h('input', { type: 'date', value: D[key] || '', oninput: on })), h('label', {}, h('span', { class: 'lb' }, '시각'), h('input', { type: 'time', value: D.at || '', oninput: (e) => { D.at = e.target.value; touch(); } })));
  if (kind === 'items' || kind === 'scores') return items(label, kind, hint);
  const p = kind === 'date' ? { type: 'date' } : kind === 'num' ? { type: 'number', min: 0, max: 99999, step: 1, inputMode: 'numeric' } : { type: 'text', maxLength: LIMIT.text, placeholder: hint || '' };
  return h('label', { class: 'fld' }, h('span', { class: 'lb' }, label), h('input', { ...p, value: D[key] ?? '', oninput: kind === 'num' ? (e) => { D[key] = Number(e.target.value) || 0; touch(); } : on }));
}
function items(label, kind, hint) {
  const { h, icon } = C, box = h('div', { class: 'items' }), add = h('input', { placeholder: hint, 'aria-label': hint, maxLength: 200 }), sum = h('small', {});
  const put = () => { const t = add.value.trim(); if (!t) return; D.auto = false; D.items.push({ id: uid(), t, on: false, n: 0 }); add.value = ''; touch(); paint(); add.focus(); };
  const paint = () => {
    const did = D.items.filter((x) => (kind === 'scores' ? x.n : x.on)).length, avg = kind === 'scores' && did ? `, 평균 ${(D.items.reduce((a, x) => a + x.n, 0) / did).toFixed(1)}점` : '';
    sum.textContent = D.items.length ? ` ${D.items.length}개 중 ${did}개${kind === 'scores' ? ' 평가' : ' 완료'}${avg}` : '';
    box.replaceChildren(...D.items.map((x) => {
      const ctl = kind === 'scores' ? h('select', { 'aria-label': `${x.t} 점수`, onchange: (e) => { x.n = Number(e.target.value); D.auto = false; touch(); paint(); } }, ...[0, 1, 2, 3, 4, 5].map((n) => h('option', { value: String(n), selected: x.n === n }, n ? `${n}점` : '-')))
        : h('input', { type: 'checkbox', checked: x.on, onchange: (e) => { x.on = e.target.checked; D.auto = false; touch(); paint(); } });
      return h('div', { class: `it${x.on ? ' on' : ''}` }, h('label', {}, ...(kind === 'scores' ? [h('span', {}, x.t), ctl] : [ctl, h('span', {}, x.t)])), h('button', { type: 'button', class: 'icon', 'aria-label': `${x.t} 빼기`, title: '빼기', onclick: () => { D.items = D.items.filter((y) => y !== x); D.auto = false; touch(); paint(); } }, icon('x')));
    }));
  };
  add.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); put(); } });
  paint(); return h('div', { class: 'fld' }, h('span', { class: 'lb' }, label, sum), box, h('div', { class: 'addrow' }, add, h('button', { type: 'button', class: 'ghost', onclick: put }, '추가')));
}
/** 회의에서 나온 후속 조치. 저장하면 업무가 되어 일정과 홈에도 보인다. */
function follow() {
  const { h, icon } = C, box = h('div', { class: 'items' }), t = h('input', { placeholder: '할 일', 'aria-label': '후속 조치', maxLength: 200 }), who = h('input', { placeholder: '담당', 'aria-label': '담당자', maxLength: 50 }), due = h('input', { type: 'date', 'aria-label': '기한' });
  const paint = () => box.replaceChildren(...recs((r) => r.ref === D.id).map((r) => h('div', { class: `it${r.st === 'done' ? ' on' : ''}` }, h('span', {}, r.title, h('small', {}, [STEPS[r.st], r.who, r.due && C.dateText(r.due)].filter(Boolean).join(', '))))),
    ...D.more.map((x) => h('div', { class: 'it' }, h('span', {}, x.title, h('small', {}, ['저장하면 업무에 추가', x.who, x.due && C.dateText(x.due)].filter(Boolean).join(', '))), h('button', { type: 'button', class: 'icon', 'aria-label': `${x.title} 빼기`, title: '빼기', onclick: () => { D.more = D.more.filter((y) => y !== x); touch(); paint(); } }, icon('x')))));
  const put = () => { if (!t.value.trim()) return; D.more.push({ title: t.value.trim(), who: who.value.trim(), due: due.value }); t.value = who.value = due.value = ''; touch(); paint(); t.focus(); };
  const all = () => { const have = new Set([...recs((r) => r.ref === D.id), ...D.more].map((x) => x.title)), l = String(D.decide || '').split('\n').map((x) => x.replace(/^\s*[-*•]\s*/, '').trim()).filter((x) => x && !have.has(x)); if (!l.length) { C.toast('옮길 결정사항이 없습니다.'); return; } l.forEach((x) => D.more.push({ title: x.slice(0, 300), who: '', due: '' })); touch(); paint(); };
  t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); put(); } });
  paint(); return h('div', { class: 'follow' }, h('div', { class: 'lb' }, '후속 조치', h('button', { type: 'button', class: 'mini', onclick: all }, '결정사항에서 옮기기')), box, h('div', { class: 'addrow' }, t, who, due, h('button', { type: 'button', class: 'ghost', onclick: put }, '추가')));
}
const allText = () => [D.title, ...Object.entries(D).filter(([k, v]) => typeof v === 'string' && !['id', 'title', 'type', 'sub', 'level', 'st', 'date', 'due', 'end', 'at', 'box', 'every', 'kind', 'ref', 'doneOn'].includes(k)).map(([, v]) => v), ...D.items.map((x) => x.t), ...D.more.map((x) => `${x.title} ${x.who}`)].join('\n');
function tips() {
  const { h, $ } = C, box = $('formTips'); if (!D || !box) return;
  const v = suggest(allText(), allTags(), D.tags), out = v.tags.map((t) => h('button', { type: 'button', class: 'chip', onclick: () => { D.tags = parseTags([...D.tags, t].join(' ')); $('formTags').value = D.tags.map((x) => `#${x}`).join(' '); touch(); tips(); } }, `#${t}`));
  if (fresh && D.type === 'memo' && v.type && (guardOn.on || v.type !== 'voice')) out.push(h('button', { type: 'button', class: 'chip', onclick: () => { change(v.type); } }, `${NAMES[v.type]} 유형으로 바꾸기`));
  box.replaceChildren(...(out.length ? [h('small', {}, '추천'), ...out] : []));
}
function change(type) {
  if (type === 'voice' && !guardOn.on) { C.needLock('민원 기록'); return; }
  D.type = type; setup(); dirty = true; draw();
}
function draw() {
  const { h, icon, $ } = C, memo = D.type === 'memo', T = memo ? null : TYPES[D.type], [tn, hint] = memo ? ['제목', '예: 외부 교육 신청 방법'] : titleOf(D.type, D.sub);
  const title = T?.long ? h('textarea', { rows: 3, maxLength: 2000, placeholder: hint, value: D.title, id: 'formName', onfocus: () => { area = title; } }) : h('input', { maxLength: LIMIT.text, placeholder: hint, value: D.title, id: 'formName' });
  title.dataset.f = 'title'; title.addEventListener('input', () => { D.title = title.value; touch(); });
  const talk = (t) => { const x = area?.isConnected ? area : $('form').querySelector('textarea') || title, k = x.dataset.f; x.value = `${x.value}${x.value && !/\s$/.test(x.value) ? ' ' : ''}${t}`; D[k] = x.value; touch(); };
  const star = h('button', { type: 'button', class: 'ghost starry', 'aria-pressed': String(!!D.star), onclick: () => { D.star = !D.star; star.setAttribute('aria-pressed', String(D.star)); touch(); } }, icon('star'), '즐겨찾기');
  const files = filesBox({ get: () => D.files, set: (v) => { D.files = v; touch(); }, text: talk }); files.firstChild.append(star);
  const body = [
    fresh ? h('div', { class: 'types', role: 'group', 'aria-label': '업무 유형' }, ...Object.entries(NAMES).map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String(D.type === k), onclick: () => change(k) }, n))) : null,
    T?.subs ? wrap('구분', seg('구분', Object.fromEntries(Object.entries(T.subs).filter(([k]) => guardOn.on || k !== 'comp')), () => D.sub, (v) => { D.sub = v; setup(); }, true)) : null,
    memo ? wrap('넣을 곳', seg('넣을 곳', PLACE, () => D.box || '', (v) => { D.box = v; })) : null,
    wrap('중요도', seg('중요도', LEVELS, () => D.level, (v) => { D.level = v; })),
    h('label', { class: 'fld' }, h('span', { class: 'lb' }, tn), title),
    ...(memo ? [input('body', '내용', 'area', '자유롭게 적으세요')] : fieldsOf(D.type, D.sub).map((f) => input(...f))),
    T?.ok ? h('label', { class: 'fld okrow' }, h('input', { type: 'checkbox', checked: D.st === 'done', onchange: (e) => { D.st = e.target.checked ? 'done' : 'plan'; touch(); } }), T.ok[0]) : null,
    T && hasSt(D.type, D.sub) ? wrap('진행 상태', seg('진행 상태', STEPS, () => D.st, (v) => { D.st = v; })) : null,
    h('label', { class: 'fld' }, h('span', { class: 'lb' }, '태그'), h('input', { id: 'formTags', placeholder: '#온열치료기 #수리', maxLength: 200, value: D.tags.map((t) => `#${t}`).join(' '), onchange: (e) => { D.tags = parseTags(e.target.value); e.target.value = D.tags.map((t) => `#${t}`).join(' '); touch(); }, oninput: (e) => { D.tags = parseTags(e.target.value); touch(); } })),
    h('div', { class: 'chips tips', id: 'formTips' }), files,
    memo && fresh ? h('details', { class: 'more' }, h('summary', {}, '양식으로 시작하기'), h('div', { class: 'chips' }, ...DEPTS[db.prefs.dept || 'pt'].templates.filter(([t]) => t !== '빈 메모').map(([t, d, html]) => h('button', { type: 'button', class: 'chip', title: d, onclick: C.guard('메모를 만들지 못했습니다.', () => rich(html, t)) }, t)))) : null
  ];
  const f = h('form', { onsubmit: (e) => { e.preventDefault(); save(); } },
    h('header', {}, h('button', { type: 'button', class: 'icon', 'aria-label': '목록으로', title: '목록으로', onclick: () => C.leaveForm() }, icon('back')), h('h2', {}, fresh ? '새 기록' : memo ? '메모' : T.subs ? T.subs[D.sub] : T.name),
      h('small', {}, fresh ? `${ymd()} ${hm()} 자동 기록` : `${stamp(D.created)} 작성`), fresh ? null : h('button', { type: 'button', class: 'icon', 'aria-label': '글로 복사', title: '글로 복사', onclick: C.guard('복사하지 못했습니다.', async () => { await navigator.clipboard.writeText(asText(D)); C.toast('기록을 복사했습니다.'); }) }, icon('copy')),
      fresh ? null : h('button', { type: 'button', class: 'icon danger', 'aria-label': '삭제', title: '삭제', onclick: C.guard('삭제하지 못했습니다.', async () => { const { id } = D; C.closeForm(); await drop(id); }) }, icon('trash'))),
    h('div', { class: 'fbody' }, ...body.filter(Boolean)),
    h('footer', {}, h('p', {}, secret() ? '화면 잠금을 켠 동안에만 보이는 기록입니다. 환자 이름과 등록번호는 적지 마세요.' : '환자 이름과 등록번호는 적지 마세요. 정식 기록은 병원 전산에 남깁니다.'), h('button', { class: 'primary', id: 'formSave' }, '저장')));
  $('form').replaceChildren(f); tips();
}
const stamp = (n) => { const d = new Date(n); return `${ymd(d)} ${hm(d)}`; };
/** 기록을 메신저에 붙여넣을 글로 바꾼다. */
export function asText(r) {
  const T = TYPES[r.type], out = [`[${T.subs ? T.subs[r.sub] : T.name}] ${r.title}`]; if (r.level !== 'norm') out[0] = `(${LEVELS[r.level]}) ${out[0]}`;
  for (const [k, label, kind, opt] of fieldsOf(r.type, r.sub)) {
    if (kind === 'items') { if (r.items?.length) out.push(`${label}:`, ...r.items.map((x) => `${x.on ? '☑' : '☐'} ${x.t}`)); } else if (kind === 'scores') { if (r.items?.length) out.push(`${label}:`, ...r.items.map((x) => `- ${x.t}: ${x.n || '-'}`)); }
    else { let v = r[k]; if (kind === 'pick') v = opt[v || '']; if (kind === 'when' && v && r.at) v += ` ${r.at}`; if (v !== undefined && v !== '') out.push(`${label}: ${String(v).includes('\n') ? '\n' : ''}${v}`); }
  }
  if (T.ok) out.push(r.st === 'done' ? T.ok[1] : '미확인'); else if (hasSt(r.type, r.sub)) out.push(`상태: ${STEPS[r.st]}`);
  if (r.tags.length) out.push(r.tags.map((t) => `#${t}`).join(' '));
  return out.join('\n');
}
async function rich(html, t) { // 양식을 고르면 편집기로 이어서 쓴다
  const meta = { level: D.level, tags: D.tags, files: D.files, star: D.star, box: D.box }, title = D.title.trim() || t, extra = String(D.body || '').split('\n').filter((x) => x.trim()).map((x) => line(x)).join('');
  C.closeForm(); await C.openNote((await C.createMemo(html + extra, title, meta)).id);
}
export async function save(sure) {
  if (!D) return;
  const { $ } = C, btn = $('formSave'); if (btn.disabled) return;
  if (!D.title.trim() && !(D.type === 'memo' && (D.body || '').trim())) { C.toast(D.type === 'memo' ? '제목이나 내용을 적어 주세요.' : `${titleOf(D.type, D.sub)[0]} 칸을 적어 주세요.`); $('formName').focus(); return; }
  if (D.end && D.date && D.end < D.date) { C.toast('끝나는 날이 시작하는 날보다 빠릅니다.'); return; }
  if (secret() && !guardOn.on) { C.needLock('이 기록'); return; }
  if (sure !== true && !C.safe(`${allText()}\n${D.tags.join(' ')}`, () => save(true))) return;
  btn.disabled = true; stopAll();
  try {
    if (D.type === 'memo') { const d = D, n = await C.createMemo(String(d.body || '').split('\n').map((x) => line(x)).join('') || line(), d.title.trim(), d); C.closeForm(); C.render(); C.toast('메모를 저장했습니다.', '편집기로 열기', () => C.openNote(n.id)); return; }
    const old = db.recs.get(D.id), r = cleanRec({ ...D, updated: Date.now(), created: old?.created || Date.now(), doneOn: D.st === 'done' ? D.doneOn || today() : undefined }), more = D.more;
    if (!r) throw new Error('형식 오류');
    if (textOf(r).length > 60000) { C.toast('내용이 너무 깁니다.'); btn.disabled = false; return; }
    const loop = r.type === 'equip' && r.sub === 'check' && r.every && r.st === 'done' && !r.next && old?.st !== 'done'; // 반복 점검을 끝내면 다음 점검이 생긴다
    await putRec(loop ? { ...r, st: 'plan', doneOn: undefined } : r); for (const x of more) await addWork({ title: x.title, who: x.who, due: x.due, ref: r.id, tags: r.tags });
    C.closeForm(); C.render(); if (loop) { await setSt(r.id, 'done'); return; } C.toast(more.length ? `저장했습니다. 후속 조치 ${more.length}건을 업무에 넣었습니다.` : '저장했습니다.');
  } catch (err) { btn.disabled = false; console.error('[업무 메모장] 저장 실패', err); C.toast('저장하지 못했습니다. 다시 시도해 주세요.'); }
}
