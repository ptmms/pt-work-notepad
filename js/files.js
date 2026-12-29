// 첨부 파일: 내용은 IndexedDB에 따로 두고 기록에는 이름·크기만 적는다. 목록을 읽을 때 큰 파일이 메모리에 올라오지 않는다.
import { uid, db } from './store.js';
const MAX = 25 * 1024 * 1024, NAME = 'pt-files';
let C, opening = null;
export const initFiles = (ctx) => { C = ctx; };
const open = () => (opening ||= new Promise((ok, no) => {
  const q = indexedDB.open(NAME, 1);
  q.onupgradeneeded = () => q.result.createObjectStore('files');
  q.onsuccess = () => { q.result.onversionchange = () => { q.result.close(); opening = null; }; ok(q.result); };
  q.onerror = () => { opening = null; no(q.error); };
}));
async function run(mode, fn) {
  const d = await open();
  return new Promise((ok, no) => { const t = d.transaction('files', mode), q = fn(t.objectStore('files')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error || new Error('파일 저장소 오류')); });
}
export const putFile = (id, blob) => run('readwrite', (s) => s.put({ blob, at: Date.now() }, id));
export const getFile = async (id) => (await run('readonly', (s) => s.get(id)))?.blob || null;
export async function wipeFiles() { if (opening) (await opening).close(); opening = null; await new Promise((ok) => { const q = indexedDB.deleteDatabase(NAME); q.onsuccess = q.onerror = q.onblocked = ok; }); }
const inUse = () => new Set([...db.notes.values(), ...db.recs.values()].flatMap((x) => x.files.map((f) => f.id)));
/** 어느 기록에도 없는 하루 지난 첨부를 정리한다. */
export async function sweep() {
  const live = inUse(), d = await open(), old = Date.now() - 864e5;
  await new Promise((ok, no) => { const t = d.transaction('files', 'readwrite'), q = t.objectStore('files').openCursor(); q.onsuccess = () => { const c = q.result; if (!c) return; if (!live.has(c.key) && c.value.at < old) c.delete(); c.continue(); }; t.oncomplete = ok; t.onerror = () => no(t.error); });
}
const toData = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
/** 백업에 넣을 첨부. 합쳐서 200MB까지만 담는다. */
export async function exportFiles() {
  const out = {}; let sum = 0, skip = 0;
  for (const id of inUse()) { const b = await getFile(id); if (!b) continue; if (sum + b.size > 200 * 1024 * 1024) { skip++; continue; } sum += b.size; out[id] = await toData(b); }
  return { out, skip };
}
export async function importFiles(map) {
  for (const [id, v] of Object.entries(map && typeof map === 'object' ? map : {})) {
    if (!/^[\w-]{1,64}$/.test(id) || typeof v !== 'string' || !/^data:[\w.+-]+\/[\w.+-]+(;[\w=.+-]+)*;base64,/.test(v)) continue;
    if (!(await getFile(id))) await putFile(id, await (await fetch(v)).blob());
  }
}

const size = (n) => (n < 1024 ? `${n}B` : n < 1048576 ? `${Math.round(n / 1024)}KB` : `${(n / 1048576).toFixed(1)}MB`);
export async function addFiles(files) {
  const out = [];
  for (const f of files) {
    if (f.size > MAX) { C.toast(`${f.name}은(는) 너무 큽니다. 한 파일은 25MB까지 넣을 수 있습니다.`); continue; }
    if (!f.size) { C.toast(`${f.name}은(는) 빈 파일입니다.`); continue; }
    const id = uid(); await putFile(id, f); out.push({ id, name: f.name.slice(0, 200), type: f.type.split(';')[0] || 'application/octet-stream', size: f.size });
  }
  return out;
}
let shown = '';
export async function openFile(f) {
  const blob = await getFile(f.id); if (!blob) { C.toast('첨부 파일을 찾을 수 없습니다. 다른 컴퓨터에서 넣은 파일일 수 있습니다.'); return; }
  const { h, $ } = C, dlg = $('fileDlg'), pic = /^image\/(png|jpeg|webp|gif|bmp|avif)$/.test(f.type), snd = /^(audio|video)\//.test(f.type);
  if (!pic && !snd) { C.download(f.name, blob, f.type); return; }
  if (shown) URL.revokeObjectURL(shown);
  shown = URL.createObjectURL(new Blob([blob], { type: f.type }));
  $('fileTitle').textContent = f.name;
  $('fileView').replaceChildren(pic ? h('img', { src: shown, alt: f.name }) : h('audio', { src: shown, controls: true }));
  $('fileSave').onclick = () => C.download(f.name, blob, f.type);
  dlg.onclose = () => { $('fileView').replaceChildren(); if (shown) URL.revokeObjectURL(shown); shown = ''; };
  dlg.showModal();
}

