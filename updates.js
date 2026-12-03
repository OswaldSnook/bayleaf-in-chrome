// Update check. Chrome only auto-updates Web Store (or policy-installed) extensions, so an
// unpacked BayLeaf asks GitHub once a day whether a newer release exists and says so in the
// panel. Installs made with the install script are updated by it automatically; the panel then
// reloads itself when its files change. The request sends nothing about the person (no cookies,
// no identifiers); GitHub sees only that someone checked. It can be turned off in Settings.

export const REPO = 'OswaldSnook/bayleaf-in-chrome';
export const RELEASES = `https://github.com/${REPO}/releases`;
const LATEST = `https://api.github.com/repos/${REPO}/releases/latest`;
const DAY = 86400000;

/** -1, 0 or 1 comparing dotted versions such as "0.2.0" and "v0.10.1". */
export function compareVersions(a, b) {
  const pa = String(a).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
  }
  return 0;
}

/** The latest release if it is newer than this install, else null. Checks GitHub at most once a day. */
export async function newerRelease({ current, now = Date.now(), force = false } = {}) {
  const { updateCheck } = await chrome.storage.local.get('updateCheck');
  let latest = updateCheck?.latest ?? null;
  if (force || !updateCheck || now - updateCheck.at > DAY) {
    try {
      const r = await fetch(LATEST, { credentials: 'omit', headers: { Accept: 'application/vnd.github+json' } });
      if (r.ok) {
        const j = await r.json();
        // Only trust a plain version tag and a link back to this repository's releases.
        const tag = String(j.tag_name || '');
        const url = String(j.html_url || '');
        latest = /^v?\d+(\.\d+){1,3}$/.test(tag) && url.startsWith(`${RELEASES}/`) ? { version: tag.replace(/^v/i, ''), url, name: String(j.name || tag).slice(0, 80) } : null;
      }
      await chrome.storage.local.set({ updateCheck: { at: now, latest } });
    } catch { /* offline: try again next time */ }
  }
  return latest && compareVersions(latest.version, current) > 0 ? latest : null;
}
