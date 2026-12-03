# BayLeaf in Chrome

The BayLeaf chrome extension allows you to add your BayLeaf assistant to your chrome sidebar. This can then access, click and type for you. It utilises your BayLeaf API key and only uses open weight models. Only information required to complete a task is sent out from your browser.

Additional features over and above the standard BayLeaf Chat:

- **Page specific** – analyses the current page, and can search, click, enter information and navigate for you rather than you having to manually copy and paste information.
- **Canvas integration** – can answer questions such as ‘what work do I have this week?’, ‘what have I not done?’ and "what are my grades?" for all your courses. Usually this is achieved in one query. Integration can be via your Chrome login details, a Canvas ‘token’ or session cookie (for schools which do not permit tokens).
- **Confirmation** – it always seeks your confirmation prior to sending, deleting, updating Canvas or exiting a site. It also will not type in passwords and does not engage with false addresses.
- **Study tools** – converts webpages, course information and/or documents into flash cards, tests, graphs, mathematical formulae, time lines and process flowcharts.
- **Mathematical and coding functionality** – mathematical formulae are presented correctly and code sections are highlighted according to their syntax. There is also a ‘copy’ function.
- **Integration of additional information** – further open tabs, documents, images and/or lengthy pasted information can be added for extra information.
- **Visual feedback** – a live pointer and progress tracker both visually represent activities as they occur.
- **Local storage** – chat information is stored solely on your browser, not on a server. This can be manually erased and/or you can elect not to store chats.

## Install

**Windows** (PowerShell):

```powershell
irm https://github.com/OswaldSnook/bayleaf-in-chrome/releases/latest/download/install.ps1 | iex
```

**macOS / Linux**:

```sh
curl -fsSL https://github.com/OswaldSnook/bayleaf-in-chrome/releases/latest/download/install.sh | sh
```

Then, once: open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the folder the installer prints. New releases install themselves once a day after that. Downloads, checksums and manual install: [Releases](https://github.com/OswaldSnook/bayleaf-in-chrome/releases/latest). Technical notes: [DETAILS.md](DETAILS.md).
