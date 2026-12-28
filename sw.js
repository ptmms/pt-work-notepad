// 백그라운드: 사이드 패널 열기, 우클릭 담기, 타이머·반복 업무 알림
import { recurNow, ymdOf } from './js/work.js';
import { cleanRecurs, cleanTimers } from './js/clean.js';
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
    const { timers } = await chrome.storage.local.get('timers');
    for (const t of cleanTimers(timers)) if (t.end > Date.now()) await chrome.alarms.create(`timer:${t.id}`, { when: t.end });
  } catch (err) { console.error(TAG, '알림 준비 실패', err); }
}
chrome.runtime.onInstalled.addListener(setup);
chrome.runtime.onStartup.addListener(wake);

const notify = (id, title, message) => chrome.notifications.create(id, { type: 'basic', iconUrl: chrome.runtime.getURL('icons/128.png'), title, message, priority: 2 });
chrome.alarms.onAlarm.addListener(async (a) => {
  try {
    if (a.name.startsWith('timer:')) {
      const id = a.name.slice(6), { timers } = await chrome.storage.local.get('timers'), t = cleanTimers(timers).find((x) => x.id === id);
      if (t) await notify(a.name, `${t.label} 시간이 끝났습니다`, `${t.min}분 타이머가 끝났습니다.`);
    } else if (a.name === 'recur') {
      const now = new Date(), today = ymdOf(now); if (now.getHours() < 7) return;
      const all = await chrome.storage.local.get(['recurs', 'recurTold']); if (all.recurTold === today) return;
      const n = recurNow(cleanRecurs(all.recurs), today).length; if (!n) return;
      await chrome.storage.local.set({ recurTold: today });
      await notify('recur', '챙길 반복 업무가 있습니다', `업무 메모장의 오늘 화면에서 ${n}건을 확인해 주세요.`);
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
