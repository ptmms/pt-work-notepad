// 백그라운드: 사이드 패널 열기, 우클릭 담기, 타이머·반복 업무 알림, 체크리스트 10분 전 알림 창
import { recurNow, ymdOf, nextAlarm } from './js/work.js';
import { cleanRecurs, cleanTimers, cleanRoutines } from './js/clean.js';
const MAX_CLIP = 20000, TAG = '[업무 메모장]';

async function setup() {
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
    await chrome.contextMenus.removeAll();
    chrome.contextMenus.create({ id: 'clip-text', title: '선택한 내용을 업무 메모장에 담기', contexts: ['selection'] });
    chrome.contextMenus.create({ id: 'clip-page', title: '이 페이지 주소를 업무 메모장에 담기', contexts: ['page'], documentUrlPatterns: ['http://*/*', 'https://*/*'] });
    await wake();
  } catch (err) { console.error(TAG, '초기 설정 실패', err); }
}
/** 브라우저를 다시 켜면 알람이 사라질 수 있어 다시 건다. */
async function wake() {
  try {
    await chrome.alarms.create('recur', { delayInMinutes: 1, periodInMinutes: 60 });
    await plan();
    const { timers } = await chrome.storage.local.get('timers');
    for (const t of cleanTimers(timers)) if (t.end > Date.now()) await chrome.alarms.create(`timer:${t.id}`, { when: t.end });
  } catch (err) { console.error(TAG, '알림 준비 실패', err); }
}
chrome.runtime.onInstalled.addListener(setup);
chrome.runtime.onStartup.addListener(wake);

/* 체크리스트 시간 알림 */
/** 시간을 정한 항목마다 다음 알림 하나씩만 건다. 체크리스트가 바뀔 때마다 다시 맞춘다. */
async function plan() {
  const { routines, dueTold = {} } = await chrome.storage.local.get(['routines', 'dueTold']), want = new Map();
  for (const r of cleanRoutines(routines)) { const a = nextAlarm(r, dueTold[r.id]); if (a) want.set(`due:${r.id}`, a.when); }
  const now = await chrome.alarms.getAll();
  await Promise.all(now.filter((a) => a.name.startsWith('due:') && !want.has(a.name)).map((a) => chrome.alarms.clear(a.name)));
  await Promise.all([...want].map(([n, when]) => chrome.alarms.create(n, { when })));
}
const replan = () => plan().catch((err) => console.error(TAG, '알림 시간 맞추기 실패', err));
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.routines) replan(); });
async function ring(id, again) {
  const all = await chrome.storage.local.get(['routines', 'dueTold']), r = cleanRoutines(all.routines).find((x) => x.id === id), now = new Date(), day = ymdOf(now); if (!r?.at || r.done.includes(day)) return;
  const start = new Date(now); start.setHours(Number(r.at.slice(0, 2)), Number(r.at.slice(3, 5)), 0, 0);
  // 자정 직후 업무는 전날 밤에 알린다
  if (start - now < -432e5) start.setDate(start.getDate() + 1);
  await chrome.storage.local.set({ dueTold: { ...all.dueTold, [id]: `${ymdOf(start)} ${r.at}` } });
  if (!again && now - start > 36e5) return; // 컴퓨터가 꺼져 있어 한 시간 넘게 지난 알림은 띄우지 않는다
  const { alarmNow = [] } = await chrome.storage.session.get('alarmNow');
  await chrome.storage.session.set({ alarmNow: [...alarmNow.filter((x) => x.id !== id), { id, text: r.text, start: start.getTime() }].slice(-5) });
  try { await popup(); } catch (err) { console.error(TAG, '알림 창을 열지 못해 크롬 알림으로 보냄', err); await notify(`due:${id}`, `${r.at} ${r.text}`, '곧 시작할 업무입니다.'); }
}
/** 쓰고 있는 모니터의 가운데에 창을 연다. 이미 떠 있으면 앞으로 가져온다. */
async function popup() {
  const url = chrome.runtime.getURL('alarm.html'), [open] = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [url] });
  if (open?.windowId >= 0) { await chrome.windows.update(open.windowId, { focused: true, drawAttention: true }); return; }
  const list = await chrome.system.display.getInfo(), win = await chrome.windows.getLastFocused().catch(() => null), x = win ? win.left + win.width / 2 : 0, y = win ? win.top + win.height / 2 : 0;
  const a = (list.find((d) => win && x >= d.bounds.left && x < d.bounds.left + d.bounds.width && y >= d.bounds.top && y < d.bounds.top + d.bounds.height) || list.find((d) => d.isPrimary) || list[0]).workArea, width = Math.min(480, a.width), height = Math.min(340, a.height);
  const box = { left: Math.round(a.left + (a.width - width) / 2), top: Math.round(a.top + (a.height - height) / 2), width, height }, w = await chrome.windows.create({ url, type: 'popup', focused: true, ...box });
  if (w && (Math.abs(w.left - box.left) > 2 || Math.abs(w.top - box.top) > 2)) await chrome.windows.update(w.id, box);
}
let line = Promise.resolve(); // 같은 시각의 알림이 겹쳐도 한 창에 차례로 담는다

const notify = (id, title, message) => chrome.notifications.create(id, { type: 'basic', iconUrl: chrome.runtime.getURL('icons/128.png'), title, message, priority: 2 });
chrome.alarms.onAlarm.addListener(async (a) => {
  try {
    if (a.name.startsWith('timer:')) {
      const id = a.name.slice(6), { timers } = await chrome.storage.local.get('timers'), t = cleanTimers(timers).find((x) => x.id === id);
      if (t) await notify(a.name, `${t.label} 시간이 끝났습니다`, `${t.min}분 타이머가 끝났습니다.`);
    } else if (/^(due|snooze):/.test(a.name)) {
      const id = a.name.slice(a.name.indexOf(':') + 1), job = line.then(() => ring(id, a.name.startsWith('snooze'))); line = job.catch(() => {}); await job; await plan();
    } else if (a.name === 'recur') {
      await plan();
      const now = new Date(), today = ymdOf(now); if (now.getHours() < 7) return;
      const all = await chrome.storage.local.get(['recurs', 'recurTold']); if (all.recurTold === today) return;
      const n = recurNow(cleanRecurs(all.recurs), today).length; if (!n) return;
      await chrome.storage.local.set({ recurTold: today });
      await notify('recur', '챙길 반복 업무가 있습니다', `업무 메모장의 업무 홈에서 ${n}건을 확인해 주세요.`);
    }
  } catch (err) { console.error(TAG, '알림 실패', err); }
});
chrome.notifications.onClicked.addListener((id) => chrome.notifications.clear(id));

chrome.contextMenus.onClicked.addListener((info, tab) => {
  // 사용자 동작이 유효한 동안 바로 패널을 연다 (await 이후에는 열 수 없음)
  if (tab?.windowId >= 0) chrome.sidePanel.open({ windowId: tab.windowId }).catch((err) => console.warn(TAG, '패널 열기 실패', err));
  const raw = info.pageUrl || tab?.url || '';
  const clip = {
    text: info.menuItemId === 'clip-text' ? String(info.selectionText || '').slice(0, MAX_CLIP) : '',
    title: String(tab?.title || '').slice(0, 200), url: /^https?:\/\//i.test(raw) ? raw.slice(0, 2000) : '', at: Date.now()
  };
  // 담을 때마다 별도 키를 써서 동시에 여러 번 담아도 유실되지 않게 한다
  chrome.storage.local.set({ [`clip:${clip.at}-${crypto.randomUUID()}`]: clip }).catch((err) => console.error(TAG, '담기 실패', err));
});
