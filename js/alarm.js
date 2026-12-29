// 화면 가운데에 뜨는 업무 알림 창: 확인, 5분 뒤 다시, 완료로 표시
import { cleanRoutines } from './clean.js';
import { ymdOf } from './work.js';
const box = document.getElementById('box'), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; e.textContent = x; return e; };
const left = (start) => { const m = Math.round((start - Date.now()) / 60000); return m > 0 ? `${m}분 뒤 시작` : m > -2 ? '지금 시작할 시간입니다' : `시작 시간이 ${-m}분 지났습니다`; };
const read = async () => { const { alarmNow } = await chrome.storage.session.get('alarmNow'); return Array.isArray(alarmNow) ? alarmNow.filter((x) => x && typeof x.id === 'string' && typeof x.text === 'string' && Number.isFinite(x.start)) : []; };
const drop = (id) => navigator.locks.request('pt-alarm', async () => { await chrome.storage.session.set({ alarmNow: (await read()).filter((x) => x.id !== id) }); });
const act = (fn) => async (e) => { e.currentTarget.disabled = true; try { await fn(); } catch (err) { console.error('[업무 메모장] 알림 처리 실패', err); box.append(el('p', '', '처리하지 못했습니다. 업무 메모장에서 확인해 주세요.')); } };
async function draw() {
  const list = await read(); if (!list.length) { window.close(); return; }
  box.replaceChildren(...list.map((x) => {
    const s = document.createElement('section'), a = el('div', 'acts', ''), t = new Date(x.start), b = (n, f, c) => { const e = el('button', c, n); e.type = 'button'; e.addEventListener('click', act(f)); return e; };
    a.append(b('확인', () => drop(x.id), 'main'), b('5분 뒤 다시', async () => { await chrome.alarms.create(`snooze:${x.id}`, { when: Date.now() + 300000 }); await drop(x.id); }),
      b('완료로 표시', async () => {
        const { routines } = await chrome.storage.local.get('routines'), l = cleanRoutines(routines), r = l.find((y) => y.id === x.id), d = ymdOf(t);
        if (r && !r.done.includes(d)) { r.done.push(d); await chrome.storage.local.set({ routines: l }); }
        await drop(x.id);
      }));
    s.append(el('div', 'when', left(x.start)), el('h1', '', x.text), el('p', '', `매일 체크리스트, ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`), a); return s;
  }));
  box.querySelector('button').focus();
}
chrome.storage.session.onChanged.addListener((c) => { if (c.alarmNow) draw(); });
setInterval(async () => { const l = await read(); document.querySelectorAll('.when').forEach((e, i) => { if (l[i]) e.textContent = left(l[i].start); }); }, 15000);
addEventListener('keydown', (e) => { if (e.key === 'Escape') window.close(); });
draw().catch((err) => console.error('[업무 메모장] 알림 표시 실패', err));
