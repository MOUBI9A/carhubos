# CarHub on the phone

One small app for iPhone and Android. It shows www.carhub.codes, so every update of the website is in the
app the same minute, in French, Arabic and English. The app adds what a website cannot do on a phone:

| What | Where |
|---|---|
| Lock with face, fingerprint or the code of the phone (off until the person turns it on in "My account") | `src/useLock.ts` |
| Contracts, invoices and Excel lists are handed to the phone: save, print, WhatsApp | `src/files.ts` |
| WhatsApp, calls, maps and emails open in their own app; only CarHub pages stay inside | `src/links.ts` |
| A clear screen without internet, and back by itself when the internet is back | `App.tsx` |
| Camera and photos for cars and papers, the back button of Android, pull down to refresh (iPhone) | `App.tsx` |
| Links to www.carhub.codes can open in the app | `app.json` |

`src/bridge.ts` is the small script that lets the page and the app talk. Only pages of carhub.codes are heard.
The website knows it is in the app with `window.CarHubApp` (`frontend/src/lib/phone-app.ts`).

## Work on it

```
cd mobile
npm ci
npm test && npm run typecheck
npx expo run:android      # needs the Android SDK and Java 17 or newer
npx expo run:ios          # needs Xcode
```

Two traps, both found on a real build:

- Android: do **not** ask for the `CAMERA` permission. The camera app of the phone takes the picture, and with the permission
  declared but not given, the page offers only files (and "take a photo" can stop the app).
- iPhone: a page that films a video needs the microphone text in `app.json`, or the app stops.

## Before it goes to the stores (not done yet)

1. Accounts: Apple (about 99 dollars each year) and Google Play (about 25 dollars once). Only the owner opens and pays them.
2. Alerts when the app is closed: need a free Firebase project (Android) and the Apple account (iPhone). The alerts of the
   website (`/sw.js`) do not work inside the app.
3. Links that open the app without a question: publish `/.well-known/assetlinks.json` and
   `/.well-known/apple-app-site-association` with the keys of the two accounts.
4. Apple can refuse an app that is only a website (rule 4.2). The lock, the files, the camera and the alerts are the answer; do point 2 first.
5. Paying a CarHub plan inside the app: read the rules of Apple (3.1.1, 3.1.3) before the plans are sold.
   The safe way is to show no price and no payment page in the app.
6. Pictures of the screens and the text of the store pages. `docs/store/` and `docs/mobile/` describe the old app; do not copy from them.
