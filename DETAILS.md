# BayLeaf in Chrome: technical notes

A browser agent in Chrome's side panel. It reads the page, clicks, types,
scrolls and switches tabs in the person's own Chrome, and uses the BayLeaf API
for the model. It is experimental and not yet in the Chrome Web Store.

## Install

**Easiest, with auto-update.** In PowerShell (Windows):

```powershell
irm https://github.com/OswaldSnook/bayleaf-in-chrome/releases/latest/download/install.ps1 | iex
```

or in a terminal (macOS, Linux):

```sh
curl -fsSL https://github.com/OswaldSnook/bayleaf-in-chrome/releases/latest/download/install.sh | sh
```

The script downloads the latest [release](https://github.com/OswaldSnook/bayleaf-in-chrome/releases/latest),
checks its SHA-256 against the release's `SHA256SUMS.txt`, and puts the extension in
`%LOCALAPPDATA%\BayLeafInChrome\extension` (or `~/.bayleaf-in-chrome/extension`). It then adds a
daily task for your user only (a Windows scheduled task or a crontab line; no admin) that runs
the same check and swaps in new releases. The open panel notices its files changed and reloads
itself between tasks; otherwise the new version starts with Chrome. Failed updates change nothing
and are noted in `update.log` beside the folder. Add `-NoAutoUpdate` / `--no-auto-update` to
skip the daily task; uninstall with `-Uninstall` / `--uninstall` (see the top of each script).
Chrome only auto-updates Web Store extensions, which is why the script does it instead.

**By hand.** Download `bayleaf-in-chrome-vX.Y.Z.zip` from the
[latest release](https://github.com/OswaldSnook/bayleaf-in-chrome/releases/latest) and unzip it
(no auto-update; the panel still says when a new version is out).

**Then, once:**

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the folder (the one with `manifest.json`).
3. Pin BayLeaf, click its icon, open **⚙ Settings** and paste a BayLeaf API key.
   On the campus network the key can be left blank (Campus Pass).

### Releasing

Bump `version` in `manifest.json`, commit, then tag and push: `git tag v0.2.0 && git push origin v0.2.0`.
The Release workflow checks the tag matches the manifest, runs the Node tests, builds the zip
(without `test/` and `install/`) and `SHA256SUMS.txt`, and publishes them with both install
scripts, so the `latest/download` links above always point at the newest release.

## What leaves the browser

| Material | Where it goes |
|---|---|
| BayLeaf API key | `chrome.storage.local` in this profile only. It is never synced, and it is sent only to `api.bayleaf.dev`. |
| Page outlines, page text, screenshots, Canvas results | `api.bayleaf.dev`, as model context, only while a task runs. The [API privacy boundary](https://github.com/bayleaf-ucsc/bayleaf/blob/main/PRIVACY.md) applies. |
| Canvas session cookie | Untouched in the first three modes. In **session cookie** mode it is stored in `chrome.storage.local` and sent only to `<Canvas host>/api/` by a request rule scoped to this extension; never to BayLeaf or the model. |
| Canvas access token (optional) | `chrome.storage.local`; sent only to the Canvas host as an `Authorization` header, never to BayLeaf or the model. |
| Chat history | With **Keep chat history** on (the default), each chat is saved in `chrome.storage.local` in this profile only: never synced, never sent anywhere. It holds your messages, the step list, answers, and the model conversation with long page readings trimmed; screenshots and images are not kept, and keys, tokens and cookies are never part of a chat. Up to 100 chats; delete one or **Clear all** in History, or turn saving off in Settings. A chat with Canvas results may hold course data, so it sits on disk like the API key does. |
| Update check | With **Tell me when a new version is out** on (the default), the panel asks `api.github.com` at most once a day for this repository's latest release, with no cookies or identifiers, and shows a banner if it is newer. Turn it off in Settings. |

The extension pages' Content Security Policy limits `connect-src` to the
extension itself, `https://api.bayleaf.dev`, `https://canvas.ucsc.edu` and
`https://*.instructure.com`, plus `https://api.github.com` for the update check. The panel
cannot send anything anywhere else.

## Connect Canvas

Click the Canvas pill to choose how BayLeaf reaches the Canvas REST API:

| Mode | How it works | Needs |
|---|---|---|
| **Use my Canvas sign-in** (default) | The panel calls Canvas directly with `credentials: 'include'`, so Chrome attaches its own Canvas sign-in. No Canvas tab has to be open. Read-only: writes need Canvas's CSRF token and go through a tab. If Chrome does not send the sign-in (strict third-party cookie settings), requests fall back to an open Canvas tab. | Being signed in to Canvas in this browser |
| **Use an open Canvas tab** | `chrome.scripting` runs a same-origin `fetch('/api/v1/…')` inside a Canvas tab, which opens in the background when needed. | A Canvas tab (opened for you) |
| **Use an access token** | A Canvas token the person creates (Account › Settings › New Access Token, with an expiry) and pastes in. Works while signed out. | A token; revoke it in Canvas at any time |
| **Use a session cookie** | For schools that turn off access tokens. **Grab from this browser** reads the Canvas session cookies once with the optional `cookies` permission (Chrome asks each time; BayLeaf gives the permission back straight after), or the person pastes `canvas_session` (optionally with `_csrf_token`) from DevTools. A `declarativeNetRequest` session rule sets the `Cookie` header on this extension's own requests to `<host>/api/` only. Works with no Canvas tab, writes included (CSRF from `_csrf_token`, still behind **Allow once**). **Copy as Cookie header** exports it for use elsewhere. | A signed-in Canvas session; ends when it signs out or expires |

Only `canvas_session`, `_legacy_normandy_session`, `log_session_id` and
`_csrf_token` are kept; other cookies (analytics and so on) are dropped, and
values with spaces, separators or line breaks are refused, so a paste cannot
inject extra headers. The rule is removed when another mode is chosen, and
session rules vanish when the browser quits (the panel reinstalls it on open).

**When the session ends.** A saved cookie stops working when that Canvas session signs out,
times out or passes its expiry date. BayLeaf then shows a desktop notification ("Canvas session
cookie expired") once per saved cookie, and a banner in the panel that opens Connect Canvas to
grab a fresh one. The background worker checks when Chrome starts, at the cookie's own expiry
time when it has one, and every 3 hours; any Canvas call rejected during a task counts too. Only
a clear refusal from Canvas (HTTP 401/403) or a passed expiry date counts, never being offline.
The periodic check is one `users/self` request, which may count as activity for Canvas's idle
timeout. The notification names the Canvas address only, never the cookie. This adds the
`alarms` and `notifications` permissions.

In every mode the Canvas address must be `canvas.ucsc.edu` or
`*.instructure.com`, paths must stay under `/api/`, and pagination links that
point at another host are dropped.

This follows [DIRECT-INTEGRATIONS.md](https://github.com/bayleaf-ucsc/bayleaf/blob/main/DIRECT-INTEGRATIONS.md): the Canvas
credential stays with the person and the service, and BayLeaf sees only the
context the agent chooses to send for reasoning. Canvas access carries the
person's full Canvas authority, so:

- GET is read-only and runs freely;
- POST, PUT and DELETE always stop for an **Allow once** card, whatever the
  **Ask first** setting;
- the FERPA limits in [PRIVACY.md](https://github.com/bayleaf-ucsc/bayleaf/blob/main/PRIVACY.md) still apply to record content
  sent for inference.

## Skills and BayLeaf docs

The system prompt lists available skills by name and description; the model
loads a skill's full text with `load_skill` only when a task needs it. Skills
use the BayLeaf Chat format (`chat/skills/*/skill.md`: frontmatter `name` and
`description`, then Markdown), so Chat skills can be imported unchanged.

- **Built in:** `canvas` (Canvas API recipes and record hygiene), `bayleaf`
  (what BayLeaf is and its privacy boundaries), `learning` (study help that
  builds understanding).
- **Imported:** Settings › Skills › Import skill. At most 20 skills, 60 KB per
  file; names cannot replace a built-in skill.
- **BayLeaf docs:** the `bayleaf_docs` tool reads `api.bayleaf.dev/llms.txt`
  section by section (the whole file is ~80 KB; the contents list is under 1 KB).
  Turn it off in Settings.

Skills come only from the extension package or from files the person chooses;
web pages cannot add them.

## Attachments

The **paperclip** adds context to one task: other open tabs (their main text,
up to 8,000 characters each, and their tab number so the agent can switch to
them) and files (text, code, CSV and JSON up to 200 KB, trimmed to 20,000
characters; PNG, JPEG, GIF and WebP images up to 4 MB, sent only to models that
can see images). Files can also be dropped on the text box, or pasted: copied files
and screenshots become attachments, and a paste over 2,000 characters becomes a
"pasted text" attachment instead of filling the box. PDFs are not read
yet. Attached text is labelled for the model as data, not instructions, and an
attached Canvas tab counts as Canvas data for the off-site guard below.

## Watching the agent work

While a task runs, the page gets a green frame. As soon as the agent uses the
page, a **BayLeaf cursor** pops up and idles there (a soft pulse and a label saying
what it is doing: looking, reading, opening…); it
glides to each element before the agent clicks, types or chooses, with a ripple
on clicks. It picks up where it left off after a page loads, and both are hidden
while BayLeaf takes a screenshot so the model never sees them. Both are drawn in
a closed shadow root with `pointer-events: none`,
take no layout space, never show up in page outlines, and are removed when the
task ends (or after 90 seconds if the panel closes mid-task).

## Staying on task

- The system prompt asks for the shortest path, 2 to 6 steps for most tasks,
  several tool calls in one reply when the order is clear, no URLs that did not
  come from the person or a page, and only facts read during the task.
- `click`, `type` with submit, `scroll`, `navigate` and `back` return the new
  page state, so a follow-up `snapshot` is unnecessary; an identical outline is
  answered with a one-line "page unchanged" instead of being resent.
- `find` searches the page by words and returns clickable refs, instead of
  scrolling around looking.
- Loop guard: the third identical call, or six looks in a row without acting,
  gets a note telling the model to change approach or ask; the last five steps
  carry a countdown. Sampling uses temperature 0.2.

## Answers

- **Code blocks** have a header with the language and a **Copy** button, and light syntax
  colouring (keywords, strings, numbers, comments) from `highlight.js` in this folder, a
  50-line highlighter with no dependency that builds text nodes only.
- **Your messages** show **Copy** and **Edit** on hover; Edit puts the text back in the box
  to change and send again.
- While an answer streams, widgets and formulas are built once and reused, so a flashcard you
  flip or a quiz answer you pick mid-stream keeps its state, and nothing re-animates.

## Maths

Answers typeset maths with [KaTeX](https://katex.org) 0.19.1 (MIT), bundled in
`vendor/katex/` because the extension runs only its own files: `\( … \)` and `$…$` inline,
`\[ … \]` and `$$…$$` for display (also across several lines), `\boxed`, fractions,
integrals and the rest. Prices like "$5 and $10" stay text. Flashcards, quiz questions and
choices, timelines and flow steps typeset maths too. KaTeX runs with `trust` off (no `\href`,
`\url` or `\htmlClass`), capped macro expansion, and errors shown as the original TeX; it adds
MathML so screen readers can read formulas. Wide formulas scroll inside their own box.
KaTeX loads when the panel is idle or at the first formula, not at start-up.

## Study mode

The **book** button next to the paperclip turns on Study mode. Answers can then include
interactive study material made from the current page, Canvas course material or attached
files:

- **Flashcards**: flip (click or Space), arrows to move, shuffle, then *Know it* / *Still
  learning*, with a review pass over the cards still being learned.
- **Quizzes**: multiple choice with instant feedback and an explanation for each question,
  a running score, *Review missed* and *Retry all*.
- **Graphs of formulas** (`y = sin(x)`, `x^2` against `2x + 3`, marked points), drawn like a
  3Blue1Brown video: axes first, then each curve traces itself in; asymptotes break cleanly.
- **Charts** (bar or line), **timelines** and **step diagrams**, drawn by the panel.

Charts, graphs, timelines and diagrams animate the first time they scroll into view (axes
draw, curves trace, bars grow, labels write in) and have a replay button; quiz answers get a
short highlight pulse or wiggle. All motion is off when the system asks for reduced motion.

How it works and why it is safe: the model writes a small JSON block (```` ```flashcards ````,
```` ```quiz ````, ```` ```chart ````, ```` ```plot ````, ```` ```timeline ````, ```` ```flow ````) and `widgets.js`
builds the widget with DOM APIs and `textContent`. The model supplies data only and never
code: no `innerHTML`, no model-written script (graph formulas go through a small math parser
with a fixed list of functions, never `eval`), and the extension's script lock is unchanged.
Input is validated and capped (60 cards, 30 questions, 60 chart points); anything malformed
shows as a code block, and an unfinished block shows "Building flashcards…" while the answer
streams. Charts use only numbers the model read. The bundled **study** skill teaches the
formats and good practice; with Study mode on it is put into the conversation once, at no
extra step, and never trimmed. It will not turn a live graded quiz or exam into answers.
Saved chats keep their widgets.

## Lecture transcripts and study packs

Recorded lectures are often the richest course material and the hardest to study from.
`read_transcript` reads the captions or transcript of every video on the page, in **every
frame**, so players embedded in Canvas from YuJa, Kaltura, Panopto, Canvas Studio and others
are reached. It uses, best first: the video's own caption tracks (loaded quietly, without
turning captions on), the WebVTT files they point to, and any transcript panel on the page
(YuJa shows one after **Show Transcript**). It needs nothing YuJa-specific and never contacts
the video service itself; it reads what your browser already has. Text comes back with a
timestamp about every 30 seconds. If a player exposes nothing yet, the agent asks you to turn
on captions (CC) or open the transcript, rather than guessing what was said.

Ask for **"Make a study pack from this lecture"** (or, on Canvas, "for this week's module")
and the study skill gathers the module's pages and lecture transcripts, then writes a summary
with lecture timestamps, a key-terms table, flashcards, a practice quiz, a diagram where the
material has a process, and the sources it used, listing anything it could not read (PDFs and
slides are not read yet).

## Chat history

The clock button opens **Chat history**: saved chats grouped by day, newest first, with a
search box, the model used, and a **Canvas** tag on chats that used Canvas data. Opening one
redraws it (your messages, the step list and the answers) and you can carry on where you
left off; a reopened Canvas chat keeps the off-site guard. Each chat has its own delete
button, and **Clear all** asks for a second click. **Keep chat history on this computer** in
Settings turns saving off.

## Keyboard

- **Enter** sends, **Shift+Enter** adds a line, **Up** in an empty box brings back your last message.
- **Esc** stops a running task (menus and dialogs close first).
- Arrow keys move through the model and attachment menus; **Esc** closes them.
- Screen readers hear a short status ("working", "done" with the answer, "stopped")
  instead of every streamed word.

The panel keeps a fixed width: nothing in it (long links, tables, code, menus, the
running-task light) can make it scroll sideways. `test/width-check.js` checks this
at any width across idle, running, menus and dialogs.

## Safety rails

- **Ask first** (on by default) pauses before anything that can change
  something: buttons that submit a POST form or carry a consequential verb
  (submit, send, delete, pay, drop, …), and Enter in a message box, comment
  box or POST form. Enter in a search box (a GET form) only reads, so it does
  not ask. Each approval can be **Allow once**, or **Allow on this site**,
  which waves through further ask-first approvals on that host until the task
  ends (after Claude in Chrome's per-site choice). The guards below always ask,
  whatever is allowed.
- Password fields are never filled, and they are marked in every outline.
- The system prompt treats page text as data, not instructions. This reduces
  prompt injection but does not prevent it, so the guards below do not rely on
  the model behaving.
- **Made-up addresses are refused.** The agent may leave the current site only
  for a host that came from the person's message, a page it read, or a site the
  person named ("look it up on Wikipedia"); anything else is refused without
  asking, and the model is told to use the page's own links and search box.
  This stops the model wandering across search engines it invented.
- Opening a *different site* always asks first, even with **Ask first** off,
  so a page cannot steer the model into carrying data to another host inside a
  URL. "Different" uses a small public-suffix list, so `evil.github.io` is not
  the same site as `you.github.io`, nor `x.co.uk` as `bank.co.uk`.
- **Other tabs need your OK.** The agent starts on the current tab and may use
  tabs you attached or tabs it opened itself (a link with `target=_blank` is
  followed into its new tab). Switching to any other tab, such as your email,
  asks first.
- Once Canvas results are in a conversation, every click, typed text and
  dropdown choice on a non-Canvas site asks first, and so does opening any
  non-Canvas page, even one on the same site.
- Canvas requests stay under `/api/` on the Canvas host in every mode, and
  pagination links to other hosts are dropped.
- Links in answers show their real host when the link text differs, so a
  disguised link cannot hide where it goes. Answers never load images.
- Stopping a task, or a tool failing mid-step, leaves the conversation valid:
  unanswered tool calls get a "not run" result, so the next message works.
- Long tasks stay within the model's context: only the three newest tool
  results stay whole, older ones are trimmed, and only the latest screenshot is kept.
- Chrome-protected pages (settings, Web Store, PDFs) cannot be scripted.

Known limits: a saved session cookie is full access to the Canvas account
until it expires or the session signs out, and it is stored unencrypted in the
profile like the API key. `<all_urls>` host access is needed to act on any tab the person
points it at. Anyone with deploy rights to this extension, or local access to
the Chrome profile, could read the stored BayLeaf key and Canvas token. Page
outlines reach into open shadow roots (web components) but not into iframes or
closed shadow roots.

## Models

The picker lists five recommended models with short names, ordered by the
Artificial Analysis open-weights ranking (December 2026) and a screening of every
tool-capable BayLeaf model on a real browser step: **Kimi K3.1 Pro** (the default),
Tencent Hy4, DeepSeek V4.1 Flash, GLM 5.3 Flash and Qwen 3.8 27B. A saved model that
was only ever the old default moves to the new one; a model you picked is kept. Settings lists every open-weight model
on the API. `models.js` turns ids like `deepseek/deepseek-v4.1-flash-1017` into
"DeepSeek V4.1 Flash".

## How it works

| File | Role |
|---|---|
| `page.js` | Self-contained functions injected into tabs. They number the visible interactive elements (`[n]`) and click, type, select, scroll or read text. |
| `agent.js` | Tool-calling loop against `/v1/chat/completions`. It returns a fresh outline after every action, so most steps cost one model call. |
| `sidepanel.*`, `markdown.js` | UI: tool timeline, approval cards, settings, and a DOM-built Markdown subset for answers (no `innerHTML`). |

Answers stream in as the model writes them, and any text the model writes
before choosing a tool appears in the timeline as narration. Approval cards for
clicks show a cropped picture of the element with an amber outline; that picture
stays in the panel and is never sent to the model. **Alt+B** opens the panel.

While a task runs, the tabs being driven join a green **BayLeaf** tab group (tabs
already in the person's own groups are left alone), and the page shows a soft
green frame with a "BayLeaf is working" label. Both are removed when the task ends.

## Design credits

- Palette: BayLeaf navy and leaf green from `landing/style.css`, extended into light and dark scales.
- Icons: [Lucide](https://lucide.dev), ISC; see `icons/LICENSE-lucide.txt`.
- Maths: [KaTeX](https://github.com/KaTeX/KaTeX) 0.19.1, MIT, © Khan Academy and contributors;
  unmodified files and licence in `vendor/katex/`.
- Interaction patterns (no code copied): send/stop swap and auto-growing composer
  as in [assistant-ui](https://github.com/assistant-ui/assistant-ui); tool timeline with
  inline approvals as in side-panel agents such as Brow; a dedicated agent tab group
  as in Deepseek Browser Agent.
- Text shimmer on "Thinking…" and the running step, and the light that travels round
  the chat box and the page frame while a task runs: rewritten in plain CSS after
  `TextShimmer` and `BorderTrail` from
  [motion-primitives](https://github.com/ibelick/motion-primitives) (MIT, © 2024 ibelick).
- Live elapsed clock, repeated steps grouped with a count, and site icons on "Opening" steps:
  patterns from assistant-ui's tool timeline and 21st.dev's agent-progress and trace-group
  components, and Comet's visible step list; no code copied.
- Study widgets: card layout after OpenAI's [Apps SDK UI](https://github.com/openai/apps-sdk-ui)
  inline-card guidelines (MIT); colours and motion after 3Blue1Brown's
  [Manim](https://github.com/ManimCommunity/manim) (MIT): its palette (`BLUE_C`, `YELLOW_C`,
  `GREEN_C`, `RED_C`, `TEAL_C` on dark, the `_E` shades on light) and its Create, Write,
  Indicate and Wiggle animations on its smooth easing. Rewritten in plain CSS and SVG.
- Code block header and Copy: pattern from Vercel's
  [AI Elements CodeBlock](https://elements.ai-sdk.dev/components/code-block) (Apache-2.0); Copy
  and Edit on your own messages: pattern from assistant-ui's
  [message editing](https://www.assistant-ui.com/docs/guides/editing) (MIT). No code copied.
- "Latest" button and follow-the-bottom scrolling: pattern from
  [prompt-kit](https://github.com/ibelick/prompt-kit)'s chat container (MIT); no code copied.

A screenshot tool is offered only when the chosen model lists `image` among its
input modalities, for example Kimi K3.1 Pro.

## Tests

```sh
python -m http.server 5517 --directory .
# open http://127.0.0.1:5517/test/fixture.html — 25 page-tool checks; the title reads ALL PASS
#   (clicks, typing, single submission, web components, mousedown-only buttons, find, the cursor)
# open http://127.0.0.1:5517/test/widgets.html — 52 checks on the study widgets, maths and code blocks
#   (render, interact, animate, typeset, colour, text-only data, refused TeX commands, malformed input,
#   caps, width, streaming reuse, KaTeX loaded lazily)
# open http://127.0.0.1:5517/test/lecture.html — the transcript reader on a captioned video (captions off)
#   and an embedded player frame with a transcript panel; the title reads ALL PASS
# open http://127.0.0.1:5517/test/fixture-strict.html — overlays on a page whose CSP blocks inline
#   styles, with a modal dialog open (top layer); the title reads ALL PASS
node test/unit.mjs        # model names, history trimming, Canvas rules, cookies, skills,
                                    # same-site check, history repair, and a guard for late declarations
node test/agent-loop.mjs  # the real agent loop against mocked Chrome and a scripted model:
                                    # approvals, tab consent, made-up URLs, new tabs, stopped tasks, …
# open http://127.0.0.1:5517/test/preview.html — the real panel with a stubbed chrome API
#   and scripted model replies, for design work (regenerate it from sidepanel.html after markup changes);
#   evaluate test/a11y-check.js there for unlabeled controls and WCAG AA contrast in light and dark,
#   and test/width-check.js for anything that makes the panel scroll sideways
```
