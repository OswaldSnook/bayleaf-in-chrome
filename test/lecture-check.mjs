// Lecture transcript reader in a real browser: a page with a captioned <video> (captions off) and
// an embedded player frame with a transcript panel. Open test/lecture.html over HTTP; the title
// becomes ALL PASS or FAILURES.
import { readMediaText } from '../page.js';

const results = [];
const check = (name, ok, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` — ${detail}`}`);
const frameResult = (async () => {
  const w = document.getElementById('player').contentWindow;
  for (let i = 0; i < 100 && !w.frameResult; i++) await new Promise((r) => setTimeout(r, 50));
  return w.frameResult || { sources: [] };
})();

const video = document.getElementById('v');
const track = video.textTracks[0];
check('caption track starts switched off', track.mode === 'disabled', track.mode);
const top = await readMediaText(30000);
const cap = top.sources.find((s) => s.via === 'captions' || s.via === 'caption file');
check('captions read from the video track', /first law of thermodynamics/.test(cap?.text || ''), JSON.stringify(top.sources).slice(0, 200));
check('every caption line is there, in order', /created or destroyed[\s\S]*heat added minus work[\s\S]*isolated system exchanges/.test(cap?.text || ''));
check('timestamps about every 30 s', /\[0:01\][\s\S]*\[0:31\][\s\S]*\[1:04\]/.test(cap?.text || ''), cap?.text);
check('captions left switched off afterwards', track.mode === 'disabled', track.mode);
check('video counted', top.videos === 1);

const inner = await frameResult;
const panel = inner.sources.find((s) => s.via === 'transcript panel');
check('embedded player: transcript panel read', /week five on entropy[\s\S]*hot to cold/.test(panel?.text || ''), JSON.stringify(inner).slice(0, 200));
check('panel keeps its own timestamps', /0:42[\s\S]*1:30/.test(panel?.text || ''));
check('cap on length respected', (await readMediaText(60)).sources.reduce((n, s) => n + s.text.length, 0) <= 60);

document.title = results.every((r) => r.startsWith('PASS')) ? 'ALL PASS' : 'FAILURES';
const pre = document.createElement('pre');
pre.id = 'results';
pre.textContent = results.join('\n');
document.body.append(pre);
