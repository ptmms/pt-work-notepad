// 글을 보고 돕는 기능: 태그·유형 추천, 회의 메모 나누기, 휴일 계산. 모두 이 컴퓨터 안에서 규칙으로 처리한다.
import { ymdOf, parseDay, addDays } from './work.js';

const WORDS = [
  [/고장|수리|작동\s?안|이상\s?소음|전원/, '수리', 'equip'], [/점검/, '점검', 'equip'], [/패드|젤|소독\s?티슈|소모품|재고|주문/, '소모품', 'equip'], [/온열|전기치료|초음파|저주파|견인|경사\s?침대/, '장비', 'equip'],
  [/회의|안건|결정/, '회의', 'meet'], [/QI|질\s?향상/i, 'QI', 'meet'], [/학회|학술대회|세미나/, '학회', 'meet'], [/인계|전달|다음\s?근무/, '인계', 'hand'],
  [/실습생/, '실습생', 'edu'], [/신규\s?직원|신입/, '신규직원', 'edu'], [/교육|이수/, '교육', 'edu'], [/불만|민원|항의|대기\s?시간/, '민원', 'voice'], [/감염|소독|손\s?위생/, '감염관리', ''], [/낙상/, '낙상', ''],
  [/예약/, '예약', ''], [/근무표|휴가|당직/, '근무', ''], [/공지|안내드립니다/, '공지', 'notice'], [/보고서|보고\s|제출/, '보고', 'work']
];
/** 적은 글에서 태그와 유형을 추천한다. 이미 쓰던 태그가 글에 나오면 먼저 권한다. */
export function suggest(text, used = [], have = []) {
  const t = String(text || ''), hit = WORDS.filter(([re]) => re.test(t)), n = {};
  hit.forEach(([, , k]) => { if (k) n[k] = (n[k] || 0) + 1; });
  const tags = [...new Set([...used.filter((x) => x.length > 1 && t.includes(x)), ...hit.map(([, x]) => x)])].filter((x) => !have.includes(x)).slice(0, 5);
  return { tags, type: Object.keys(n).sort((a, b) => n[b] - n[a])[0] || '' };
}
/** 회의 메모를 안건·결정·할 일·그 밖으로 나눈다. */
export function splitMeeting(text) {
  const out = { agenda: [], decide: [], todo: [], etc: [] }; let head = '';
  for (const raw of String(text || '').split(/\r?\n/)) {
    const s = raw.replace(/^\s*(?:[-*•·▪]|\d+[.)]|\[\s?\]|☐)\s*/, '').trim(); if (!s) continue;
    const h = /^(안건|주제|논의(?:\s?내용)?|결정(?:\s?사항|한 것)?|할\s?일|후속\s?조치|기타)\s*[:：]?\s*(.*)$/.exec(s);
    if (h && (!h[2] || /[:：]/.test(s.slice(0, h[1].length + 2)))) { const k = /^(안건|주제|논의)/.test(h[1]) ? 'agenda' : /^결정/.test(h[1]) ? 'decide' : /^기타/.test(h[1]) ? 'etc' : 'todo'; head = h[2] ? '' : k; if (h[2]) out[k].push(h[2]); continue; }
    if (head) { out[head].push(s); continue; }
    out[/하기로|결정|확정|승인|합의|변경함/.test(s) ? 'decide' : /까지|담당|제출|준비|요청|예정|할\s?것|해야/.test(s) ? 'todo' : /안건|논의|검토|의견|\?$/.test(s) ? 'agenda' : 'etc'].push(s);
  }
  return out;
}

/* 우리나라 공휴일: 음력은 브라우저의 단기력(dangi)으로 계산하고, 대체공휴일 규칙을 적용한다. 임시공휴일과 선거일은 사용자가 직접 표시한다. */
const cache = new Map();
export function holidays(year) {
  if (cache.has(year)) return cache.get(year);
  const map = new Map(), at = (m, d) => ymdOf(new Date(year, m - 1, d)), lunar = {};
  try {
    const f = new Intl.DateTimeFormat('en-u-ca-dangi', { month: 'numeric', day: 'numeric' });
    for (let d = new Date(year, 0, 1); d.getFullYear() === year; d.setDate(d.getDate() + 1)) { const s = f.format(d); if (s === '1/1' || s === '4/8' || s === '8/15') lunar[s] ||= ymdOf(d); }
  } catch (err) { console.warn('[업무 메모장] 음력 계산 실패', err); }
  // 이름, 날짜들, 대체 규칙(0 없음, 1 일요일·겹침, 2 토·일요일·겹침)
  const list = [['신정', [at(1, 1)], 0], ['삼일절', [at(3, 1)], 2], ...(year >= 2026 ? [['노동절', [at(5, 1)], 2]] : []), ['어린이날', [at(5, 5)], 2], ['현충일', [at(6, 6)], 0], ...(year >= 2026 ? [['제헌절', [at(7, 17)], 2]] : []), ['광복절', [at(8, 15)], 2], ['개천절', [at(10, 3)], 2], ['한글날', [at(10, 9)], 2], ['성탄절', [at(12, 25)], 2]];
  const three = (n, d) => d && list.push([n, [addDays(d, -1), d, addDays(d, 1)], 1]);
  three('설날', lunar['1/1']); three('추석', lunar['8/15']); if (lunar['4/8']) list.push(['부처님오신날', [lunar['4/8']], 2]);
  const add = [];
  for (const [n, days, k] of list) for (const d of days) {
    const w = parseDay(d).getDay(), dup = map.has(d); if (!dup) map.set(d, n);
    if (k && (dup || w === 0 || (k === 2 && w === 6))) add.push([n, days.at(-1)]);
  }
  for (const [n, d] of add.sort((a, b) => a[1].localeCompare(b[1]))) { let x = d; do x = addDays(x, 1); while (map.has(x) || parseDay(x).getDay() % 6 === 0); map.set(x, `${n} 대체`); }
  cache.set(year, map); return map;
}
export const holidayOf = (d) => holidays(Number(d.slice(0, 4))).get(d) || '';
