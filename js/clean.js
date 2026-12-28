// 업무 데이터의 형식 검사 (화면과 백그라운드에서 함께 쓴다)
const DATE = /^\d{4}-\d{2}-\d{2}$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/, ID = { test: (v) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v) };
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n).trim() : ''), arr = (a) => (Array.isArray(a) ? a : []);
const int = (v, a, b, d) => (Number.isInteger(v) && v >= a && v <= b ? v : d);
export const okDate = (s) => { if (typeof s !== 'string' || !DATE.test(s)) return false; const d = new Date(`${s}T00:00:00Z`); return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === s; };
export const okTime = (s) => typeof s === 'string' && TIME.test(s);
export const STATES = { run: '진행', done: '완료', cancel: '취소' };
export const cleanDay = (a) => arr(a).filter((e) => e && ID.test(e.id) && okTime(e.t) && str(e.type, 30)).slice(0, 200).map((e) => ({ id: e.id, t: e.t, type: str(e.type, 30), st: Object.hasOwn(STATES, e.st || '') ? e.st : '', rec: e.rec === true }));
export const cleanRecurs = (a) => arr(a).filter((r) => r && ID.test(r.id) && str(r.text, 200) && ['week', 'month', 'year'].includes(r.kind)).slice(0, 200).map((r) => ({
  id: r.id, text: str(r.text, 200), kind: r.kind, day: r.kind === 'week' ? int(r.day, 0, 6, 1) : int(r.day, 1, 31, 1), month: int(r.month, 1, 12, 1),
  lead: int(r.lead, 0, 30, 3), from: okDate(r.from) ? r.from : '2000-01-01', done: okDate(r.done) ? r.done : ''
}));
export const cleanPhrases = (a) => arr(a).filter((p) => p && ID.test(p.id) && str(p.text, 500)).slice(0, 300).map((p) => ({ id: p.id, text: str(p.text, 500), ...(ID.test(p.def || '') ? { def: p.def } : {}) }));
export const cleanTimers = (a) => arr(a).filter((t) => t && ID.test(t.id) && Number.isFinite(t.end) && Number.isFinite(t.min)).slice(0, 12).map((t) => ({ id: t.id, label: str(t.label, 40) || '타이머', min: t.min, end: t.end }));
export const cleanTypes = (a) => [...new Set(arr(a).map((x) => str(x, 30)).filter(Boolean))].slice(0, 40);
