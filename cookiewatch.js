// Session cookie expiry. In cookie mode BayLeaf holds a copy of the person's Canvas session, and
// that session ends on Canvas's schedule (sign-out, timeout or its expiry date), not BayLeaf's.
// This notices when it has ended and says so once per saved cookie: a desktop notification
// and a banner in the panel. It checks when Chrome starts, at the cookie's own expiry time when
// it has one, every few hours, and whenever a Canvas call is rejected. Only a clear "no" from
// Canvas (HTTP 401/403) or a passed expiry date counts; being offline never does.
import { canvasWhoAmIDirect } from './canvas.js';

export const NOTE_ID = 'bayleaf-canvas-cookie';
export const CHECK_ALARM = 'canvas-cookie-check';
export const EXPIRY_ALARM = 'canvas-cookie-expiry';
export const CHECK_EVERY_MIN = 180;
const KEYS = ['canvasMode', 'canvasHost', 'canvasCookie', 'cookieExpired'];

/** True when this saved cookie has already been found expired. */
export const isMarkedExpired = (s) => s.canvasMode === 'cookie' && Boolean(s.canvasCookie?.savedAt) && s.cookieExpired === s.canvasCookie.savedAt;

/** Record that the saved cookie no longer works, and notify (once per saved cookie). */
export async function markCookieExpired(s) {
  if (s.canvasMode !== 'cookie' || !s.canvasCookie?.savedAt) return false;
  const { cookieExpired } = await chrome.storage.local.get('cookieExpired');
  if (cookieExpired === s.canvasCookie.savedAt) return false; // already said so for this cookie
  await chrome.storage.local.set({ cookieExpired: s.canvasCookie.savedAt });
  await chrome.notifications?.create(NOTE_ID, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/bayleaf.png'),
    title: 'Canvas session cookie expired',
    message: `BayLeaf can no longer reach ${s.canvasHost} with your saved cookie. Open BayLeaf, then Connect Canvas › Grab from this browser.`,
    priority: 1,
  }).catch(() => {});
  return true;
}

/** 'off' (not cookie mode), 'ok', 'expired' or 'unknown' (offline, Canvas unreachable). */
export async function checkCookie(now = Date.now()) {
  const s = await chrome.storage.local.get(KEYS);
  if (s.canvasMode !== 'cookie' || !s.canvasCookie?.header) return 'off';
  if (isMarkedExpired(s)) return 'expired';
  if (s.canvasCookie.expires && now >= s.canvasCookie.expires * 1000) { await markCookieExpired(s); return 'expired'; }
  const who = await canvasWhoAmIDirect(s); // also restores the request rule after a browser restart
  if (who?.signedIn) return 'ok';
  if (who?.status === 401 || who?.status === 403) { await markCookieExpired(s); return 'expired'; }
  return 'unknown';
}

/** Alarms to match the settings: a periodic check, plus one at the cookie's expiry if it has one. */
export async function scheduleCookieChecks(now = Date.now()) {
  if (!chrome.alarms) return; // not granted yet (see background.js)
  const s = await chrome.storage.local.get(KEYS);
  await chrome.alarms.clear(CHECK_ALARM);
  await chrome.alarms.clear(EXPIRY_ALARM);
  if (s.canvasMode !== 'cookie' || !s.canvasCookie?.header || isMarkedExpired(s)) return;
  await chrome.alarms.create(CHECK_ALARM, { periodInMinutes: CHECK_EVERY_MIN });
  const at = s.canvasCookie.expires ? s.canvasCookie.expires * 1000 + 5000 : 0;
  if (at > now) await chrome.alarms.create(EXPIRY_ALARM, { when: at });
}
