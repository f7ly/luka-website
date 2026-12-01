# LuKa — iPhone app

The LuKa app lives in this folder and is separate from the website: Cloudflare only
deploys `public/` and `src/worker/`, so nothing here changes lukahere.com.

It reads the same content as the website (`/api/public`), so anything published in
LuKa Studio shows up in the app too. Listener accounts, likes, playlists and release
alerts use `/api/app/*` on the same server (see `src/worker/app-api.js`).

## One-time server setup

Run `supabase/migrations/20261201000100_listener_app.sql` in the Supabase SQL editor.
Until then the app works without accounts (likes stay on the phone).

## Building

The app is built in the cloud with Expo (no Mac needed).

1. Make a free account at expo.dev.
2. In this folder: `npm install`, then `npx eas-cli@latest login` and `npx eas-cli@latest init`.
   `init` writes the project id into `app.json` (`extra.eas.projectId`), which also turns on release alerts.
3. Test build on your own iPhone: `npm run build:test` (needs an Apple Developer account).
4. App Store build: `npm run build:ios`, then `npx eas-cli@latest submit --platform ios`.

EAS signs the `.ipa` with your Apple Developer certificate during the build.

## Notes

- Songs uploaded as audio files play inside the app, in the background and on the lock screen.
  Songs that are only a YouTube / Spotify / Apple Music link open in that app, because playing
  them hidden inside another app is against their terms and App Review rejects it.
- Bundle id: `com.lukahere.app` (change in `app.json` before the first build if you want another).
