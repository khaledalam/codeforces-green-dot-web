// Codeforces API client. Calls go straight from the user's browser to codeforces.com.
const BASE = 'https://codeforces.com/api/';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Codeforces allows one call every two seconds. The Web Lock is shared by the popup,
// background worker and open tabs, so together they stay inside that limit.
export const limits = { gap: 2100 };

function slot(task) {
  return new Promise((resolve, reject) => {
    navigator.locks.request('codeforces-api', async () => {
      const gap = wait(limits.gap);
      await task().then(resolve, reject);
      await gap;
    }).catch(reject);
  });
}

export class ApiError extends Error {}

async function sha512(text) {
  const bytes = await crypto.subtle.digest('SHA-512', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function signedQuery(method, params, { key, secret }, time, rand) {
  const all = { ...params, apiKey: key, time: String(time) };
  const query = Object.keys(all).sort().map((k) => `${k}=${all[k]}`).join('&');
  return `${query}&apiSig=${rand}${await sha512(`${rand}/${method}?${query}#${secret}`)}`;
}

async function request(method, params, auth) {
  let query = new URLSearchParams(params).toString();
  if (auth) {
    const rand = Array.from(crypto.getRandomValues(new Uint8Array(3)), (b) => b.toString(16).padStart(2, '0')).join('');
    query = await signedQuery(method, params, auth, Math.floor(Date.now() / 1000), rand);
  }
  let body;
  try {
    const res = await fetch(`${BASE}${method}?${query}`, { signal: AbortSignal.timeout(20000), credentials: 'omit' });
    body = await res.json(); // failures also come back as JSON, with HTTP 400
  } catch {
    throw new ApiError('Codeforces is not responding. Try again in a minute.');
  }
  if (/apiKey|apiSig|signature/i.test(body.comment ?? '')) throw new ApiError('Codeforces did not accept that key and secret. Check both and try again.');
  if (body.status !== 'OK') throw new ApiError(body.comment || 'Codeforces rejected the request.');
  return body.result;
}

export async function call(method, params = {}, auth = null) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await slot(() => request(method, params, auth));
    } catch (error) {
      if (attempt >= 2 || !/limit exceeded/i.test(error.message)) throw error;
    }
  }
}

const slim = (u) => ({
  handle: u.handle, rating: u.rating ?? null, rank: u.rank ?? 'unrated', last: u.lastOnlineTimeSeconds, avatar: u.avatar,
  maxRating: u.maxRating ?? null, fans: u.friendOfCount ?? 0, contribution: u.contribution ?? 0, joined: u.registrationTimeSeconds,
});

const BATCH = 450; // keeps the request URL to a safe length

/** Look up users. One unknown handle fails a whole Codeforces call, so drop it and retry. */
export async function userInfo(handles) {
  const users = {};
  const missing = [];
  for (let i = 0; i < handles.length; i += BATCH) {
    let batch = handles.slice(i, i + BATCH);
    while (batch.length) {
      try {
        const found = await call('user.info', { handles: batch.join(';') });
        // Results follow request order, which matters when someone has renamed their account.
        found.forEach((u, n) => {
          const asked = found.length === batch.length ? batch[n] : u.handle;
          users[asked.toLowerCase()] = slim(u);
        });
        break;
      } catch (error) {
        const bad = /User with handle (\S+) not found/i.exec(error.message)?.[1]?.toLowerCase();
        const rest = batch.filter((h) => h.toLowerCase() !== bad);
        if (!bad || rest.length === batch.length) throw error;
        missing.push(bad);
        batch = rest;
      }
    }
  }
  return { users, missing };
}

export const friends = (auth, onlyOnline = false) => call('user.friends', { onlyOnline: String(onlyOnline) }, auth);
export const recentActions = () => call('recentActions', { maxCount: '50' });

const slimSubmission = (s) => ({
  id: s.id, creationTimeSeconds: s.creationTimeSeconds, verdict: s.verdict, passedTestCount: s.passedTestCount,
  programmingLanguage: s.programmingLanguage, ms: s.timeConsumedMillis, bytes: s.memoryConsumedBytes,
  problem: { contestId: s.problem.contestId, index: s.problem.index, name: s.problem.name, rating: s.problem.rating },
});
export const submissions = async (handle, count = 20) =>
  (await call('user.status', { handle, from: '1', count: String(count) })).map(slimSubmission);
export const ratingHistory = async (handle) =>
  (await call('user.rating', { handle })).map((r) => ({ contest: r.contestName, time: r.ratingUpdateTimeSeconds, old: r.oldRating, rating: r.newRating }));

export async function contests() {
  const list = await call('contest.list', { gym: 'false' });
  return list
    .filter((c) => c.phase !== 'FINISHED' && c.startTimeSeconds)
    .map((c) => ({ id: c.id, name: c.name, start: c.startTimeSeconds, duration: c.durationSeconds }))
    .sort((a, b) => a.start - b.start);
}
