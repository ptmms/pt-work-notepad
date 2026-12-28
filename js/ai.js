// 세 줄 요약: ① 크롬 내장 AI(기기 안에서 처리) ② AI 없이 핵심 문장 고르기. 메모를 외부로 보내지 않는다.
const SUM = { type: 'key-points', format: 'plain-text', length: 'short', expectedInputLanguages: ['en'], expectedContextLanguages: ['en'], outputLanguage: 'en' };
const KO = { sourceLanguage: 'ko', targetLanguage: 'en' }, EN = { sourceLanguage: 'en', targetLanguage: 'ko' };
export class AiError extends Error {}
const three = (s) => s.split(/\r?\n/).map((x) => x.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter(Boolean).slice(0, 3);
const isKorean = (s) => (s.match(/[가-힣]/g) || []).length > s.length * 0.1;

/** 'available' | 'downloadable' | 'downloading' | 'unavailable' */
export async function builtinState() {
  if (!('Summarizer' in self) || !('Translator' in self)) return 'unavailable';
  try {
    const all = await Promise.all([Summarizer.availability(SUM), Translator.availability(KO), Translator.availability(EN)]);
    return ['unavailable', 'downloading', 'downloadable'].find((x) => all.includes(x)) || 'available';
  } catch (err) { console.warn('[업무 메모장] 내장 AI 확인 실패', err); return 'unavailable'; }
}
async function open(onProgress) {
  const seen = [0, 0, 0];
  const opt = (o, i) => ({ ...o, monitor(m) { m.addEventListener('downloadprogress', (e) => { seen[i] = e.loaded; onProgress?.(Math.round(Math.max(...seen) * 100)); }); } });
  const made = await Promise.allSettled([Summarizer.create(opt(SUM, 0)), Translator.create(opt(KO, 1)), Translator.create(opt(EN, 2))]);
  const bad = made.find((x) => x.status === 'rejected');
  if (bad) {
    made.forEach((x) => x.value?.destroy?.());
    throw bad.reason?.name === 'NotAllowedError' ? new AiError('준비가 이어지도록 버튼을 한 번 더 눌러 주세요.') : bad.reason;
  }
  return made.map((x) => x.value);
}
export async function prepare(onProgress) { (await open(onProgress)).forEach((x) => x.destroy?.()); }
export async function builtin(text, keys) {
  const [sum, ko, en] = await open();
  try {
    let src = `${keys.length ? `가장 중요한 내용: ${keys.join(' / ').slice(0, 2000)}\n` : ''}${text.slice(0, 12000)}`;
    if (isKorean(src)) src = await ko.translate(src);
    let out = '';
    for (let i = 0; ; i++) {
      try { out = await sum.summarize(src, { context: 'Work notes taken by hospital staff.' }); break; }
      catch (err) { if (err.name !== 'QuotaExceededError' || i > 3) throw err; src = src.slice(0, Math.floor(src.length / 2)); }
    }
    const res = [];
    for (const l of three(out)) res.push((await en.translate(l)).trim());
    if (!res.length) throw new AiError('요약 결과가 비어 있습니다.');
    return res;
  } finally { [sum, ko, en].forEach((x) => x.destroy?.()); }
}
const U1 = '\uE000', U2 = '\uE001';
export const underlined = (lines) => lines.flatMap((l) => [...l.raw.matchAll(/\uE000([^\uE001]+)\uE001/g)].map((m) => m[1].trim())).filter(Boolean);
/** 메모를 문장으로 나누고 밑줄이 있는 문장을 표시한다. */
function sentences(lines) {
  const items = [];
  for (const l of lines) {
    let on = false; // 밑줄이 여러 문장에 걸쳐 있어도 이어서 판단
    for (const part of l.raw.replace(/^\[\d\d:\d\d\]\s*/, '').split(/(?<=[.!?][\uE001]?)\s+/)) {
      const u = on || part.includes(U1), a = part.lastIndexOf(U1), b = part.lastIndexOf(U2);
      if (a > b) on = true; else if (b > a) on = false;
      const s = part.replace(/[\uE000\uE001]/g, '').trim();
      if ((u && s) || (l.t !== 'h' && s.length > 5 && !/^출처:/.test(s))) items.push({ s, u, m: l.m });
    }
  }
  return items;
}
export const countUnderlined = (lines) => sentences(lines).filter((x) => x.u).length;
/** AI 없이 원문 문장을 max개까지 고른다. 밑줄 친 문장이 세 개를 넘으면 밑줄 친 문장만 쓴다(0은 모두). */
export function pick(lines, max = 3) {
  const all = sentences(lines), under = all.filter((x) => x.u), items = under.length > 3 ? under : all;
  const n = max || items.length;
  const words = (s) => s.toLowerCase().match(/[가-힣]{2,}|[a-z]{3,}|\d+/g) || [], freq = new Map();
  const key = (w) => (/[가-힣]/.test(w) ? w.slice(0, 2) : w);
  items.forEach((x) => new Set(words(x.s).map(key)).forEach((w) => freq.set(w, (freq.get(w) || 0) + 1)));
  return items.map((x, i) => { const w = words(x.s); return { ...x, i, v: (x.u ? 1000 : 0) + w.reduce((a, b) => a + freq.get(key(b)), 0) / Math.sqrt(w.length || 1) + ({ imp: 4, hand: 4, ask: 2, todo: -2 }[x.m] || 0) }; })
    .sort((a, b) => b.v - a.v).slice(0, n).sort((a, b) => a.i - b.i).map((x) => x.s);
}
