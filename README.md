# Codeforces Green Dot

See which Codeforces friends are online, follow their submissions and recent blog activity, and check upcoming contests.

**Open it: https://khaledalam.net/codeforces-green-dot-web/**

- **Website and phone app**: a static site that can be installed from the browser.
- **Chrome extension**: the same app in a popup, plus an online count on the icon, green dots beside handles on codeforces.com, and contest reminders.

There is no backend, account or database. Each browser calls the public Codeforces API directly and keeps its data locally.

## Develop

Needs Node 22 or later. There are no packages to install.

```sh
npm test        # unit tests
npm run dev     # build and serve http://localhost:4173
npm run build   # dist/web, dist/extension and the Web Store zip
```

To try the extension, open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and select `dist/extension`.

## Layout

| Path | Contents |
| --- | --- |
| `src/shared` | Interface, API client and storage used by both versions |
| `src/web` | Page shell, web app manifest and offline worker |
| `src/extension` | Manifest V3 files, background worker and codeforces.com content script |

## Constraints

- Codeforces allows one API call every two seconds. `src/shared/api.js` queues calls to respect that.
- "Online" means Codeforces reports the person was seen in the last 30 minutes. Codeforces can report this late.

Not affiliated with Codeforces.
