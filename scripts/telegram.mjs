// Posts new Codeforces blog entries and contest reminders to a Telegram channel.
// Runs from GitHub Actions. Without TELEGRAM_BOT_TOKEN it only prints what it would send.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { call, contests as fetchContests } from '../src/shared/api.js';
import { countdown } from '../src/shared/core.js';

const CF = 'https://codeforces.com';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const plain = (html) => html.replace(/<[^>]*>/g, ' ')
  .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => (name ? entities[name.toLowerCase()] ?? all : String.fromCodePoint(dec ? Number(dec) : parseInt(hex, 16))))
  .replace(/\s+/g, ' ').trim();
const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Decide what is new. Each message has a key so it is sent only once. */
export function plan(actions, contests, state, now) {
  const sent = new Set(state.sent);
  const out = new Map();
  for (const { blogEntry: b, comment } of actions) {
    if (!b || comment || b.creationTimeSeconds <= state.since) continue;
    out.set(`blog-${b.id}`, { time: b.creationTimeSeconds, text: `<b>${escape(plain(b.title))}</b>\nby ${escape(b.authorHandle)}\n${CF}/blog/entry/${b.id}` });
  }
  for (const c of contests) {
    const left = c.start - now;
    const stage = left <= 0 ? null : left <= 75 * 60 ? 'hour' : left <= 24 * 3600 ? 'day' : null;
    if (stage) out.set(`${stage}-${c.id}`, { time: now, text: `<b>${escape(c.name)}</b>\nStarts ${countdown(c.start, now)}\n${CF}/contests` });
  }
  return [...out].filter(([key]) => !sent.has(key)).map(([key, m]) => ({ key, ...m })).sort((a, b) => a.time - b.time);
}

async function main() {
  const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT: chat = '@cfgreendot', STATE_FILE: file = 'telegram-state.json' } = process.env;
  const now = Math.floor(Date.now() / 1000);
  const state = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { since: now - 3600, sent: [] };
  const messages = plan(await call('recentActions', { maxCount: '100' }), await fetchContests(), state, now);
  console.log(`${messages.length} to send${token ? '' : ' (dry run, no token set)'}`);
  for (const m of messages.slice(0, 15)) {
    if (!token) { console.log(m.key, JSON.stringify(m.text)); continue; }
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text: m.text, parse_mode: 'HTML' }),
    });
    const body = await res.json();
    if (!body.ok) throw new Error(`Telegram refused the message: ${body.description}`);
    state.sent = [...state.sent, m.key].slice(-500);
    writeFileSync(file, JSON.stringify(state));
    await wait(3200); // Telegram allows about 20 messages a minute per channel
  }
  if (token) writeFileSync(file, JSON.stringify(state));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
