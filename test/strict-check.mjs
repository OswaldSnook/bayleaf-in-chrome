// Overlays on a page that blocks inline styles and has a modal dialog open.
// Open test/fixture-strict.html over HTTP; the title becomes ALL PASS or FAILURES.
import { snapshotPage, showWorking, pointAt, hideWorking } from '../page.js';

const results = [];
const check = (name, ok, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` — ${detail}`}`);

document.getElementById('modal').showModal();
const snap = snapshotPage(4000);
const link = Number(snap.split('\n').find((l) => /A link/.test(l))?.match(/^\[(\d+)\]/)?.[1]);
showWorking();
const frame = document.getElementById('bayleaf-working');
check('frame in the top layer', frame?.matches(':popover-open'));
await pointAt(null, 'looking');
const host = document.getElementById('bayleaf-cursor');
check('cursor in the top layer', host?.matches(':popover-open'));
check('cursor host takes no space', host && host.getBoundingClientRect().width === 0, host?.getBoundingClientRect().width);
const at = await pointAt(link, 'click');
check('cursor glides despite CSP', at && at.x > 0 && at.y > 0, JSON.stringify(at));
// The cursor's own styles applied (CSP would have blocked an inline <style>): it is fixed, not in the flow.
check('page did not grow', document.documentElement.scrollHeight <= innerHeight + 2, document.documentElement.scrollHeight);
window.__keep = { hideWorking };

document.title = results.every((r) => r.startsWith('PASS')) ? 'ALL PASS' : 'FAILURES';
const pre = document.createElement('pre');
pre.id = 'results';
pre.textContent = results.join('\n');
document.body.append(pre);
