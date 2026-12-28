// 화면 잠금: 비밀번호는 저장하지 않고 PBKDF2 해시만 저장한다. (저장된 메모 파일을 암호화하는 기능은 아니다)
const ITER = 310000, KEEP = 'lockSeen';
const b64 = (u) => btoa(String.fromCharCode(...new Uint8Array(u))), un64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function derive(pin, salt, iter) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, k, 256);
}
const valid = (l) => l && typeof l.salt === 'string' && typeof l.hash === 'string' && Number.isInteger(l.iter) && l.iter > 0;
export const getLock = async () => { const { lock } = await chrome.storage.local.get('lock'); return valid(lock) ? lock : null; };
export async function setPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  await chrome.storage.local.set({ lock: { salt: b64(salt), hash: b64(await derive(pin, salt, ITER)), iter: ITER } });
  await seen();
}
export async function clearPin() { await chrome.storage.local.remove(['lock', 'lockTry']); }
/** 맞으면 0, 틀리면 -1, 잠시 막혔으면 남은 초. 다섯 번 틀리면 30초씩 늘려 쉬게 한다. */
export async function tryPin(pin) {
  const l = await getLock(); if (!l) return 0;
  const { lockTry } = await chrome.storage.local.get('lockTry'), t = { n: Number(lockTry?.n) || 0, until: Number(lockTry?.until) || 0 };
  const wait = Math.ceil((t.until - Date.now()) / 1000); if (wait > 0) return Math.min(wait, 600);
  const got = new Uint8Array(await derive(pin, un64(l.salt), l.iter)), want = un64(l.hash);
  let diff = got.length ^ want.length; for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i];
  if (!diff) { await chrome.storage.local.remove('lockTry'); await seen(); return 0; }
  t.n++; if (t.n >= 5) t.until = Date.now() + Math.min(600, 30 * (t.n - 4)) * 1000;
  await chrome.storage.local.set({ lockTry: t }); return -1;
}
/* 마지막 사용 시각은 브라우저를 끄면 사라지는 session 저장소에 둔다 */
export const seen = () => chrome.storage.session.set({ [KEEP]: Date.now() });
export const forget = () => chrome.storage.session.remove(KEEP);
export const fresh = async (min) => { const v = (await chrome.storage.session.get(KEEP))[KEEP]; return Number.isFinite(v) && Date.now() - v < min * 60000; };
export const onForget = (fn) => chrome.storage.session.onChanged.addListener((c) => { if (c[KEEP] && c[KEEP].newValue === undefined) fn(); });
