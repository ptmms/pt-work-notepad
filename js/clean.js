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

export const REPEAT = { once: '한 번', day: '매일', week: '평일', end: '주말' };
const day0 = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
/** 매일 체크리스트. at은 업무 시각으로, 있으면 10분 전에 알린다. */
export function cleanRoutines(a) {
  const today = day0();
  return arr(a).filter((r) => r && ID.test(r.id) && str(r.text, 200)).slice(0, 200).map((r) => ({
    id: r.id, text: str(r.text, 200), rep: Object.hasOwn(REPEAT, r.rep || '') ? r.rep : 'day', at: okTime(r.at) ? r.at : '',
    done: arr(r.done).filter(okDate).sort().slice(-120), ...(ID.test(r.def) ? { def: r.def } : {})
  })).filter((r) => r.rep !== 'once' || !r.done.length || r.done[0] >= today); // 끝낸 한 번짜리는 다음 날 정리
}
export const DAYKIND = { off: '휴일', work: '휴일 근무' };
/** 직접 표시한 휴일·휴일 근무 */
export const cleanCal = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, v]) => okDate(k) && v && Object.hasOwn(DAYKIND, v.k || '')).slice(-800).map(([k, v]) => [k, { k: v.k, t: str(v.t, 60) }]));
/** 시간대별 혼잡도: 1 여유, 2 보통, 3 혼잡 */
export const cleanBusy = (o, from) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, v]) => okDate(k) && k >= (from || '') && v && typeof v === 'object').map(([k, v]) => [k, Object.fromEntries(Object.entries(v).filter(([t, n]) => okTime(t) && [1, 2, 3].includes(n)))]));
