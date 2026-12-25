# Codeforces Green Dot

See which Codeforces friends are online, follow their submissions and recent blog activity, and check upcoming contests.

**Open it: https://khaledalam.net/codeforces-green-dot-web/**

- **Website and phone app**: a static site that can be installed from the browser.
- **Chrome extension**: the same app in a popup, plus an online count on the icon, green dots beside handles on codeforces.com, and contest reminders.
- **iOS and Android apps**: the same app in a native shell (`mobile`), with contest reminders.
- **Telegram channel bot** (not live yet): will post new Codeforces blog entries and contest reminders from a scheduled GitHub Action.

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
| `mobile` | iOS and Android projects |
| `src/extension` | Manifest V3 files, background worker and codeforces.com content script |

## Phone apps

`mobile` uses [Capacitor](https://capacitorjs.com) and needs Node 24 or later, plus Xcode or Android Studio.

```sh
cd mobile
npm install
npm run ios      # build, sync and open Xcode
npm run android  # build, sync and open Android Studio
```

## Telegram bot

`.github/workflows/telegram.yml` runs `scripts/telegram.mjs` about every 15 minutes. It does nothing visible until the repository secret `TELEGRAM_BOT_TOKEN` is set. The bot must be an admin of the channel. The channel defaults to `@cfgreendot`; set the repository variable `TELEGRAM_CHAT` to change it. Run the script locally without a token to preview messages.

## Constraints

- Codeforces allows one API call every two seconds. `src/shared/api.js` queues calls to respect that.
- "Online" means Codeforces reports the person was seen in the last 30 minutes. Codeforces can report this late.

Not affiliated with Codeforces.
