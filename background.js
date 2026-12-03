// Clicking the toolbar icon opens the side panel. Everything else runs in the panel, except
// watching for an expired Canvas session cookie, which must work while the panel is closed.
import { checkCookie, scheduleCookieChecks, NOTE_ID, CHECK_ALARM, EXPIRY_ALARM } from './cookiewatch.js';

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

const recheck = () => scheduleCookieChecks().then(() => checkCookie()).catch(() => {});
chrome.runtime.onStartup.addListener(recheck);
chrome.runtime.onInstalled.addListener(recheck);
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === CHECK_ALARM || a.name === EXPIRY_ALARM) checkCookie().catch(() => {});
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.canvasCookie || changes.canvasMode || changes.canvasHost) {
    chrome.notifications.clear(NOTE_ID).catch(() => {}); // a new cookie (or mode) makes the old warning stale
    scheduleCookieChecks().catch(() => {});
  } else if (changes.cookieExpired) {
    scheduleCookieChecks().catch(() => {}); // nothing more to check until a fresh cookie is saved
  }
});
chrome.notifications.onClicked.addListener(async (id) => {
  if (id !== NOTE_ID) return;
  chrome.notifications.clear(id).catch(() => {});
  const win = await chrome.windows.getLastFocused().catch(() => null);
  if (win?.id) chrome.sidePanel.open({ windowId: win.id }).catch(() => {}); // the panel shows the fix
});
