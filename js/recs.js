// 업무 기록의 유형·입력 칸·형식 검사 (DOM을 쓰지 않아 어디서나 불러 쓸 수 있다)
import { okDate, okTime } from './clean.js';
import { addDays, parseDay, ymdOf } from './work.js';

export const LEVELS = { top: '긴급', mid: '중요', norm: '일반' };
export const STEPS = { plan: '예정', run: '진행', done: '완료', hold: '보류' };
export const EVERY = { '': '반복 없음', m1: '매월', m3: '분기마다', m6: '반년마다', y1: '매년' };
export const INOUT = { in: '입고', out: '폐기', move: '이전·대여' };
const GOTO = { text: 200, area: 5000 };
const DATE = ['date', '날짜', 'date'], BODY = (label, hint = '') => ['body', label, 'area', hint];

/** 유형: 이름, 메뉴, 갈래(하위 구분), 입력 칸. 칸은 [키, 이름, 종류, 안내글] */
export const TYPES = {
  work: { name: '업무', menu: 'plan', title: ['업무명', '예: 주간 보고 정리'], st: true, fields: [['who', '담당자', 'text', '이름 또는 역할'], ['due', '기한', 'date'], BODY('내용')] },
  meet: { name: '회의', menu: 'meet', title: ['회의명', '예: 주간 팀 회의'], st: true, subs: { team: '팀 회의', head: '부서장 회의', qi: 'QI 활동', ext: '외부 교육·학회' }, fields: [],
    by: {
      team: [['date', '일시', 'when'], ['who', '참석자', 'text', '쉼표로 구분'], ['agenda', '안건', 'area', '한 줄에 하나씩'], ['decide', '결정사항', 'decide', '한 줄에 하나씩']],
      qi: [['date', '시작일', 'date'], ['who', '담당자', 'text', '이름 또는 역할'], ['goal', '1. 목표', 'area', '예: 치료실 낙상 0건'], ['doing', '2. 실행', 'area', '무엇을 언제 했는지'], ['check', '3. 평가', 'area', '자료와 비교'], ['result', '4. 결과', 'area', '얻은 결과와 유지 방법'], ['decide', '결정사항', 'decide', '한 줄에 하나씩']],
      ext: [['date', '시작', 'when'], ['end', '끝나는 날', 'date'], ['place', '장소', 'text', '예: 온라인, 서울'], ['who', '참석자', 'text', '쉼표로 구분'], BODY('내용과 적용할 점'), ['decide', '후속 조치로 정한 것', 'decide', '한 줄에 하나씩']]
    } },
  hand: { name: '인수인계', menu: 'hand', title: ['전달 내용', '다음 근무자에게 전할 내용'], long: true, ok: ['받은 사람이 확인함', '확인됨'], fields: [['who', '전달자', 'text', '예: 오전 근무자'], ['to', '수신자', 'text', '예: 오후 근무자'], DATE] },
  equip: { name: '장비', menu: 'equip', title: ['장비명', '예: 3번 온열치료기'], subs: { check: '정기 점검', fix: '고장·수리', inout: '입고·폐기', supply: '소모품' }, fields: [],
    by: {
      check: [['date', '점검할 날', 'date'], ['every', '반복', 'pick', EVERY], ['who', '담당자', 'text', '이름 또는 역할'], BODY('점검 내용', '외관, 작동, 소독, 이상 여부')],
      fix: [['date', '발생한 날', 'when'], BODY('고장 내용', '증상과 발생 시각'), ['result', '조치 결과', 'area', '사용 중지, 수리 요청 등'], ['who', '담당자', 'text', '이름 또는 역할']],
      inout: [['kind', '구분', 'pick', INOUT], ['date', '날짜', 'date'], BODY('내용', '관리번호, 수량, 사유')],
      supply: [['qty', '남은 수량', 'num'], ['min', '최소 수량', 'num'], BODY('규격·보관 위치')]
    }, stOf: (s) => s === 'check' || s === 'fix', titles: { supply: ['품목', '예: 전극 패드'] } },
  voice: { name: '민원', menu: 'voice', secret: true, title: ['발생 내용', '환자 이름과 등록번호는 적지 마세요'], long: true, st: true, subs: { pat: '환자·보호자 의견', issue: '업무 문제', idea: '개선 제안' },
    fields: [DATE, ['act', '조치 사항', 'area', '무엇을 했는지'], ['result', '결과', 'text', '예: 안내 후 종결'], ['prevent', '재발 방지 대책', 'area', '예: 안내문 교체']] },
  edu: { name: '교육', menu: 'edu', title: ['교육명', '예: 감염관리 교육'], st: true, subs: { new: '신규 직원', stu: '실습생', duty: '직무교육', comp: '역량 평가' }, fields: [], titles: { new: ['대상자', '이름 대신 신규 직원 A처럼'], stu: ['대상자', '이름 대신 실습생 A처럼'], comp: ['평가 이름', '예: 상반기 역량 평가'] },
    by: {
      new: [['date', '시작일', 'date'], ['who', '지도 담당', 'text', '이름 또는 역할'], ['items', '교육 항목', 'items', '항목 추가'], BODY('메모')],
      stu: [['date', '시작일', 'date'], ['end', '끝나는 날', 'date'], ['who', '지도 담당', 'text', '이름 또는 역할'], BODY('지도 내용'), ['result', '피드백과 결과', 'area', '잘한 점, 보완할 점']],
      duty: [['date', '일정', 'when'], ['items', '대상자와 이수', 'items', '대상자 추가'], ['result', '결과', 'area', '이수 여부와 평가']],
      comp: [['date', '평가일', 'date'], ['who', '대상자', 'text', '예: 신규 직원 A'], ['items', '평가 항목 (1~5점)', 'scores', '평가 항목 추가'], ['result', '의견', 'area', '잘하는 점, 도울 점']]
    } },
  notice: { name: '공지', menu: 'home', title: ['공지 내용', '팀에 알릴 내용'], long: true, fields: [['who', '대상', 'text', '예: 전체, 오후 근무자'], ['date', '게시 시작', 'date'], ['end', '게시 끝', 'date']] }
};
export const NEW_STAFF = ['병원·부서 안내', '근무표와 휴가 신청 방법', '전산 사용 방법', '예약·접수 확인 방법', '치료 기록 입력 방법', '환자 확인 절차', '감염관리와 손 위생', '낙상 예방', '응급상황 대처와 연락 절차', '장비 사용법과 안전 점검', '개인정보 보호', '인수인계 방법'];
export const COMP_ITEMS = ['환자 확인과 안전', '평가 능력', '치료 수행', '기록 작성', '의사소통', '장비 관리', '감염관리'];

