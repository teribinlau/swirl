# SWIRL desktop app

The site in `../public`, as an app for macOS, Windows and Linux (Electron). It runs the page from inside itself, so it
works offline and asks the network for nothing (its font comes with it). What it adds to a browser tab:

- **System audio on Windows.** "System audio" in the source chooser takes everything the computer plays, at once: no
  picker, no extra software. A Mac does not let an app do that; there the button is off and says how: play the sound
  into a virtual device such as [BlackHole](https://github.com/ExistentialAudio/BlackHole) and pick it under
  "Audio interface". On Linux, pick the monitor of your speakers there.
- **It keeps going.** The display does not sleep while SWIRL is open, and the picture keeps moving when the window is
  behind another one — on a second screen or a projector, for hours.
- **Present is full screen.** Esc leaves both. The menu has full screen too (F11, or ⌃⌘F on a Mac).
- The window comes back where it was, on the screen it was on if that screen is still there.

Everything else is the site as it is: the page knows it is in the app only through `window.swirlApp`
(`preload.js`), which tells it the platform and whether system audio works.

## Run, test, package

Needs Node 20 or later.

```bash
cd app
npm ci
npm start                 # the app, from source
```

```bash
npm test                  # starts the app with a fake microphone and checks it (Linux: xvfb-run -a npm test)
```

```bash
npm run dist:mac          # dist/SWIRL-<version>-mac-arm64.dmg and -mac-x64.dmg (on a Mac)
npm run dist:win          # dist/SWIRL-Setup-<version>-x64.exe and -arm64.exe (on Windows)
npm run dist:linux        # dist/SWIRL-<version>-linux-x86_64.AppImage
```

`npm run web` (part of every command above) copies `../public` into `www/` and swaps the Google-hosted font for the
bundled one (`scripts/web.js`, shared with the mobile app). Change the site in `public/`, never in `www/`.

The installers for every system are built by GitHub Actions (`.github/workflows/apps.yml`, with
`.github/scripts/draft-release.sh` deciding where they go):

- a pull request that touches the apps: a draft release called `app-preview` ("Preview build — do not publish"),
  for trying them
- a merge into `main` that touches them, or a manual run (Actions → Apps → Run workflow): the draft release
  `v<version>`, with the version from `package.json`. Check it on GitHub's Releases page and click Publish: that
  releases it and creates the tag. Once a version is published, later merges leave it alone
- a tag `v<version>` pushed by hand works too. (The tag that publishing a release creates starts the workflow
  again; it sees the release is out and builds nothing.)

For the next release, raise the version in all of these, and write what is new in `release-notes/<version>.md`, which
goes on the release page:

- `package.json` here and in `../mobile` (they must match): `npm version <version> --no-git-tag-version` in each folder
- `../mobile/android/app/build.gradle`: `versionName`, and `versionCode` one higher
- `../mobile/ios/App/App.xcodeproj/project.pbxproj`: `MARKETING_VERSION`, and `CURRENT_PROJECT_VERSION` one higher
  (each stands there twice)

## Opening an unsigned build

Without certificates the builds are not signed by a known developer (the Mac app is signed ad hoc), so each system
asks once:

- **macOS 15 and later**: open SWIRL; when it is blocked, go to System Settings → Privacy & Security, scroll down and
  click "Open Anyway" next to SWIRL. Earlier macOS: Control-click the app, choose Open, then Open.
- **Windows**: SmartScreen says "Windows protected your PC": click "More info", then "Run anyway".
- **Linux**: make the AppImage executable (`chmod +x SWIRL-*.AppImage`) and run it.

On first start the system asks whether SWIRL may use the microphone.

## Signing

Signing removes those warnings. The builds sign themselves when the certificates are in the environment
(`electron-builder.config.js`); in GitHub Actions they come from repository secrets:

| system  | needs | secrets |
|---------|-------|---------|
| macOS   | an Apple Developer Program membership: a "Developer ID Application" certificate (.p12), and an app-specific password for notarization | `MAC_CERTIFICATE` (the .p12, base64), `MAC_CERTIFICATE_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` |
| Windows | a code-signing certificate (.pfx) | `WIN_CERTIFICATE` (base64), `WIN_CERTIFICATE_PASSWORD` |

```bash
base64 -i certificate.p12 | pbcopy      # macOS: the certificate as a secret's value
```

With a certificate the Mac app is signed with the hardened runtime and `build/entitlements.mac.plist` (JIT, audio
input), and notarized when the Apple ID secrets are there too.

## Files

- `main.js` — the window, the page served from `www/` as `swirl://app/`, permissions (microphone and other audio
  inputs, MIDI; never a camera), system audio on Windows, the menu, sleep prevention
- `preload.js` — `window.swirlApp`, all the page learns about the app
- `electron-builder.config.js` — packaging and signing
- `build/` — icons (`icon.icns`, `icon.ico`, `icon.png`, made by `scripts/icons.py` from `icon-source.png`, a frame of
  the Vortex mode) and the Mac entitlements
- `scripts/web.js` — the copy of the site; `scripts/icons.py` — the icons of both apps
- `release-notes/` — what is new in each version, for the release page
- `test/smoke.js` — the smoke test (`SWIRL_EXE=<executable> node test/smoke.js` tests a packaged build)
