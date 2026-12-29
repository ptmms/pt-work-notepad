// 업무 계산: 시간표, 반복 업무, 건수, 개인정보 검사 (화면과 백그라운드에서 함께 쓴다)
const pad = (n) => String(n).padStart(2, '0');
export const ymdOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return ymdOf(d); };
export const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const toTime = (m) => { const x = ((m % 1440) + 1440) % 1440; return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`; };

/** 시작~종료 안에 있는지. 종료가 더 이르면 자정을 넘긴 것으로 본다. */
export const inSpan = (t, s, e) => (s < e ? t >= s && t < e : t >= s || t < e);
/** 근무가 자정을 넘기면 새벽에는 전날 근무로 본다. */
export function workDay(from, to, now = new Date()) {
  const t = `${pad(now.getHours())}:${pad(now.getMinutes())}`, d = new Date(now);
  if (from > to && t < to) d.setDate(d.getDate() - 1);
  return ymdOf(d);
}
/** 근무 시작부터 종료까지의 시각 목록 */
export function slotsOf(from, to, step) {
  const a = mins(from); let z = mins(to); if (z <= a) z += 1440;
  const out = []; for (let m = a; m < z && out.length < 96; m += step) out.push(toTime(m));
  return out;
}
/** 자정을 넘기는 근무에서도 시각이 근무 순서대로 놓이게 한다. */
export const orderOf = (t, from) => (mins(t) - mins(from) + 1440) % 1440;
/** 그 시각의 칸이 이미 끝났는지 */
export function isPast(day, t, from, to, step, now = new Date()) {
  const d = parseDay(day); d.setHours(0, mins(t) + step, 0, 0);
  if (from > to && t < from) d.setDate(d.getDate() + 1);
  return d <= now;
}
export function isNow(day, t, from, to, step, now = new Date()) {
  const d = parseDay(day); d.setHours(0, mins(t), 0, 0);
  if (from > to && t < from) d.setDate(d.getDate() + 1);
  return d <= now && now - d < step * 60000;
}

/** 체크리스트 반복(한 번·매일·평일·주말)이 그날 해당하는지 */
export const dueOn = (rep, d) => rep === 'day' || rep === 'once' || (rep === 'end') === (d.getDay() % 6 === 0);
/** 다음에 알릴 시각. 업무 10분 전이고, 이미 끝냈거나 알린 날은 건너뛴다. */
export const EARLY = 10;
export function nextAlarm(r, told, now = new Date()) {
  if (!r.at) return null;
  for (let i = 0; i < 9; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i), day = ymdOf(d);
    if (!dueOn(r.rep, d) || r.done.includes(day) || told === `${day} ${r.at}` || (r.rep === 'once' && r.done.length)) continue;
    const start = new Date(d); start.setHours(0, mins(r.at), 0, 0);
    if (start <= now) continue;
    return { day, start: start.getTime(), when: Math.max(start.getTime() - EARLY * 60000, now.getTime() + 500) };
  }
  return null;
}

/* 반복 업무 */
export const RECUR = { week: '매주', month: '매월', year: '매년' };
const last = (y, m) => new Date(y, m + 1, 0).getDate();
/** r의 n번째 날짜: base가 속한 주·월·해에서 k만큼 옮긴 날 */
function occ(r, base, k) {
  const y = base.getFullYear(), m = base.getMonth();
  if (r.kind === 'week') return new Date(y, m, base.getDate() - base.getDay() + r.day + 7 * k);
  if (r.kind === 'month') { const a = new Date(y, m + k, 1); return new Date(a.getFullYear(), a.getMonth(), Math.min(r.day, last(a.getFullYear(), a.getMonth()))); }
  return new Date(y + k, r.month - 1, Math.min(r.day, last(y + k, r.month - 1)));
}
/** 아직 끝내지 않은 가장 가까운 날짜. 지난 회차를 놓쳤으면 그 날짜를 돌려준다. */
export function nextDue(r, today) {
  const base = parseDay(today), list = [-1, 0, 1, 2].map((k) => ymdOf(occ(r, base, k)));
  const missed = list.filter((d) => d <= today && d >= r.from && d > r.done).at(-1);
  return missed || list.find((d) => d > today && d > r.done);
}
export const gap = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 864e5);
export const recurNow = (list, today) => list.map((r) => ({ r, due: nextDue(r, today) })).filter((x) => x.due && gap(today, x.due) <= x.r.lead).sort((a, b) => a.due.localeCompare(b.due));
export const recurText = (r) => (r.kind === 'week' ? `매주 ${'일월화수목금토'[r.day]}요일` : r.kind === 'month' ? `매월 ${r.day}일` : `매년 ${r.month}월 ${r.day}일`);

/* 건수 집계 */
export function rangeOf(kind, day) {
  if (kind === 'day') return [day, day];
  const d = parseDay(day);
  if (kind === 'week') { const a = addDays(day, -((d.getDay() + 6) % 7)); return [a, addDays(a, 6)]; }
  return [`${day.slice(0, 8)}01`, `${day.slice(0, 8)}${pad(last(d.getFullYear(), d.getMonth()))}`];
}
export function tally(days, a, b) {
  const by = new Map(), rows = [];
  for (const day of [...days.keys()].filter((d) => d >= a && d <= b).sort()) {
    const one = new Map();
    for (const e of days.get(day)) for (const map of [by, one]) {
      const x = map.get(e.type) || { done: 0, cancel: 0, norec: 0 };
      if (e.st === 'done') { x.done++; if (!e.rec) x.norec++; } else if (e.st === 'cancel') x.cancel++;
      map.set(e.type, x);
    }
    for (const [type, x] of one) if (x.done || x.cancel) rows.push({ day, type, ...x });
  }
  return { by: [...by].filter(([, x]) => x.done || x.cancel).sort((p, q) => q[1].done - p[1].done), rows };
}
// 엑셀에서 수식으로 실행되지 않게 막는다
const cell = (v) => { let s = String(v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCsv = (rows) => `\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

/* 개인정보로 보이는 내용 찾기 */
const PII = [
  ['주민등록번호', /(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\s?[-–]?\s?[1-8]\d{6}(?!\d)/],
  ['휴대전화 번호', /(?<!\d)01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/],
  ['환자 등록번호', /(?:등록|환자|차트|병록)\s?번호\s?[:：=]?\s?[A-Za-z]?\d{5,}/],
  ['환자 이름', /(?:환자\s?(?:이름|성명|명)|성명)\s?[:：=]\s?[가-힣]{2,4}/]
];
export const findPii = (text) => PII.filter(([, re]) => re.test(String(text || ''))).map(([n]) => n);

/* 계산기 */
export function ageOn(birth, on) {
  const [y, m, d] = birth.split('-').map(Number), [Y, M, D] = on.split('-').map(Number);
  return Y - y - (M < m || (M === m && D < d) ? 1 : 0);
}
export const BBS = ['앉은 자세에서 일어서기', '잡지 않고 서 있기', '등을 기대지 않고 앉아 있기', '선 자세에서 앉기', '의자에서 의자로 이동하기', '두 눈을 감고 서 있기', '두 발을 붙이고 서 있기', '선 자세에서 팔 뻗어 내밀기', '바닥의 물건 집어 올리기', '양쪽 어깨 너머로 뒤돌아보기', '제자리에서 360도 돌기', '발판 위에 발 번갈아 올리기', '한 발 앞에 다른 발 놓고 서 있기', '한 다리로 서 있기'];

/** r이 a~b 사이에 돌아오는 날짜들 */
export function occursIn(r, a, b) {
  const out = [], base = parseDay(a);
  for (let k = -1; k < 8; k++) { const d = ymdOf(occ(r, base, k)); if (d >= a && d <= b && d >= r.from) out.push(d); }
  return out;
}
