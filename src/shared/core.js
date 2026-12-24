// Pure helpers: no network, storage or DOM.
// Codeforces can report lastOnlineTimeSeconds late, so a shorter window misses people.
export const ONLINE_WINDOW = 30 * 60;

export const now = () => Math.floor(Date.now() / 1000);

export const isOnline = (lastSeen, at = now()) => Boolean(lastSeen) && at - lastSeen <= ONLINE_WINDOW;

const HANDLE = /^[A-Za-z0-9_.-]{1,24}$/;

/** Split free text (spaces, commas, profile links) into unique valid handles. */
export function parseHandles(text) {
  const seen = new Set();
  const valid = [];
  const invalid = [];
  for (const raw of String(text).split(/[\s,;]+/)) {
    const handle = raw.replace(/^https?:\/\/(?:\w+\.)?codeforces\.com\/profile\//i, '').replace(/^@|\/$/g, '');
    if (!handle) continue;
    if (!HANDLE.test(handle)) { invalid.push(raw); continue; }
    const key = handle.toLowerCase();
    if (!seen.has(key)) { seen.add(key); valid.push(handle); }
  }
  return { valid, invalid };
}

export function mergeHandles(current, added) {
  const keys = new Set(current.map((h) => h.toLowerCase()));
  return [...current, ...added.filter((h) => !keys.has(h.toLowerCase()) && keys.add(h.toLowerCase()))];
}

export function rankClass(rating) {
  if (rating == null) return 'unrated';
  if (rating < 1200) return 'gray';
  if (rating < 1400) return 'green';
  if (rating < 1600) return 'cyan';
  if (rating < 1900) return 'blue';
  if (rating < 2100) return 'violet';
  if (rating < 2400) return 'orange';
  return rating >= 3000 ? 'red legendary' : 'red';
}

function span(seconds) {
  const units = [['y', 31536000], ['mo', 2592000], ['d', 86400], ['h', 3600], ['min', 60]];
  for (const [name, size] of units) if (seconds >= size) return `${Math.floor(seconds / size)} ${name}`;
  return '';
}

export function ago(time, at = now()) {
  if (!time) return 'unknown';
  const text = span(at - time);
  return text ? `${text} ago` : 'just now';
}

export function countdown(start, at = now()) {
  const left = start - at;
  if (left <= 0) return 'now';
  const d = Math.floor(left / 86400);
  const h = Math.floor((left % 86400) / 3600);
  const m = Math.floor((left % 3600) / 60);
  if (d) return `in ${d}d ${h}h`;
  if (h) return `in ${h}h ${m}m`;
  return `in ${Math.max(m, 1)}m`;
}

/** Online first, then most recently seen. */
export const byPresence = (a, b) => (b.last || 0) - (a.last || 0) || a.handle.localeCompare(b.handle);

const VERDICTS = {
  OK: 'Accepted', WRONG_ANSWER: 'Wrong answer', TIME_LIMIT_EXCEEDED: 'Time limit',
  MEMORY_LIMIT_EXCEEDED: 'Memory limit', RUNTIME_ERROR: 'Runtime error', COMPILATION_ERROR: 'Compile error',
  IDLENESS_LIMIT_EXCEEDED: 'Idleness limit', CHALLENGED: 'Hacked', TESTING: 'Running', PARTIAL: 'Partial',
};
export function verdict(sub) {
  if (!sub.verdict) return 'In queue';
  const label = VERDICTS[sub.verdict] ?? sub.verdict.toLowerCase().replaceAll('_', ' ');
  const failed = !['OK', 'TESTING', 'COMPILATION_ERROR', 'PARTIAL', 'CHALLENGED', 'SKIPPED'].includes(sub.verdict);
  return failed && Number.isInteger(sub.passedTestCount) ? `${label} on test ${sub.passedTestCount + 1}` : label;
}

export function calendarUrl(contest) {
  const stamp = (s) => new Date(s * 1000).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const q = new URLSearchParams({
    action: 'TEMPLATE', text: contest.name,
    dates: `${stamp(contest.start)}/${stamp(contest.start + contest.duration)}`,
    details: `https://codeforces.com/contest/${contest.id}`,
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}
