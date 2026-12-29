// 업무 기록에 하는 일: 상태 바꾸기, 업무 추가, 삭제와 되돌리기, 태그 모으기
import { db, today, putRec, removeRec, recs, newRec, set } from './store.js';
import { nextCheck, cleanRec } from './recs.js';

let C;
export const initOps = (ctx) => { C = ctx; };
export const works = (fn) => recs((r) => r.type === 'work' && (!fn || fn(r)));
export const openWorks = () => works((r) => r.st !== 'done');
export async function addWork(o) { const r = newRec({ type: 'work', ...o }); if (r) await putRec(r); return r; }
/** 상태를 바꾼다. 반복하는 정기 점검을 끝내면 다음 점검을 만든다. */
export async function setSt(id, st) {
  const old = db.recs.get(id); if (!old || old.st === st) return;
  const r = { ...old, st, doneOn: st === 'done' ? today() : undefined, updated: Date.now() }; let made = null;
  if (st === 'done' && r.type === 'equip' && r.sub === 'check' && r.every && r.date && !r.next) {
    made = newRec({ type: 'equip', sub: 'check', title: r.title, who: r.who, body: '', every: r.every, date: nextCheck(r.date, r.every, today()), level: r.level, tags: r.tags }); r.next = true;
    await putRec(made);
  }
  await putRec(cleanRec(r)); C.render();
  const back = C.guard('되돌리지 못했습니다.', async () => { if (made) await removeRec(made.id); await putRec(old); C.render(); });
  if (st === 'done') C.toast(made ? `점검을 끝냈습니다. 다음 점검은 ${C.dateText(made.date)}입니다.` : old.type === 'hand' ? '확인했습니다.' : '완료했습니다.', '되돌리기', back);
}
export const check = (r) => C.guard('저장하지 못했습니다.', () => setSt(r.id, r.st === 'done' ? 'plan' : 'done'));
export async function drop(id) {
  const r = db.recs.get(id); if (!r) return;
  await removeRec(id); C.render(); C.toast('기록을 삭제했습니다.', '되돌리기', C.guard('되돌리지 못했습니다.', async () => { await putRec(r); C.render(); }));
}
/** 많이 쓴 순서의 태그 */
export function allTags() {
  const n = new Map();
  for (const x of [...db.notes.values(), ...recs()]) for (const t of x.tags) n.set(t, (n.get(t) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}
/** 다른 PC에서 받은 인계 파일을 넣는다. 이미 있는 것은 건너뛴다. */
export async function takeHand(d) {
  if (d?.app !== 'pt-work-notepad' || d.kind !== 'hand' || !Array.isArray(d.items)) return -1;
  const put = {}; let n = 0;
  for (const x of d.items.slice(0, 500)) { const r = cleanRec({ ...x, type: 'hand', st: 'plan', files: [], star: false }); if (!r || db.recs.has(r.id)) continue; db.recs.set(r.id, r); put[`rec:${r.id}`] = r; n++; }
  if (n) await set(put); return n;
}
export async function patch(id, o) { const r = db.recs.get(id); if (!r) return; const v = cleanRec({ ...r, ...o, updated: Date.now() }); if (v) { const p = putRec(v); C.render(); await p; } }
