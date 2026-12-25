import { contests, friends as fetchFriends, ratingHistory, recentActions, submissions } from './api.js';
import { ratingChart } from './charts.js';
import * as core from './core.js';
import { allowReminders, isNative, scheduleReminders } from './native.js';
import { cached, get, isExtension, mergeSettingsHandles, presence, saveSettings, set, settings, watched } from './store.js';

const CF = 'https://codeforces.com';
const SOCIAL = [
  ['Original post', `${CF}/blog/entry/49868`], ['X', 'https://x.com/CFGreenDot'], ['Facebook', 'https://www.facebook.com/CfGreenDot'],
  ['Instagram', 'https://www.instagram.com/cfgreendot'], ['Source code', 'https://github.com/khaledalam/codeforces-green-dot-web'],
];
const CONTACT = 'khaledalam.net@gmail.com';
const MINUTE = 60 * 1000;
const $ = (id) => document.getElementById(id);
const TABS = ['friends', 'activity', 'submissions', 'contests', 'profile', 'settings'];

/** Build DOM with text nodes only, so nothing from Codeforces is ever parsed as markup here. */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el[k] = v;
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}
const plain = (html) => new DOMParser().parseFromString((html ?? '').replace(/<(?:\/p|\/li|\/div|br)\b[^>]*>/gi, '$& '), 'text/html').body.textContent.trim().replace(/\s+/g, ' ');
const link = (href, text, cls = '') => h('a', { href, target: '_blank', rel: 'noopener', class: cls }, text);
const profile = (handle, user) => [
  link(`${CF}/profile/${encodeURIComponent(handle)}`, user?.handle ?? handle, `handle ${user ? core.rankClass(user.rating) : ''}`),
  core.isOnline(user?.last) && h('span', { class: 'dot', title: 'Online', role: 'img', ariaLabel: 'Online' }),
];
const warning = (text) => h('p', { class: 'warn', role: 'alert' }, text);
const empty = (...content) => h('div', { class: 'empty' }, ...content);
const loading = (id, text) => { if (!$(id).childElementCount) $(id).replaceChildren(empty(text)); };
const stale = (r) => r.stale && warning(`${r.error} Showing results from ${core.ago(r.at / 1000)}.`);

// Friends
let onlyFriends = false;

