// Everything stays on this device: chrome.storage in the extension, Preferences in the phone apps, localStorage on the web.
import { friends, userInfo } from './api.js';
import { isOnline, mergeHandles } from './core.js';
import { isNative, native } from './native.js';

const PREFIX = 'cfgd:'; // the website may share its origin with other pages

export const isExtension = Boolean(globalThis.chrome?.storage?.local);

export async function get(key, fallback) {
  if (isExtension) return (await chrome.storage.local.get(key))[key] ?? fallback;
  if (isNative) {
    const { value } = await native('Preferences', 'get', { key });
    return value == null ? fallback : JSON.parse(value);
  }
  try { return JSON.parse(localStorage.getItem(PREFIX + key)) ?? fallback; } catch { return fallback; }
}
export async function set(key, value) {
  if (isExtension) return chrome.storage.local.set({ [key]: value });
  if (isNative) return native('Preferences', 'set', { key, value: JSON.stringify(value) });
  localStorage.setItem(PREFIX + key, JSON.stringify(value));
}

export const DEFAULTS = { handles: [], apiKey: '', apiSecret: '', me: '', starred: [], blocked: [], hidden: [], dots: true, reminders: !isNative, alerts: true };
export const settings = async () => ({ ...DEFAULTS, ...(await get('settings', {})) });
export async function saveSettings(patch) {
  const next = { ...(await settings()), ...patch };
  await set('settings', next);
  return next;
}

/** Return a cached value while fresh. If a refresh fails, fall back to the old copy marked stale. */
export async function cached(key, ttl, load, force = false) {
  const hit = await get(`cache:${key}`, null);
  if (hit && !force && Date.now() - hit.at < ttl) return { ...hit, stale: false };
  try {
    const fresh = { at: Date.now(), value: await load() };
    await set(`cache:${key}`, fresh);
    return { ...fresh, stale: false };
  } catch (error) {
    if (hit) return { ...hit, stale: true, error: error.message };
    throw error;
  }
}

const PRESENCE_TTL = 3 * 60 * 1000;

/** Users keyed by lowercase handle, fetching only those not checked in the last few minutes. */
export async function presence(handles, force = false) {
  const all = await get('presence', {});
  const wanted = handles.filter((h) => force || Date.now() - (all[h.toLowerCase()]?.at ?? 0) > PRESENCE_TTL);
  let missing = [];
  let error = null;
  if (wanted.length) {
    try {
      const result = await userInfo(wanted);
      missing = result.missing;
      const latest = await get('presence', {});
      for (const [key, user] of Object.entries(result.users)) latest[key] = { ...user, at: Date.now() };
      for (const key of missing) latest[key] = { handle: key, missing: true, at: Date.now() };
      const kept = Object.entries(latest).sort((a, b) => b[1].at - a[1].at).slice(0, 1500);
      await set('presence', Object.fromEntries(kept));
      Object.assign(all, latest);
    } catch (e) { error = e.message; }
  }
  const users = {};
  for (const h of handles) {
    const user = all[h.toLowerCase()];
    if (user && !user.missing) users[h.toLowerCase()] = user;
  }
  return { users, missing, error };
}

/** Add handles to the watch list and report how many were new. */
export async function mergeSettingsHandles(added) {
  const { handles } = await settings();
  const next = mergeHandles(handles, added);
  if (next.length !== handles.length) await saveSettings({ handles: next });
  return { added: next.length - handles.length, total: next.length };
}

/** Everyone on the watch list with their current status, for the friends list, badge and alerts. */
export async function watched(force = false) {
  const s = await settings();
  const { users, error } = await presence(s.handles, force);
  let exact = new Set();
  if (s.apiKey && s.apiSecret) {
    // With a key, Codeforces says exactly which friends are online. Without it, rely on last seen.
    try {
      const { value, stale } = await cached('online', PRESENCE_TTL, () => friends({ key: s.apiKey, secret: s.apiSecret }, true), force);
      if (!stale) exact = new Set(value.map((h) => h.toLowerCase()));
    } catch { /* last seen still works */ }
  }
  const starred = new Set(s.starred.map((h) => h.toLowerCase()));
  const rows = s.handles.map((handle) => {
    const key = handle.toLowerCase();
    const user = users[key];
    return { key, handle: user?.handle ?? handle, user, rating: user?.rating, last: user?.last, starred: starred.has(key), online: exact.has(key) || isOnline(user?.last) };
  });
  return { rows, error };
}
