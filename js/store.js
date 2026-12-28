// 저장소: 메모는 하나당 키 하나(note:<id>)로 저장해 큰 메모가 많아도 저장이 가볍다
const CLIENT = crypto.randomUUID();
import { okDate, okTime, cleanDay, cleanRecurs, cleanPhrases, cleanTimers, cleanTypes } from './clean.js';
import { DEPTS } from './dept.js';
import { inSpan, workDay } from './work.js';
import { DEFAULT_EMOJI, MAX_FAV, emojisIn } from './emoji.js';
export const db = { notes: new Map(), subjects: [], todos: [], routines: [], daily: '', prefs: {}, days: new Map(), recurs: [], phrases: [], timers: [], hdone: [] };
export const COLORS = ['#1F6F54', '#2E62C4', '#C8382E', '#7A44B8', '#B0690F', '#0E7C8C', '#B8336A', '#5B6470'];

export const uid = () => crypto.randomUUID();
const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hm = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const ID = { test: (v) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v) };
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
export const isDate = okDate;
const def = (x) => (ID.test(x.def) ? { def: x.def } : {}); // 부서 기본값에서 온 항목 표시
export const dayDiff = (s) => {
  const a = s.split('-'), n = new Date();
  return Math.round((Date.UTC(a[0], a[1] - 1, a[2]) - Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5);
};

// 저장소·백업 파일에서 읽은 값은 항상 형식을 검사한 뒤 사용한다
const num = (v) => (Number.isFinite(v) ? v : Date.now());
export function cleanNote(n) {
  if (!n || !ID.test(n.id)) return null;
  return {
    id: n.id, title: str(n.title, 200), subjectId: ID.test(n.subjectId) ? n.subjectId : '',
    date: isDate(n.date) ? n.date : ymd(), created: num(n.created), updated: num(n.updated), pinned: n.pinned === true, manual: n.manual === true,
    html: typeof n.html === 'string' ? n.html : '', text: typeof n.text === 'string' ? n.text : '',
    marks: Array.isArray(n.marks) ? n.marks.filter((m) => m && typeof m.t === 'string' && typeof m.m === 'string' && Number.isInteger(m.i)) : []
  };
}
export function cleanSubjects(a) {
  return (Array.isArray(a) ? a : []).filter((s) => s && ID.test(s.id) && str(s.name, 40).trim()).slice(0, 100).map((s) => ({
    id: s.id, name: str(s.name, 40).trim(), color: COLORS.includes(s.color) ? s.color : COLORS[0],
    slots: (Array.isArray(s.slots) ? s.slots : []).filter((x) => x && x.d >= 0 && x.d <= 6 && okTime(x.s) && okTime(x.e) && x.s !== x.e)
      .slice(0, 20).map((x) => ({ d: Number(x.d), s: x.s, e: x.e })), ...def(s)
  }));
}
export function cleanTodos(a) {
  return (Array.isArray(a) ? a : []).filter((t) => t && ID.test(t.id) && str(t.text, 300).trim()).map((t) => ({
    id: t.id, text: str(t.text, 300), subjectId: ID.test(t.subjectId) ? t.subjectId : '', due: isDate(t.due) ? t.due : '', done: t.done === true, created: num(t.created), doneOn: isDate(t.doneOn) ? t.doneOn : ''
  }));
}
/** 표시 이름: 1~5글자. 비었거나 겹치는 이름은 기본값으로 되돌린다. */
export function cleanMarks(m) {
  const out = {}, seg = new Intl.Segmenter('ko', { granularity: 'grapheme' });
  for (const k of ['imp', 'ask', 'hand', 'todo']) { const v = [...seg.segment(str(m?.[k], 40).replace(/[\u0000-\u001f\[\]]/g, '').trim())].slice(0, 5).map((x) => x.segment).join(''); if (v) out[k] = v; }
  return out;
}
export const BASE_BG = 'rgb(219, 232, 243)';
const RULE_KIND = { solid: 1, dash: 1, dot: 1, double: 1, thick: 1 };
const rgb = (v, d) => (typeof v === 'string' && /^rgb\(\d{1,3}, \d{1,3}, \d{1,3}\)$/.test(v) ? v : d);
export const cleanPrefs = (p) => ({
  theme: ['auto', 'light', 'dark'].includes(p?.theme) ? p.theme : 'auto', size: ['s', 'm', 'l'].includes(p?.size) ? p.size : 'm',
  color: rgb(p?.color, 'rgb(34, 89, 189)'), hl: rgb(p?.hl, 'rgb(255, 233, 138)'), ul: rgb(p?.ul, 'rgb(200, 45, 35)'),
  emoji: Array.isArray(p?.emoji) ? [...new Set(p.emoji.flatMap(emojisIn))].slice(0, MAX_FAV) : DEFAULT_EMOJI,
  left: p?.left === true, gdays: [1, 3, 7].includes(p?.gdays) ? p.gdays : 1, marks: cleanMarks(p?.marks),
  bg: rgb(p?.bg, BASE_BG), rule: Object.hasOwn(RULE_KIND, p?.rule) ? p.rule : 'solid', ruleColor: rgb(p?.ruleColor, ''),
  dock: ['bottom', 'top', 'right'].includes(p?.dock) ? p.dock : 'bottom', open: p?.open === true,
  dept: Object.hasOwn(DEPTS, p?.dept || '') ? p.dept : '', types: cleanTypes(p?.types),
  from: okTime(p?.from) ? p.from : '08:30', to: okTime(p?.to) && p.to !== p.from ? p.to : '17:30', step: [20, 30, 40, 60].includes(p?.step) ? p.step : 30,
  purge: [30, 90, 180, 365].includes(p?.purge) ? p.purge : 0, idle: [1, 5, 10, 30].includes(p?.idle) ? p.idle : 5, gcal: p?.gcal === true,
  dh: Math.min(900, Math.max(110, Number(p?.dh) || 220)), dw: Math.min(700, Math.max(290, Number(p?.dw) || 320))
});
export const REPEAT = { once: '한 번', day: '매일', week: '평일', end: '주말' };
export function cleanRoutines(a) {
  const today = ymd();
  return (Array.isArray(a) ? a : []).filter((r) => r && ID.test(r.id) && str(r.text, 200).trim()).slice(0, 200).map((r) => ({
    id: r.id, text: str(r.text, 200).trim(), rep: Object.hasOwn(REPEAT, r.rep) ? r.rep : 'day',
    done: (Array.isArray(r.done) ? r.done : []).filter((d) => typeof d === 'string' && isDate(d)).sort().slice(-120), ...def(r)
  })).filter((r) => r.rep !== 'once' || !r.done.length || r.done[0] >= today); // 끝낸 한 번짜리는 다음 날 정리
}
export const dueOn = (rep, d) => rep === 'day' || rep === 'once' || (rep === 'end') === (d.getDay() % 6 === 0);
export function streak(r) {
  if (r.rep === 'once') return 0;
  const has = new Set(r.done), d = new Date(); let n = 0;
  for (let i = 0; i < 180; i++, d.setDate(d.getDate() - 1)) {
    if (!dueOn(r.rep, d)) continue;
    if (has.has(ymd(d))) n++; else if (i) break;
  }
  return n;
}
export const saveRoutines = () => set({ routines: db.routines });
export const saveDaily = () => set({ daily: { text: db.daily, w: CLIENT } });

export async function load() {
  const all = await chrome.storage.local.get(null);
  for (const k in all) {
    if (k.startsWith('note:')) { const n = cleanNote(all[k]); if (n) db.notes.set(n.id, n); }
  }
  db.subjects = cleanSubjects(all.subjects);
  db.todos = cleanTodos(all.todos);
  db.routines = cleanRoutines(all.routines);
  db.daily = str(all.daily?.text, 50000);
  db.prefs = cleanPrefs(all.prefs);
  for (const k in all) if (k.startsWith('day:') && isDate(k.slice(4))) db.days.set(k.slice(4), cleanDay(all[k]?.e));
  db.recurs = cleanRecurs(all.recurs); db.phrases = cleanPhrases(all.phrases); db.timers = cleanTimers(all.timers); db.hdone = cleanKeys(all.hdone);
  return all;
}
export const set = (obj) => chrome.storage.local.set(obj);
export function putNote(n) {
  db.notes.set(n.id, n);
  return set({ [`note:${n.id}`]: { ...n, w: CLIENT } });
}
export function removeNote(id) {
  db.notes.delete(id);
  return chrome.storage.local.remove(`note:${id}`);
}
export const cleanKeys = (a) => (Array.isArray(a) ? a : []).filter((x) => typeof x === 'string' && x.length < 500);
/** 하루 시간표 저장. 비어 있으면 키를 지운다. */
export function putDay(day, list) {
  if (!list.length) { db.days.delete(day); return chrome.storage.local.remove(`day:${day}`); }
  db.days.set(day, list); return set({ [`day:${day}`]: { e: list, w: CLIENT } });
}
export const save = (...keys) => set(Object.fromEntries(keys.map((k) => [k, db[k]])));
export const today = () => workDay(db.prefs.from, db.prefs.to);
export const typesNow = () => (db.prefs.types.length ? db.prefs.types : DEPTS[db.prefs.dept || 'pt'].types);
/** 부서를 바꾸면 새 부서의 기본값을 더하고, 이전 부서의 기본값 중 쓰지 않은 것만 정리한다. */
export async function applyDept(id) {
  const D = DEPTS[id], used = new Set([...[...db.notes.values()].map((n) => n.subjectId), ...db.todos.map((t) => t.subjectId)]);
  const has = (list, k, v) => list.some((x) => x[k] === v);
  db.subjects = db.subjects.filter((s) => !s.def || s.def === id || used.has(s.id) || s.slots.length);
  D.cats.forEach(([k, name, c]) => { if (!has(db.subjects, 'name', name)) db.subjects.push({ id: `${id}-${k}`, name, color: COLORS[c], slots: [], def: id }); });
  db.routines = db.routines.filter((r) => !r.def || r.def === id || r.done.length);
  D.checks.forEach((text) => { if (!has(db.routines, 'text', text)) db.routines.push({ id: uid(), text, rep: 'day', done: [], def: id }); });
  db.phrases = db.phrases.filter((p) => !p.def || p.def === id);
  D.phrases.forEach((text) => { if (!has(db.phrases, 'text', text)) db.phrases.push({ id: uid(), text, def: id }); });
  db.prefs.dept = id; db.prefs.types = [];
  await save('subjects', 'routines', 'phrases', 'prefs');
}
/** 오래된 메모 삭제. 고정한 메모와 매뉴얼은 남긴다. */
export const oldNotes = (days) => (days ? [...db.notes.values()].filter((n) => !n.pinned && !n.manual && Date.now() - n.updated > days * 864e5) : []);
export async function purge() {
  const ids = oldNotes(db.prefs.purge).map((n) => n.id); if (!ids.length) return 0;
  await chrome.storage.local.remove(ids.map((id) => `note:${id}`)); ids.forEach((id) => db.notes.delete(id)); return ids.length;
}
export const saveSubjects = () => set({ subjects: db.subjects });
export const saveTodos = () => set({ todos: db.todos });
export const savePrefs = () => set({ prefs: db.prefs });

// 사이드 패널과 전체 화면을 동시에 열어도 내용이 맞도록 변경을 전달한다
export function watch(cb) {
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local') return;
    let touched = false, clip = false;
    const ids = [];
    for (const k in ch) {
      const v = ch[k].newValue;
      if (k.startsWith('clip:')) { if (v) clip = true; }
      else if (k.startsWith('note:')) {
        if (v?.w === CLIENT) continue;
        const id = k.slice(5), n = v && cleanNote(v);
        if (n) db.notes.set(id, n); else if (!db.notes.delete(id)) continue;
        ids.push(id); touched = true;
      } else if (k === 'subjects') { db.subjects = cleanSubjects(v); touched = true; }
      else if (k === 'todos') { db.todos = cleanTodos(v); touched = true; }
      else if (k === 'routines') { db.routines = cleanRoutines(v); touched = true; }
      else if (k === 'daily') { if (v?.w !== CLIENT) { db.daily = str(v?.text, 50000); touched = true; } }
      else if (k === 'prefs') { db.prefs = cleanPrefs(v); touched = true; }
      else if (k.startsWith('day:')) { if (v?.w === CLIENT) continue; const d = k.slice(4), e = cleanDay(v?.e); if (e.length) db.days.set(d, e); else if (!db.days.delete(d)) continue; touched = true; }
      else if (k === 'recurs') { db.recurs = cleanRecurs(v); touched = true; }
      else if (k === 'phrases') { db.phrases = cleanPhrases(v); touched = true; }
      else if (k === 'timers') { db.timers = cleanTimers(v); touched = true; }
      else if (k === 'hdone') { db.hdone = cleanKeys(v); touched = true; }
    }
    if (touched || clip) cb({ ids, clip, touched });
  });
}
export const subjectOf = (id) => db.subjects.find((s) => s.id === id);
/** 지금(또는 10분 안에 시작하는) 시간에 맞는 분류. 자정을 넘기는 근무도 찾는다. */
export function currentSubject(now = new Date()) {
  const at = (d, x) => { const t = hm(d), w = d.getDay(); return x.s < x.e ? x.d === w && inSpan(t, x.s, x.e) : (x.d === w && t >= x.s) || ((x.d + 1) % 7 === w && t < x.e); };
  const hit = (d) => db.subjects.find((s) => s.slots.some((x) => at(d, x)));
  return hit(now) || hit(new Date(now.getTime() + 10 * 60000));
}
