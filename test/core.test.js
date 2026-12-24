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