function friendRow({ handle, user, online, starred, key }) {
  const face = h('img', { alt: '', loading: 'lazy', referrerPolicy: 'no-referrer', src: user?.avatar?.replace(/^\/\//, 'https://') || 'icons/icon.svg' });
  return h('li', { class: 'person' },
    h('div', { class: 'face' }, face, online && h('span', { class: 'dot' })),
    h('div', { class: 'grow' },
      h('div', {}, link(`${CF}/profile/${encodeURIComponent(handle)}`, handle, `handle ${user ? core.rankClass(user.rating) : ''}`)),
      h('div', { class: 'meta' }, user ? `${online ? 'Online, seen' : 'Seen'} ${core.ago(user.last)} · ${user.rating ?? 'unrated'}` : 'Not checked yet')),
    h('button', { type: 'button', class: 'star', title: isExtension ? 'Pin to top and alert me when online' : 'Pin to top', ariaLabel: `Star ${handle}`, ariaPressed: String(starred), onclick: () => star(key, !starred) }, starred ? '★' : '☆'),
    h('button', { type: 'button', class: 'remove', ariaLabel: `Remove ${handle}`, onclick: () => remove(key, handle) }, 'Remove'));
}

const PAGE = 100;
let rows = [];
let limit = PAGE;

function drawFriends() {
  const shown = core.arrange(rows, { query: $('find').value, onlineOnly: $('online-only').checked, sort: $('sort').value });
  $('friends-count').replaceChildren(h('strong', {}, String(rows.filter((r) => r.online).length)), `of ${rows.length} online`);
  $('friends-tools').hidden = rows.length < 2;
  $('friends-list').querySelector('ul, .empty')?.remove();
  $('friends-list').querySelector('.more')?.remove();
  $('friends-list').append(shown.length ? h('ul', {}, shown.slice(0, limit).map(friendRow))
    : empty($('find').value ? 'No friend matches that.' : 'Nobody on your list is online right now.'));
  if (shown.length > limit) $('friends-list').append(h('button', { type: 'button', class: 'more', onclick: () => { limit += PAGE; drawFriends(); } }, `Show more (${shown.length - limit})`));
}

async function loadFriends(force) {
  const { handles } = await settings();
  if (!handles.length) {
    rows = [];
    $('friends-count').replaceChildren();
    $('friends-tools').hidden = true;
    $('friends-list').replaceChildren(empty('Add people to see who is online. Your list stays on this device.', h('br'),
      h('button', { type: 'button', onclick: () => add('tourist jiangly Benq Um_nik') }, 'Try it with four top-rated coders')));
    return;
  }
  loading('friends-list', 'Checking who is online…');
  const result = await watched(force);
  rows = result.rows;
  $('friends-list').replaceChildren(...(result.error ? [warning(result.error)] : []));
  drawFriends();
}

async function star(key, on) {
  const { starred } = await settings();
  await saveSettings({ starred: on ? core.mergeHandles(starred, [key]) : starred.filter((x) => x !== key) });
  rows.find((r) => r.key === key).starred = on;
  drawFriends();
}

async function add(text) {
  const note = $('add-note');
  const { valid, invalid } = core.parseHandles(text);
  if (!valid.length) { note.textContent = invalid.length ? `Not a valid handle: ${invalid.join(', ')}` : 'Type at least one handle.'; return; }
  note.textContent = 'Checking…';
  const { users, missing, error } = await presence(valid, true);
  if (error) { note.textContent = error; return; }
  const { added } = await mergeSettingsHandles(Object.values(users).map((u) => u.handle));
  $('handles').value = '';
  const problems = [...missing, ...invalid];
  note.textContent = `Added ${added}.${problems.length ? ` Not found: ${problems.join(', ')}` : ''}`;
  await loadFriends();
}

async function remove(key, handle) {
  const { handles, starred } = await settings();
  await saveSettings({ handles: handles.filter((x) => x.toLowerCase() !== key), starred: starred.filter((x) => x !== key) });
  $('add-note').textContent = `Removed ${handle}.`;
  await loadFriends();
}

// Activity
let notice = null; // the item just reported or blocked, replaced by a message until dismissed

async function hideItem(id) {
  const { hidden } = await settings();
  await saveSettings({ hidden: [...hidden.filter((x) => x !== id), id].slice(-500) });
}
async function unhideItem(id) { await saveSettings({ hidden: (await settings()).hidden.filter((x) => x !== id) }); }
async function block(who) { await saveSettings({ blocked: core.mergeHandles((await settings()).blocked, [who]) }); }
async function unblock(who) {
  await saveSettings({ blocked: (await settings()).blocked.filter((x) => x.toLowerCase() !== who.toLowerCase()) });
}

function noticeRow({ id, action, kind, who, url }, act) {
  const undo = h('button', { type: 'button', onclick: () => act(null, () => (action === 'block' ? unblock(who) : unhideItem(id))) }, 'Undo');
  const done = h('button', { type: 'button', onclick: () => act(null) }, 'Done');
  return h('li', { class: 'notice', role: 'status' }, action === 'block'
    ? [h('p', {}, `You blocked ${who}. Their posts and comments are hidden. You can unblock them in Settings.`), h('div', { class: 'row' }, undo, done)]
    : [h('p', {}, `This ${kind} by ${who} is now hidden. Send the report so we can look into it. You can also tell the Codeforces moderators on the original page.`),
      h('div', { class: 'row' }, h('a', { class: 'button primary', href: core.reportUrl(CONTACT, { kind, who, url }) }, 'Email the report'), link(url, 'Open on Codeforces', 'button'), undo, done)]);
}

function actionRow(item, users, act) {
  const { blogEntry: blog, comment } = item;
  const id = core.actionId(item);
  const who = core.actionAuthor(item);
  const kind = comment ? 'comment' : 'post';
  const url = `${CF}/blog/entry/${blog.id}${comment ? `?#comment-${comment.id}` : ''}`;
  if (notice?.id === id) return noticeRow(notice, act);
  const about = { id, kind, who, url };
  return h('li', {},
    h('div', {}, profile(who, users[who.toLowerCase()]), h('span', { class: 'meta' }, ` ${comment ? 'commented' : 'posted'} ${core.ago(item.timeSeconds)}`)),
    link(url, plain(blog.title)),
    comment && h('p', { class: 'quote' }, plain(comment.text)),
    h('div', { class: 'moderate' },
      h('button', { type: 'button', ariaLabel: `Report ${kind} by ${who}`, onclick: () => act({ ...about, action: 'report' }, () => hideItem(id)) }, 'Report'),
      h('button', { type: 'button', ariaLabel: `Block ${who}`, onclick: () => act({ ...about, action: 'block' }, () => block(who)) }, 'Block')));
}

async function loadActivity(force) {
  loading('activity', 'Loading recent posts and comments…');
  const result = await cached('actions', 2 * MINUTE, recentActions, force);
  const mine = new Set((await settings()).handles.map((x) => x.toLowerCase()));
  const author = core.actionAuthor;
  const actions = result.value.filter((i) => i.blogEntry);
  let latest = {};
  const act = async (next, change) => { await change?.(); notice = next; await draw(); };
  const draw = async (users = latest) => {
    latest = users;
    const { blocked, hidden } = await settings();
    const allowed = core.allowedActions(actions, { blocked, hidden, keep: notice?.id });
    const shown = onlyFriends ? allowed.filter((i) => mine.has(author(i).toLowerCase())) : allowed;
    const box = h('input', { type: 'checkbox', id: 'only-friends', checked: onlyFriends, onchange: (e) => { onlyFriends = e.target.checked; draw(); } });
    $('activity').replaceChildren(...[stale(result), h('label', { class: 'toggle' }, box, 'Only my friends'),
      shown.length ? h('ul', {}, shown.map((i) => actionRow(i, users, act))) : empty(onlyFriends ? 'None of your friends are in the latest 50 posts and comments.' : 'There is nothing to show right now.')].filter(Boolean));
  };
  await draw({});
  await draw((await presence([...new Set(actions.map(author))])).users); // adds rank colours and dots
}

// Submissions
const MAX_PEOPLE = 8;
let run = 0;
let unsolvedOnly = false;
const problemUrl = (p) => (p.contestId ? `${CF}/${p.contestId >= 100000 ? 'gym' : 'contest'}/${p.contestId}/problem/${encodeURIComponent(p.index)}` : `${CF}/problemset`);
const problemLink = (p) => link(problemUrl(p), `${p.contestId ?? ''}${p.index}. ${p.name}`);

async function loadSubmissions(force) {
  const mine = ++run;
  const { handles, me } = await settings();
  if (!handles.length) { $('submissions').replaceChildren(empty('Add friends first, then their latest submissions appear here.')); return; }
  loading('submissions', 'Loading submissions…');
  const { users } = await presence(handles);
  const people = Object.values(users).sort(core.byPresence).slice(0, MAX_PEOPLE);
  const found = new Map();
  let problem = null;
  let my = null;
  let left = people.length;
  const draw = () => {
    if (mine !== run) return;
    const list = [...found.values()].sort((a, b) => b.creationTimeSeconds - a.creationTimeSeconds);
    const box = h('input', { type: 'checkbox', id: 'unsolved', checked: unsolvedOnly, onchange: async (e) => { unsolvedOnly = e.target.checked; await mySolved(); draw(); } });
    let body;
    if (!unsolvedOnly) body = h('ul', {}, list.slice(0, 80).map(submissionRow));
    else if (!me) body = empty('Set your own handle in Profile first, so solved problems can be left out.');
    else if (!my) body = empty(problem ? 'Your solved problems could not be loaded.' : 'Checking what you have solved…');
    else {
      const picks = core.suggestions(list, my.names, my.rating);
      body = picks.length ? h('ul', {}, picks.map(suggestionRow)) : empty('You have solved everything your friends solved recently.');
    }
    const about = left ? `Loading ${left} more…` : `From the ${people.length} most recently seen.`;
    $('submissions').replaceChildren(...[problem && warning(problem), h('label', { class: 'toggle' }, box, 'Friends solved it, I have not'),
      h('p', { class: 'note', role: 'status' }, about), body].filter(Boolean));
  };
  const mySolved = async () => {
    if (!unsolvedOnly || !me || my) return;
    draw();
    try { my = await profileData(me); } catch (e) { problem = e.message; }
  };
  for (const person of people) {
    try {
      const r = await cached(`subs:${person.handle.toLowerCase()}`, 5 * MINUTE, () => submissions(person.handle), force);
      for (const x of r.value) found.set(x.id, { ...x, who: person });
      if (r.stale) problem = r.error;
    } catch (e) { problem = e.message; }
    if (mine !== run) return;
    left--;
    draw();
  }
  await mySolved();
  draw();
}
function submissionRow(s) {
  const cost = Number.isFinite(s.ms) && s.verdict !== 'COMPILATION_ERROR' ? ` · ${s.ms} ms · ${Math.round(s.bytes / 1024 / 1024)} MB` : '';
  return h('li', {},
    h('div', {}, profile(s.who.handle, s.who), h('span', { class: 'meta' }, ` ${core.ago(s.creationTimeSeconds)}`)),
    problemLink(s.problem),
    h('div', { class: 'meta' }, h('span', { class: s.verdict === 'OK' ? 'good' : s.verdict && s.verdict !== 'TESTING' ? 'bad' : '' }, core.verdict(s)), ` · ${s.programmingLanguage}${cost}`));
}
function suggestionRow({ problem, by }) {
  return h('li', {}, problemLink(problem),
    h('div', { class: 'meta' }, `${problem.rating ? `Difficulty ${problem.rating}` : 'Not rated yet'} · solved by `, by.flatMap((u, i) => [i > 0 && ', ', ...profile(u.handle, u)])));
}

// Profile
async function profileData(handle) {
  const { users, missing, error } = await presence([handle]);
  const user = users[handle.toLowerCase()];
  if (!user) throw new Error(missing.length ? `Codeforces has no user called ${handle}.` : error ?? 'Could not load that profile.');
  const { value } = await cached(`stats:${user.handle.toLowerCase()}`, 30 * MINUTE, async () => core.solvedStats(await submissions(user.handle, 10000)));
  return { ...user, ...value };
}

const FIGURES = [
  ['Rating', (p) => p.rating ?? 'Unrated'], ['Highest rating', (p) => p.maxRating ?? 'Unrated'], ['Problems solved', (p) => p.solved],
  ['Solved in 30 days', (p) => p.recent], ['Day streak', (p) => p.streak], ['Friend of', (p) => p.fans], ['Contribution', (p) => p.contribution ?? 0],
  ['Joined', (p) => (p.joined ? new Date(p.joined * 1000).getFullYear() : '')],
];
const display = (v) => (typeof v === 'number' && v > 9999 ? v.toLocaleString() : String(v));

function difficulty(buckets) {
  const max = Math.max(...buckets.map((b) => b.count));
  return h('div', {}, h('h2', {}, 'Solved by difficulty'), h('div', { class: 'bars' }, buckets.flatMap((b) => {
    const bar = h('span', { class: 'bar' });
    bar.style.width = `${Math.max(1, (b.count / max) * 100)}%`;
    return [h('span', { class: 'meta' }, `${b.from}–${b.from + 199}`), h('span', { class: 'track' }, bar, h('span', {}, String(b.count)))];
  })));
}

let compareWith = '';
async function loadProfile() {
  const { me } = await settings();
  const input = (id, value, placeholder) => h('input', { id, value, placeholder, autocomplete: 'off', autocapitalize: 'none', spellcheck: false });
  const mine = input('me', me, 'Your handle');
  const other = input('compare', compareWith, 'Optional');
  const note = h('p', { class: 'note', role: 'status' });
  const form = h('form', { class: 'pair', onsubmit: async (e) => {
    e.preventDefault();
    const names = [mine.value, other.value].map((v) => core.parseHandles(v).valid[0] ?? '');
    if (!names[0]) { note.textContent = 'Enter your Codeforces handle.'; return; }
    await saveSettings({ me: names[0] });
    compareWith = names[1];
    await load('profile');
  } }, h('div', {}, h('label', { htmlFor: 'me' }, 'Your handle'), mine), h('div', {}, h('label', { htmlFor: 'compare' }, 'Compare with'), other), h('button', { class: 'primary' }, 'Show'));
  $('profile').replaceChildren(form, note);
  if (!me) { note.textContent = 'See your rating history, solved problems and streak.'; return; }
  note.textContent = 'Loading profile…';
  try {
    const people = [await profileData(me)];
    if (compareWith) people.push(await profileData(compareWith));
    const history = (await cached(`rating:${people[0].handle.toLowerCase()}`, 30 * MINUTE, () => ratingHistory(people[0].handle))).value;
    note.textContent = '';
    const table = h('table', { class: 'figures' },
      h('thead', {}, h('tr', {}, h('td', {}), people.map((p) => h('th', { scope: 'col' }, profile(p.handle, p))))),
      h('tbody', {}, FIGURES.map(([name, value]) => h('tr', {}, h('th', { scope: 'row' }, name), people.map((p) => h('td', {}, display(value(p))))))));
    $('profile').append(table);
    if (history.length) {
      $('profile').append(h('h2', {}, `${people[0].handle}’s rating`), ratingChart(history),
        h('details', {}, h('summary', {}, 'All contests'), h('table', { class: 'figures' }, h('tbody', {}, [...history].reverse().map((r) => h('tr', {},
          h('th', { scope: 'row' }, r.contest), h('td', {}, `${r.rating} (${r.rating >= r.old ? '+' : '−'}${Math.abs(r.rating - r.old)})`)))))));
    }
    if (people[0].buckets.length) $('profile').append(difficulty(people[0].buckets));
  } catch (error) { note.textContent = ''; $('profile').append(warning(error.message)); }
}

// Contests
async function loadContests(force) {
  loading('contests', 'Loading contests…');
  const result = await cached('contests', 60 * MINUTE, contests, force);
  const list = result.value.filter((c) => c.start + c.duration > core.now());
  if (isNative && (await settings()).reminders) scheduleReminders(list).catch(() => {});
  const when = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const row = (c, i) => {
    const live = c.start <= core.now();
    return h('li', {},
      h('div', { class: i ? 'good' : 'next' }, live ? 'Running now' : `Starts ${core.countdown(c.start)}`),
      link(live ? `${CF}/contest/${c.id}` : `${CF}/contests`, c.name),
      h('div', { class: 'meta' }, `${when.format(c.start * 1000)} · ${+(c.duration / 3600).toFixed(1)} h `, !live && link(core.calendarUrl(c), 'Add to calendar')));
  };
  $('contests').replaceChildren(...[stale(result), list.length ? h('ul', {}, list.map(row)) : empty('No contests are scheduled right now.')].filter(Boolean));
}

// Settings
async function loadSettings() {
  const s = await settings();
  const note = h('p', { class: 'note', role: 'status' });
  const key = h('input', { id: 'api-key', autocomplete: 'off', value: s.apiKey });
  const secret = h('input', { id: 'api-secret', type: 'password', autocomplete: 'off', value: s.apiSecret });
  const submit = h('button', { class: 'primary' }, 'Import friends');
  const importForm = h('form', { onsubmit: async (e) => {
    e.preventDefault();
    const auth = { key: key.value.trim(), secret: secret.value.trim() };
    if (!auth.key || !auth.secret) { note.textContent = 'Enter both the key and the secret.'; return; }
    submit.disabled = true;
    note.textContent = 'Importing…';
    try {
      const { added, total } = await mergeSettingsHandles(await fetchFriends(auth));
      await saveSettings({ apiKey: auth.key, apiSecret: auth.secret });
      note.textContent = `Imported ${added} new. You now follow ${total}.`;
      await loadFriends();
    } catch (error) { note.textContent = error.message; }
    submit.disabled = false;
  } },
  h('h2', {}, 'Import your Codeforces friends'),
  h('p', { class: 'note' }, 'Create a key in ', link(`${CF}/settings/api`, 'Codeforces API settings'), '. It is saved only on this device and is used to sign requests to Codeforces.'),
  h('label', { htmlFor: 'api-key' }, 'Key'), key, h('label', { htmlFor: 'api-secret' }, 'Secret'), secret,
  h('div', { class: 'row' }, submit, h('button', { type: 'button', onclick: async () => {
    await saveSettings({ apiKey: '', apiSecret: '' }); key.value = secret.value = ''; note.textContent = 'Key removed from this device.';
  } }, 'Forget key')), note);

  const toggle = (name, text) => h('label', { class: 'toggle' }, h('input', { type: 'checkbox', id: `set-${name}`, checked: s[name], onchange: (e) => saveSettings({ [name]: e.target.checked }) }), text);
  const nativeReminders = (on) => {
    const box = h('input', { type: 'checkbox', id: 'set-reminders', checked: on, onchange: async () => {
      const allowed = box.checked && await allowReminders();
      if (box.checked && !allowed) { box.checked = false; hint.textContent = 'Allow notifications for this app in your phone settings first.'; return; }
      await saveSettings({ reminders: box.checked });
      await scheduleReminders(box.checked ? (await cached('contests', 60 * MINUTE, contests)).value : []);
      hint.textContent = box.checked ? 'Open the app now and then so newly announced contests are included.' : '';
    } });
    const hint = h('p', { class: 'note', role: 'status' });
    return h('div', {}, h('label', { class: 'toggle' }, box, 'Remind me 30 minutes before a contest'), hint);
  };
  const copy = h('button', { type: 'button', onclick: async () => {
    try { await navigator.clipboard.writeText((await settings()).handles.join(', ')); copy.textContent = 'Copied'; } catch { copy.textContent = 'Copy failed'; }
  } }, 'Copy my list');
  const undoRow = (text, label, change) => h('li', { class: 'person' }, h('div', { class: 'grow' }, text),
    h('button', { type: 'button', ariaLabel: label, onclick: async () => { await change(); notice = null; await loadSettings(); } }, label.split(' ')[0]));
  const moderation = h('div', {}, h('h2', {}, 'Blocked and hidden'),
    s.blocked.length || s.hidden.length
      ? h('ul', {}, s.blocked.map((who) => undoRow(who, `Unblock ${who}`, () => unblock(who))),
        s.hidden.length > 0 && undoRow(`${s.hidden.length} reported ${s.hidden.length === 1 ? 'item' : 'items'} hidden`, 'Show reported items', () => saveSettings({ hidden: [] })))
      : h('p', { class: 'note' }, 'Use Report or Block under any post or comment in Activity. People you block are listed here.'),
    h('p', { class: 'note' }, 'Questions or concerns about content: ', h('a', { href: `mailto:${CONTACT}` }, CONTACT)));
  $('settings').replaceChildren(...[
    importForm,
    moderation,
    isExtension && h('div', {}, h('h2', {}, 'Extension'), toggle('dots', 'Show green dots on codeforces.com'), toggle('alerts', 'Alert me when a starred friend comes online'), toggle('reminders', 'Remind me 30 minutes before a contest')),
    isNative && h('div', {}, h('h2', {}, 'Notifications'), nativeReminders(s.reminders)),
    h('div', {}, h('h2', {}, 'Use it on another device'), h('p', { class: 'note' }, 'Copy your list, then paste it into the add box on the other device.'), h('div', { class: 'row' }, copy)),
    h('div', {}, h('h2', {}, 'About'), h('p', { class: 'note' }, 'Someone counts as online if Codeforces saw them in the last 30 minutes. Codeforces can be slow to update this. If you import with an API key, Codeforces confirms who is online. Made by ', link('https://khaledalam.net', 'Khaled Alam'), ' (', link(`${CF}/profile/Ninjo`, 'Ninjo'), '). Not affiliated with Codeforces. ', link('privacy.html', 'Privacy')),
      h('p', { class: 'row' }, SOCIAL.map(([name, url]) => link(url, name)))),
  ].filter(Boolean));
}

// Shell
const loaders = { friends: loadFriends, activity: loadActivity, submissions: loadSubmissions, contests: loadContests, profile: loadProfile, settings: loadSettings };
const wide = matchMedia('(min-width: 900px)');

async function load(tab, force = false) {
  try { await loaders[tab](force); } catch (error) {
    $(tab === 'friends' ? 'friends-list' : tab).replaceChildren(warning(error.message),
      h('button', { type: 'button', onclick: () => load(tab, true) }, 'Try again'));
  }
}
const visible = () => {
  const tab = document.body.dataset.tab;
  if (!wide.matches) return [tab];
  return ['friends', tab === 'friends' ? 'activity' : tab];
};
const loadVisible = (force) => Promise.all(visible().map((t) => load(t, force)));

function show(tab) {
  document.body.dataset.tab = tab;
  for (const b of document.querySelectorAll('nav button')) b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  set('tab', tab);
  return load(tab === 'friends' && wide.matches ? 'activity' : tab);
}

document.querySelector('nav').addEventListener('click', (e) => { const tab = e.target.dataset.tab; if (tab) show(tab); });
$('add').addEventListener('submit', (e) => { e.preventDefault(); add($('handles').value); });
for (const id of ['find', 'online-only', 'sort']) $(id).addEventListener('input', () => { limit = PAGE; drawFriends(); if (id === 'sort') set('sort', $('sort').value); });
$('refresh').addEventListener('click', async (e) => {
  e.target.disabled = true;
  await loadVisible(true);
  e.target.disabled = false;
});
wide.addEventListener('change', () => loadVisible());
setInterval(() => { if (!document.hidden && !['settings', 'profile'].includes(document.body.dataset.tab)) loadVisible(); }, 3 * MINUTE + 5000);

$('sort').value = await get('sort', 'seen');
const wanted = location.hash.slice(1);
show(TABS.includes(wanted) ? wanted : 'friends');
if (wide.matches || document.body.dataset.tab !== 'friends') load('friends');
