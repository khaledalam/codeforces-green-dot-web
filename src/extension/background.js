import { contests } from './shared/api.js';
import { cached, get, mergeSettingsHandles, presence, set, settings, watched } from './shared/store.js';
import { isOnline, now } from './shared/core.js';

const REMIND_BEFORE = 30 * 60;

// Tell the user when a starred friend goes from offline to online.
async function alertStarred(rows) {
  const before = await get('starredOnline', null);
  const current = rows.filter((r) => r.starred && r.online);
  await set('starredOnline', current.map((r) => r.key));
  if (!before || !(await settings()).alerts) return;
  for (const r of current.filter((x) => !before.includes(x.key)).slice(0, 5)) {
    await chrome.notifications.create(`friend-${r.handle}`, {
      type: 'basic', iconUrl: 'icons/128.png', title: `${r.handle} is online`, message: 'Your starred friend is on Codeforces.',
    });
  }
}

async function refreshBadge(force) {
  const { rows, error } = await watched(force);
  if (error) return; // keep the last known count
  const online = rows.filter((r) => r.online).length;
  await alertStarred(rows);
  await chrome.action.setBadgeBackgroundColor({ color: '#138a36' });
  await chrome.action.setBadgeTextColor({ color: '#ffffff' });
  await chrome.action.setBadgeText({ text: online ? String(online) : '' });
}

async function remind() {
  if (!(await settings()).reminders) return;
  const { value } = await cached('contests', 60 * 60 * 1000, contests);
  const sent = await get('reminded', []);
  for (const contest of value) {
    const left = contest.start - now();
    if (left <= 0 || left > REMIND_BEFORE || sent.includes(contest.id)) continue;
    sent.push(contest.id);
    await set('reminded', sent.slice(-50));
    await chrome.notifications.create(`contest-${contest.id}`, {
      type: 'basic', iconUrl: 'icons/128.png', title: contest.name,
      message: `Starts in ${Math.max(1, Math.round(left / 60))} minutes.`,
    });
  }
}

const tick = (force) => Promise.allSettled([refreshBadge(force), remind()]);

async function schedule() {
  if (!(await chrome.alarms.get('tick'))) await chrome.alarms.create('tick', { periodInMinutes: 5 });
}
chrome.runtime.onInstalled.addListener(() => { schedule(); tick(true); });
chrome.runtime.onStartup.addListener(() => { schedule(); tick(true); });
chrome.alarms.onAlarm.addListener(() => tick(true));

chrome.storage.onChanged.addListener((changes) => {
  const { oldValue, newValue } = changes.settings ?? {};
  if (newValue && String(oldValue?.handles) !== String(newValue.handles)) refreshBadge(false);
});

chrome.notifications.onClicked.addListener((id) => {
  const [, kind, target] = /^(contest|friend)-(.+)$/.exec(id);
  chrome.tabs.create({ url: `https://codeforces.com/${kind === 'contest' ? 'contest' : 'profile'}/${encodeURIComponent(target)}` });
  chrome.notifications.clear(id);
});

const actions = {
  async presence({ handles }) {
    if (!(await settings()).dots) return {};
    const { users } = await presence(handles.slice(0, 200));
    return Object.fromEntries(Object.entries(users).filter(([, u]) => isOnline(u.last)).map(([k, u]) => [k, u.last]));
  },
  addFriends: ({ handles }) => mergeSettingsHandles(handles),
};

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  const action = actions[message?.type];
  if (!action) return false;
  action(message).then(reply, () => reply(null));
  return true;
});
