// Clicking the toolbar icon opens the side panel. Everything else runs in the panel, except
// watching for an expired Canvas session cookie, which must work while the panel is closed.
import { checkCookie, scheduleCookieChecks, NOTE_ID, CHECK_ALARM, EXPIRY_ALARM } from './cookiewatch.js';

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

// chrome.alarms and chrome.notifications exist only once Chrome has loaded a manifest that asks
// for them. Right after an update swaps the files in, this worker can start under the old manifest
// for a moment, so it must never assume them: without them the watch simply waits for the reload.
const { alarms, notifications } = chrome;
const recheck = () => scheduleCookieChecks().then(() => checkCookie()).catch(() => {});
if (alarms && notifications) {
  chrome.runtime.onStartup.addListener(recheck);
  chrome.runtime.onInstalled.addListener(recheck);
  alarms.onAlarm.addListener((a) => {
    if (a.name === CHECK_ALARM || a.name === EXPIRY_ALARM) checkCookie().catch(() => {});
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.canvasCookie || changes.canvasMode || changes.canvasHost) {
      notifications.clear(NOTE_ID).catch(() => {}); // a new cookie (or mode) makes the old warning stale
      scheduleCookieChecks().catch(() => {});
    } else if (changes.cookieExpired) {
      scheduleCookieChecks().catch(() => {}); // nothing more to check until a fresh cookie is saved
    }
  });
  notifications.onClicked.addListener(async (id) => {
    if (id !== NOTE_ID) return;
    notifications.clear(id).catch(() => {});
    const win = await chrome.windows.getLastFocused().catch(() => null);
    if (win?.id) chrome.sidePanel.open({ windowId: win.id }).catch(() => {}); // the panel shows the fix
  });
}
