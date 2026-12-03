// Chat history, kept only in this browser profile (chrome.storage.local): never synced,
// never sent to BayLeaf or anywhere else. Each chat stores what the panel showed (a small
// display log) and the model conversation, trimmed, so a chat can be reopened and continued.
// Screenshots and attached images are never stored; keys, tokens and cookies are never part
// of a chat. The person can turn saving off and delete chats one by one or all at once.

export const MAX_CHATS = 100;
const INDEX = 'chats:index';
const key = (id) => `chat:${id}`;
const MAX_CHAT_BYTES = 300000;

export const newChatId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Newest first: [{ id, title, updatedAt, model, canvas }]. */
export async function listChats() {
  const { [INDEX]: index = [] } = await chrome.storage.local.get(INDEX);
  return [...index].sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getChat(id) {
  const k = key(id);
  return (await chrome.storage.local.get(k))[k] ?? null;
}

/** Save (create or replace) a chat, then prune to MAX_CHATS. */
export async function saveChat(chat) {
  const record = shrink({ ...chat, updatedAt: Date.now() });
  const index = (await listChats()).filter((c) => c.id !== record.id);
  index.unshift({ id: record.id, title: record.title, updatedAt: record.updatedAt, model: record.model, canvas: Boolean(record.canvas) });
  const dropped = index.splice(MAX_CHATS);
  await chrome.storage.local.set({ [key(record.id)]: record, [INDEX]: index });
  if (dropped.length) await chrome.storage.local.remove(dropped.map((c) => key(c.id)));
  return record;
}

export async function deleteChat(id) {
  const index = (await listChats()).filter((c) => c.id !== id);
  await chrome.storage.local.remove(key(id));
  await chrome.storage.local.set({ [INDEX]: index });
}

export async function clearChats() {
  const index = await listChats();
  await chrome.storage.local.remove([INDEX, ...index.map((c) => key(c.id))]);
}

/** A short title from the first thing the person asked. */
export function titleFor(prompt) {
  const t = String(prompt || '').replace(/\s+/g, ' ').trim();
  return t.length > 60 ? `${t.slice(0, 57)}…` : t || 'Untitled chat';
}

/** "Today", "Yesterday", "Earlier this week", or a date. */
export function whenLabel(ts, now = Date.now()) {
  const day = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const days = Math.round((day(now) - day(ts)) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return 'Earlier this week';
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: new Date(ts).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric' });
}

/** Keep a stored chat small: no images, long tool results trimmed, and if still large, trimmed harder. */
export function shrink(chat) {
  const history = (chat.history || []).map((m) => {
    if (Array.isArray(m.content)) {
      const text = m.content.filter((p) => p.type === 'text').map((p) => p.text).join('\n');
      return { ...m, content: text ? `${text}\n(images not kept in history)` : '(screenshot not kept in history)' };
    }
    if (m.role === 'tool' && typeof m.content === 'string' && m.content.length > 1200) {
      return { ...m, content: `${m.content.slice(0, 1200)}\n…(trimmed in history)` };
    }
    return m;
  });
  const log = (chat.log || []).map((e) => (e.kind === 'user' ? { ...e, images: undefined } : e));
  let out = { ...chat, history, log };
  if (JSON.stringify(out).length > MAX_CHAT_BYTES) {
    out = { ...out, history: history.map((m) => (m.role === 'tool' && m.content.length > 300 ? { ...m, content: `${m.content.slice(0, 300)}\n…(trimmed in history)` } : m)) };
  }
  return out;
}