/* 녹음 */
let rec = null;
export const stopAll = () => { try { rec?.stop(); } catch { /* 이미 멈춤 */ } try { heard?.stop(); } catch { /* 이미 멈춤 */ } };
function micFail(err) {
  if (err?.name === 'NotAllowedError') C.toast('마이크 사용을 허용해야 합니다. 옆 화면에서는 허용 창이 뜨지 않을 수 있습니다.', '전체 화면에서 허용하기', () => chrome.tabs.create({ url: chrome.runtime.getURL('app.html?tab=1&mic=1') }));
  else C.toast(err?.name === 'NotFoundError' ? '연결된 마이크가 없습니다.' : '마이크를 켜지 못했습니다.');
}
export async function askMic() { try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach((t) => t.stop()); C.toast('마이크를 허용했습니다. 이제 옆 화면에서도 쓸 수 있습니다.'); } catch (err) { console.warn('[업무 메모장] 마이크 허용 실패', err); C.toast('마이크가 허용되지 않았습니다.'); } }
async function record(btn, done) {
  if (rec) { rec.stop(); return; }
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (err) { console.warn('[업무 메모장] 녹음 실패', err); micFail(err); return; }
  const parts = [], t0 = Date.now(), old = btn.textContent, r = new MediaRecorder(stream); rec = r;
  const tick = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); btn.textContent = `녹음 끝내기 ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if (s >= 1200) r.stop(); }, 500); // 20분까지만
  btn.classList.add('live'); btn.textContent = '녹음 끝내기 0:00';
  r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  r.onstop = C.guard('녹음을 저장하지 못했습니다.', async () => {
    clearInterval(tick); stream.getTracks().forEach((t) => t.stop()); rec = null; btn.classList.remove('live'); btn.textContent = old;
    if (!parts.length) return;
    const d = new Date(t0), type = (r.mimeType || 'audio/webm').split(';')[0], p = (n) => String(n).padStart(2, '0');
    done(await addFiles([new File(parts, `음성 메모 ${p(d.getHours())}시 ${p(d.getMinutes())}분.${type.includes('mp4') ? 'm4a' : 'webm'}`, { type })]));
  });
  r.start(1000);
}

/* 받아쓰기: 이 컴퓨터 안에서 처리할 수 있을 때만 켠다. 음성을 외부로 보내는 방식은 쓰지 않는다. */
let heard = null;
const SR = () => { const X = self.SpeechRecognition || self.webkitSpeechRecognition; return X && typeof X.available === 'function' && 'processLocally' in X.prototype ? X : null; };
export const canDictate = () => !!SR();
async function dictate(btn, put) {
  if (heard) { heard.stop(); return; }
  const X = SR(), opt = { langs: ['ko-KR'], processLocally: true };
  let st = 'unavailable'; try { st = await X.available({ ...opt, quality: 'dictation' }); if (st !== 'unavailable') opt.quality = 'dictation'; else st = await X.available(opt); } catch (err) { console.warn('[업무 메모장] 받아쓰기 확인 실패', err); }
  if (st === 'unavailable') { C.toast('이 컴퓨터의 크롬에서는 한국어 받아쓰기를 쓸 수 없습니다. 음성 녹음을 이용해 주세요.'); return; }
  if (st !== 'available') {
    C.toast('한국어 받아쓰기 파일을 내려받습니다. 끝나면 알려 드립니다.');
    const got = await X.install(opt).catch((err) => { console.warn('[업무 메모장] 받아쓰기 설치 실패', err); return false; });
    C.toast(got ? '받아쓰기 준비가 끝났습니다. 받아쓰기를 다시 눌러 주세요.' : '받아쓰기 파일을 내려받지 못했습니다.'); return;
  }
  const r = new X(); r.lang = 'ko-KR'; r.processLocally = true; r.continuous = true; r.interimResults = false;
  if (r.processLocally !== true) return; // 기기 안 처리가 아니면 시작하지 않는다
  const old = btn.textContent; heard = r; btn.classList.add('live'); btn.textContent = '받아쓰기 끝내기';
  r.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) { const t = e.results[i][0].transcript.trim(); if (t) put(t); } };
  r.onerror = (e) => { if (e.error === 'not-allowed') micFail({ name: 'NotAllowedError' }); else if (e.error !== 'no-speech' && e.error !== 'aborted') C.toast('받아쓰기를 이어 가지 못했습니다.'); };
  r.onend = () => { heard = null; btn.classList.remove('live'); btn.textContent = old; };
  try { r.start(); } catch (err) { r.onend(); throw err; }
}

/** 첨부 버튼 줄과 목록. get/set으로 기록의 files를 읽고 바꾼다. */
export function filesBox({ get, set, text }) {
  const { h, icon } = C, list = h('div', { class: 'files' });
  const draw = () => list.replaceChildren(...get().map((f) => h('span', { class: 'file' }, h('button', { type: 'button', title: f.name, onclick: C.guard('파일을 열지 못했습니다.', () => openFile(f)) }, h('b', {}, f.name), h('small', {}, size(f.size))),
    h('button', { type: 'button', class: 'icon', 'aria-label': `${f.name} 빼기`, title: '빼기', onclick: () => { const old = get(); set(old.filter((x) => x.id !== f.id)); draw(); C.toast('첨부를 뺐습니다.', '되돌리기', () => { set(old); draw(); }); } }, icon('x')))));
  const add = (l) => { if (l.length) { set([...get(), ...l].slice(0, 30)); draw(); } };
  const pick = (accept) => h('input', { type: 'file', multiple: true, accept, hidden: true, onchange: C.guard('첨부하지 못했습니다.', async (e) => { const l = await addFiles([...e.target.files]); e.target.value = ''; add(l); }) });
  const pic = pick('image/*'), any = pick(''), b = (n, f) => h('button', { type: 'button', class: 'ghost', onclick: f }, n);
  const voice = b('음성', C.guard('녹음하지 못했습니다.', (e) => record(e.currentTarget, add)));
  const box = h('div', { class: 'attach' }, h('div', { class: 'two' }, b('사진', () => pic.click()), b('파일', () => any.click()), voice, text && canDictate() ? b('받아쓰기', C.guard('받아쓰지 못했습니다.', (e) => dictate(e.currentTarget, text))) : null, pic, any), list);
  draw(); box.redraw = draw; return box;
}
