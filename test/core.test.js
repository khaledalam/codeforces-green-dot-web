import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as core from '../src/shared/core.js';
import { contests, limits, signedQuery, userInfo } from '../src/shared/api.js';

limits.gap = 0;
const reply = (body) => ({ json: async () => body });

test('parses handles from lists and profile links', () => {
  assert.deepEqual(core.parseHandles('tourist, Tourist;@Benq\nhttps://codeforces.com/profile/Um_nik/ <b>'),
    { valid: ['tourist', 'Benq', 'Um_nik'], invalid: ['<b>'] });
});
test('merges without case-insensitive duplicates', () => {
  assert.deepEqual(core.mergeHandles(['A'], ['a', 'b', 'B']), ['A', 'b']);
});
test('online window, relative time and countdown', () => {
  assert.equal(core.isOnline(1000, 2800), true);
  assert.equal(core.isOnline(1000, 2801), false);
  assert.equal(core.isOnline(undefined, 5), false);
  assert.equal(core.ago(1000, 1030), 'just now');
  assert.equal(core.ago(0, 5), 'unknown');
  assert.equal(core.ago(1000, 1000 + 7200), '2 h ago');
  assert.equal(core.countdown(90000, 0), 'in 1d 1h');
  assert.equal(core.countdown(0, 1), 'now');
});
test('rank boundaries', () => {
  assert.deepEqual([null, 1199, 1200, 1400, 1600, 1900, 2100, 2400, 3000].map(core.rankClass),
    ['unrated', 'gray', 'green', 'cyan', 'blue', 'violet', 'orange', 'red', 'red legendary']);
});
test('verdict text', () => {
  assert.equal(core.verdict({ verdict: 'WRONG_ANSWER', passedTestCount: 2 }), 'Wrong answer on test 3');
  assert.equal(core.verdict({ verdict: 'OK', passedTestCount: 14 }), 'Accepted');
  assert.equal(core.verdict({}), 'In queue');
});
test('signature follows the documented scheme', async () => {
  const q = await signedQuery('user.friends', { onlyOnline: 'false' }, { key: 'xxx', secret: 'yyy' }, 100, '123456');
  const base = 'apiKey=xxx&onlyOnline=false&time=100';
  assert.equal(q, `${base}&apiSig=123456${createHash('sha512').update(`123456/user.friends?${base}#yyy`).digest('hex')}`);
});
test('drops unknown handles and maps renamed ones', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    const list = new URL(url).searchParams.get('handles').split(';');
    if (list.includes('nope')) return reply({ status: 'FAILED', comment: 'handles: User with handle nope not found' });
    return reply({ status: 'OK', result: list.map((h) => ({ handle: h === 'old' ? 'New' : h })) });
  });
  const { users, missing } = await userInfo(['old', 'nope', 'B']);
  assert.deepEqual(missing, ['nope']);
  assert.equal(users.old.handle, 'New');
  assert.equal(users.b.handle, 'B');
});
test('retries when rate limited', async (t) => {
  let n = 0;
  t.mock.method(globalThis, 'fetch', async () => (n++ ? reply({ status: 'OK', result: [] }) : reply({ status: 'FAILED', comment: 'Call limit exceeded' })));
  assert.deepEqual(await contests(), []);
  assert.equal(n, 2);
});
test('explains a rejected API key', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => reply({ status: 'FAILED', comment: 'apiKey: Incorrect API key;onlyOnline: You have to be authenticated' }));
  await assert.rejects(contests(), /did not accept that key/);
});
test('reports an outage clearly', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('network'); });
  await assert.rejects(contests(), /not responding/);
});
test('arranges friends with stars first', () => {
  const rows = [
    { handle: 'a', last: 1, rating: 3000, online: false, starred: false },
    { handle: 'b', last: 9, rating: 1000, online: true, starred: false },
    { handle: 'c', last: 0, rating: null, online: false, starred: true },
  ];
  const order = (o) => core.arrange(rows, o).map((r) => r.handle).join('');
  assert.equal(order(), 'cba');
  assert.equal(order({ sort: 'rating' }), 'cab');
  assert.equal(order({ onlineOnly: true }), 'b');
  assert.equal(order({ query: 'A' }), 'a');
});
const sub = (name, day, rating, verdict = 'OK', who) => ({ verdict, creationTimeSeconds: day * 86400 + 5, problem: { name, rating }, who });
test('summarises solved problems and streak', () => {
  const s = core.solvedStats([sub('A', 100, 800), sub('A', 99, 800), sub('B', 98, 1250), sub('C', 97, 900, 'WRONG_ANSWER'), sub('D', 50)], 101 * 86400);
  assert.equal(s.solved, 3);
  assert.equal(s.recent, 2);
  assert.equal(s.streak, 3);
  assert.deepEqual(s.buckets, [{ from: 800, count: 1 }, { from: 1200, count: 1 }]);
});
test('suggests problems friends solved', () => {
  const x = { handle: 'x' }, y = { handle: 'y' };
  const list = core.suggestions([sub('far', 1, 3000, 'OK', x), sub('near', 1, 1300, 'OK', x), sub('both', 1, 3500, 'OK', x), sub('both', 1, 3500, 'OK', y), sub('mine', 1, 800, 'OK', x), sub('no', 1, 800, 'WRONG_ANSWER', x)], ['mine'], 1200);
  assert.deepEqual(list.map((i) => i.problem.name), ['both', 'near', 'far']);
});
test('plans Telegram messages once', async () => {
  const { plan } = await import('../scripts/telegram.mjs');
  const blog = { id: 1, title: '<p>A &amp; B &lt;x&gt;</p>', authorHandle: 'me', creationTimeSeconds: 200 };
  const actions = [{ blogEntry: blog }, { blogEntry: blog }, { blogEntry: { ...blog, id: 2, creationTimeSeconds: 50 } }, { blogEntry: { ...blog, id: 3 }, comment: {} }];
  const contests = [{ id: 7, name: 'R', start: 1000 + 3600 }, { id: 8, name: 'S', start: 1000 + 80000 }, { id: 9, name: 'T', start: 10 }];
  const first = plan(actions, contests, { since: 100, sent: [] }, 1000);
  assert.deepEqual(first.map((m) => m.key), ['blog-1', 'hour-7', 'day-8']);
  assert.match(first[0].text, /<b>A &amp; B &lt;x&gt;<\/b>/);
  assert.equal(plan(actions, contests, { since: 100, sent: first.map((m) => m.key) }, 1000).length, 0);
});
test('activity leaves out blocked people, hidden items and buried posts', () => {
  const post = (id, authorHandle, rating = 0) => ({ blogEntry: { id, authorHandle, rating } });
  const comment = (id, commentatorHandle, under, rating = 0) => ({ ...under, comment: { id, commentatorHandle, rating } });
  const all = [post(1, 'Ann'), post(2, 'Bob'), comment(7, 'Ann', post(2, 'Bob')), comment(8, 'bob', post(1, 'Ann')), post(3, 'Cy', -10), comment(1, 'Cy', post(1, 'Ann', -50)), {}];
  const ids = (options) => core.allowedActions(all, options).map(core.actionId);
  assert.deepEqual(ids(), ['b1', 'b2', 'c7', 'c8', 'c1']);
  assert.deepEqual(ids({ blocked: ['BOB'] }), ['b1', 'c1']);
  assert.deepEqual(ids({ hidden: ['b1'] }), ['b2', 'c7', 'c8', 'c1']);
  assert.deepEqual(ids({ blocked: ['bob'], keep: 'c8' }), ['b1', 'c8', 'c1']);
});
test('report email carries the author and link', () => {
  const url = new URL(core.reportUrl('a@b.c', { kind: 'comment', who: 'Ann', url: 'https://x.y/1?#comment-2' }));
  assert.equal(url.pathname, 'a@b.c');
  assert.equal(url.searchParams.get('subject'), 'Report: comment by Ann');
  assert.match(url.searchParams.get('body'), /Author: Ann\r\nLink: https:\/\/x\.y\/1\?#comment-2\r\n/);
});
