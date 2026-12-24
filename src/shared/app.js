import { contests, friends as fetchFriends, recentActions, submissions } from './api.js';
import * as core from './core.js';
import { cached, isExtension, mergeSettingsHandles, presence, saveSettings, set, settings } from './store.js';

const CF = 'https://codeforces.com';
const MINUTE = 60 * 1000;
const $ = (id) => document.getElementById(id);
const TABS = ['friends', 'activity', 'submissions', 'contests', 'settings'];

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

function friendRow(handle, user) {
  const online = core.isOnline(user?.last);
  const face = h('img', { alt: '', loading: 'lazy', referrerPolicy: 'no-referrer', src: user?.avatar?.replace(/^\/\//, 'https://') || 'icons/icon.svg' });
  return h('li', { class: 'person' },
    h('div', { class: 'face' }, face, online && h('span', { class: 'dot' })),
    h('div', { class: 'grow' },
      h('div', {}, link(`${CF}/profile/${encodeURIComponent(user?.handle ?? handle)}`, user?.handle ?? handle, `handle ${user ? core.rankClass(user.rating) : ''}`)),
      h('div', { class: 'meta' }, user ? `${online ? 'Online, seen' : 'Seen'} ${core.ago(user.last)} · ${user.rating ?? 'unrated'}` : 'Not checked yet')),
    h('button', { type: 'button', class: 'remove', ariaLabel: `Remove ${handle}`, onclick: () => remove(handle) }, 'Remove'));
}

async function loadFriends(force) {
  const { handles } = await settings();
  if (!handles.length) {
    $('friends-count').replaceChildren();
    $('friends-list').replaceChildren(empty('Add people to see who is online. Your list stays on this device.', h('br'),
      h('button', { type: 'button', onclick: () => add('tourist jiangly Benq Um_nik') }, 'Try it with four top-rated coders')));
    return;
  }
  loading('friends-list', 'Checking who is online…');
  const { users, error } = await presence(handles, force);
  const rows = handles.map((handle) => ({ handle, user: users[handle.toLowerCase()] }))
    .sort((a, b) => core.byPresence({ handle: a.handle, last: a.user?.last }, { handle: b.handle, last: b.user?.last }));
  const online = rows.filter((r) => core.isOnline(r.user?.last)).length;
  $('friends-count').replaceChildren(h('strong', {}, String(online)), `of ${handles.length} online`);
  $('friends-list').replaceChildren(...[error && warning(error), h('ul', {}, rows.map((r) => friendRow(r.handle, r.user)))].filter(Boolean));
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

async function remove(handle) {
  const { handles } = await settings();
  await saveSettings({ handles: handles.filter((x) => x !== handle) });
  $('add-note').textContent = `Removed ${handle}.`;
  await loadFriends();
}

// Activity
function actionRow(item, users) {
  const { blogEntry: blog, comment } = item;
  const who = comment?.commentatorHandle ?? blog.authorHandle;
  const url = `${CF}/blog/entry/${blog.id}${comment ? `?#comment-${comment.id}` : ''}`;
  return h('li', {},
    h('div', {}, profile(who, users[who.toLowerCase()]), h('span', { class: 'meta' }, ` ${comment ? 'commented' : 'posted'} ${core.ago(item.timeSeconds)}`)),
    link(url, plain(blog.title)),
    comment && h('p', { class: 'quote' }, plain(comment.text)));
}

async function loadActivity(force) {
  loading('activity', 'Loading recent posts and comments…');
  const result = await cached('actions', 2 * MINUTE, recentActions, force);
  const mine = new Set((await settings()).handles.map((x) => x.toLowerCase()));
  const author = (i) => i.comment?.commentatorHandle ?? i.blogEntry.authorHandle;
  const actions = result.value.filter((i) => i.blogEntry);
  const draw = (users) => {
    const shown = onlyFriends ? actions.filter((i) => mine.has(author(i).toLowerCase())) : actions;
    const box = h('input', { type: 'checkbox', id: 'only-friends', checked: onlyFriends, onchange: (e) => { onlyFriends = e.target.checked; draw(users); } });
    $('activity').replaceChildren(...[stale(result), h('label', { class: 'toggle' }, box, 'Only my friends'),
      shown.length ? h('ul', {}, shown.map((i) => actionRow(i, users))) : empty('None of your friends are in the latest 50 posts and comments.')].filter(Boolean));
  };
  draw({});
  draw((await presence([...new Set(actions.map(author))])).users); // adds rank colours and dots
}

// Submissions
const MAX_PEOPLE = 8;
let run = 0;
async function loadSubmissions(force) {
  const mine = ++run;
  const { handles } = await settings();
  if (!handles.length) { $('submissions').replaceChildren(empty('Add friends first, then their latest submissions appear here.')); return; }
  loading('submissions', 'Loading submissions…');
  const { users } = await presence(handles);
  const people = Object.values(users).sort(core.byPresence).slice(0, MAX_PEOPLE);
  const found = new Map();
  let problem = null;
  for (const [n, person] of people.entries()) {
    try {
      const r = await cached(`subs:${person.handle.toLowerCase()}`, 5 * MINUTE, () => submissions(person.handle), force);
      for (const s of r.value) found.set(s.id, { ...s, who: person });
      if (r.stale) problem = r.error;
    } catch (e) { problem = e.message; }
    if (mine !== run) return;
    const list = [...found.values()].sort((a, b) => b.creationTimeSeconds - a.creationTimeSeconds);
    const left = people.length - n - 1;
    const about = left ? `Loading ${left} more…` : `Latest from the ${people.length} most recently seen.`;
    $('submissions').replaceChildren(...[problem && warning(problem), h('p', { class: 'note', role: 'status' }, about), h('ul', {}, list.map(submissionRow))].filter(Boolean));
  }
}
function submissionRow(s) {
  const p = s.problem;
  const area = p.contestId >= 100000 ? 'gym' : 'contest';
  const url = p.contestId ? `${CF}/${area}/${p.contestId}/problem/${encodeURIComponent(p.index)}` : `${CF}/problemset`;
  return h('li', {},
    h('div', {}, profile(s.who.handle, s.who), h('span', { class: 'meta' }, ` ${core.ago(s.creationTimeSeconds)}`)),
    link(url, `${p.contestId ?? ''}${p.index}. ${p.name}`),
    h('div', { class: 'meta' }, h('span', { class: s.verdict === 'OK' ? 'good' : s.verdict && s.verdict !== 'TESTING' ? 'bad' : '' }, core.verdict(s)), ` · ${s.programmingLanguage}`));
}

// Contests
async function loadContests(force) {
  loading('contests', 'Loading contests…');
  const result = await cached('contests', 60 * MINUTE, contests, force);
  const list = result.value.filter((c) => c.start + c.duration > core.now());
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
  const copy = h('button', { type: 'button', onclick: async () => {
    try { await navigator.clipboard.writeText((await settings()).handles.join(', ')); copy.textContent = 'Copied'; } catch { copy.textContent = 'Copy failed'; }
  } }, 'Copy my list');
  $('settings').replaceChildren(...[
    importForm,
    isExtension && h('div', {}, h('h2', {}, 'Extension'), toggle('dots', 'Show green dots on codeforces.com'), toggle('reminders', 'Remind me 30 minutes before a contest')),
    h('div', {}, h('h2', {}, 'Use it on another device'), h('p', { class: 'note' }, 'Copy your list, then paste it into the add box on the other device.'), h('div', { class: 'row' }, copy)),
    h('div', {}, h('h2', {}, 'About'), h('p', { class: 'note' }, 'Someone counts as online if Codeforces saw them in the last 30 minutes. Codeforces can be slow to update this. Made by ', link('https://khaledalam.net', 'Khaled Alam'), ' (', link(`${CF}/profile/Ninjo`, 'Ninjo'), '). Not affiliated with Codeforces. ', link('privacy.html', 'Privacy'))),
  ].filter(Boolean));
}

// Shell
const loaders = { friends: loadFriends, activity: loadActivity, submissions: loadSubmissions, contests: loadContests, settings: loadSettings };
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
$('refresh').addEventListener('click', async (e) => {
  e.target.disabled = true;
  await loadVisible(true);
  e.target.disabled = false;
});
wide.addEventListener('change', () => loadVisible());
setInterval(() => { if (!document.hidden && document.body.dataset.tab !== 'settings') loadVisible(); }, 3 * MINUTE + 5000);

const wanted = location.hash.slice(1);
show(TABS.includes(wanted) ? wanted : 'friends');
if (wide.matches || document.body.dataset.tab !== 'friends') load('friends');