export const fieldsOf = (t, s) => TYPES[t].by?.[s] || TYPES[t].fields;
export const hasSt = (t, s) => (TYPES[t].stOf ? TYPES[t].stOf(s) : TYPES[t].st === true);
export const titleOf = (t, s) => TYPES[t].titles?.[s] || TYPES[t].title;
export const isSecret = (r) => TYPES[r.type]?.secret === true || (r.type === 'edu' && r.sub === 'comp');

const ID = (v) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v), str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : ''), arr = (a) => (Array.isArray(a) ? a : []);
const own = (o, k, d) => (typeof k === 'string' && Object.hasOwn(o, k) ? k : d), num = (v) => (Number.isFinite(v) ? v : Date.now());
/** '#패드, 수리' → ['패드', '수리'] */
export const parseTags = (s) => [...new Set(String(s || '').split(/[\s,#]+/).map((x) => x.replace(/[^\p{L}\p{N}_·-]/gu, '').slice(0, 20)).filter(Boolean))].slice(0, 12);
export const cleanTags = (a) => parseTags(arr(a).filter((x) => typeof x === 'string').join(' '));
export const cleanFiles = (a) => arr(a).filter((f) => f && ID(f.id) && str(f.name, 200)).slice(0, 30).map((f) => ({ id: f.id, name: str(f.name, 200), type: /^[\w.+-]{1,60}\/[\w.+-]{1,100}$/.test(f.type || '') ? f.type : 'application/octet-stream', size: Number.isFinite(f.size) ? f.size : 0 }));
const TEXTS = { who: 200, to: 200, place: 200, body: 5000, agenda: 5000, decide: 5000, goal: 5000, doing: 5000, check: 5000, result: 5000, act: 5000, prevent: 5000 };
export function cleanRec(r) {
  if (!r || !ID(r.id) || !own(TYPES, r.type, '')) return null;
  const T = TYPES[r.type], out = { id: r.id, type: r.type, sub: T.subs ? own(T.subs, r.sub, Object.keys(T.subs)[0]) : '', title: str(r.title, 2000).trim(), level: own(LEVELS, r.level, 'norm'), st: own(STEPS, r.st, 'plan'),
    tags: cleanTags(r.tags), star: r.star === true, files: cleanFiles(r.files), created: num(r.created), updated: num(r.updated) };
  if (!out.title) return null;
  for (const k in TEXTS) { const v = str(r[k], TEXTS[k]); if (v) out[k] = v; }
  for (const k of ['date', 'end', 'due', 'doneOn']) if (okDate(r[k])) out[k] = r[k];
  if (okTime(r.at)) out.at = r.at;
  if (r.every && Object.hasOwn(EVERY, r.every)) out.every = r.every;
  if (out.type === 'equip' && out.sub === 'inout') out.kind = own(INOUT, r.kind, 'in');
  if (out.type === 'equip' && out.sub === 'supply') for (const k of ['qty', 'min']) out[k] = Math.max(0, Math.min(99999, Math.round(Number(r[k]) || 0)));
  if (ID(r.ref)) out.ref = r.ref;
  if (r.next === true) out.next = true;
  const items = arr(r.items).filter((x) => x && ID(x.id) && str(x.t, 200).trim()).slice(0, 100).map((x) => ({ id: x.id, t: str(x.t, 200).trim(), on: x.on === true, n: Number.isInteger(x.n) && x.n >= 0 && x.n <= 5 ? x.n : 0 }));
  if (items.length) out.items = items;
  return out;
}
export const isDone = (r) => r.st === 'done';
/** 끝냄·확인처럼 체크할 수 있는 기록인지 */
export const canCheck = (r) => r.type === 'hand' || hasSt(r.type, r.sub);
/** 달력과 목록에서 쓰는 대표 날짜 */
export const dayOf = (r) => (r.type === 'work' ? r.due : r.date) || '';
export const qiStage = (r) => ['goal', 'doing', 'check', 'result'].filter((k) => (r[k] || '').trim()).length;
export function progress(r) {
  if (r.type === 'meet' && r.sub === 'qi') return qiStage(r) * 25;
  if (!r.items?.length || r.sub === 'comp') return null;
  return Math.round((r.items.filter((x) => x.on).length / r.items.length) * 100);
}
export const textOf = (r) => [r.title, ...Object.keys(TEXTS).map((k) => r[k]), ...(r.items || []).map((x) => x.t), ...r.tags.map((t) => `#${t}`), ...r.files.map((f) => f.name)].filter(Boolean).join('\n');
/** 다음 점검일. 이미 지난 날이면 오늘 뒤가 될 때까지 넘긴다. 31일은 짧은 달에서 말일로 맞춘다. */
export function nextCheck(date, every, today) {
  const n = { m1: 1, m3: 3, m6: 6, y1: 12 }[every]; if (!n) return '';
  const b = parseDay(date); let out = date;
  for (let i = 1; out <= today || i === 1; i++) { const a = new Date(b.getFullYear(), b.getMonth() + n * i, 1); out = ymdOf(new Date(a.getFullYear(), a.getMonth(), Math.min(b.getDate(), new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate()))); }
  return out;
}
/** 여러 날 이어지는 기록이면 그 사이 날짜에도 보이게 한다. */
export const onDay = (r, d) => { const a = dayOf(r); return a === d || (!!a && !!r.end && r.end > a && d >= a && d <= r.end); };
/** 전달 파일: 인계만 골라 담는다. 첨부는 담지 않는다. */
export const packHand = (list) => ({ app: 'pt-work-notepad', kind: 'hand', version: 2, items: list.map((r) => ({ id: r.id, type: 'hand', title: r.title, who: r.who, to: r.to, date: r.date, level: r.level, tags: r.tags, created: r.created, updated: r.updated })) });
export { GOTO as LIMIT, addDays };
