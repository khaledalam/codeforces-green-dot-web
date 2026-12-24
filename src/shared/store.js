// Everything stays on this device: chrome.storage in the extension, localStorage on the web.
import { userInfo } from './api.js';
import { mergeHandles } from './core.js';

const PREFIX = 'cfgd:'; // the website may share its origin with other pages

export const isExtension = Boolean(globalThis.chrome?.storage?.local);

export async function get(key, fallback) {
  if (isExtension) return (await chrome.storage.local.get(key))[key] ?? fallback;
  try { return JSON.parse(localStorage.getItem(PREFIX + key)) ?? fallback; } catch { return fallback; }
}
export async function set(key, value) {
  if (isExtension) return chrome.storage.local.set({ [key]: value });
  localStorage.setItem(PREFIX + key, JSON.stringify(value));
}

export const DEFAULTS = { handles: [], apiKey: '', apiSecret: '', dots: true, reminders: true };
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
