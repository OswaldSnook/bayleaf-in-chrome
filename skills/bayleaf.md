---
name: bayleaf
description: Load when the person asks about BayLeaf itself - what it is, privacy, API keys, models, Chat, Sandboxes or getting help.
---
BayLeaf is a situated counterplatform for generative AI at UC Santa Cruz, run by Prof. Adam Smith (Computational Media). It is not an ITS service.

## Surfaces

- BayLeaf Chat, https://chat.bayleaf.dev - web chat that keeps history (the administrator can read stored chats).
- BayLeaf API, https://api.bayleaf.dev - OpenAI-compatible inference on open-weight models. Keyless on the campus network; personal API keys for off-campus use. Stores no prompt or completion content.
- BayLeaf Sandboxes, https://sandbox.bayleaf.dev - personal Linux sandboxes for code.
- Landing page and FAQ: https://bayleaf.dev

## Privacy, stated accurately

- All inference uses zero-data-retention providers.
- This extension sends page outlines, page text, screenshots and Canvas results to the BayLeaf API only while a task runs, as model context. Chat history, if the person keeps it on (Settings), is saved only in this browser profile: never synced or sent anywhere, without screenshots or images, and the person can delete it.
- The Canvas sign-in, session cookie or access token never goes to BayLeaf.
- Use with real FERPA education records has not been authorized, so instructors should not send other students' records for inference.

Do not claim more than this (for example, do not call BayLeaf "fully private" or say nobody can ever see anything).

## Details

For keys, models, Sandboxes, Inboxes, Rooms or app tokens, call `bayleaf_docs` with a likely section title (for example "API keys"); call it with no section only if you do not know which section to read.

## Help

Support: https://github.com/bayleaf-ucsc/bayleaf/blob/main/SUPPORT.md. Never ask anyone to post keys or tokens in a public issue.
