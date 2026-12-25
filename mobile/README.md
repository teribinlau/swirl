# SWIRL mobile app

The site in `../public`, as an app for Android and iOS (Capacitor). It runs the page from inside itself (offline,
with its font bundled), full screen, and keeps the screen on while it is open.

What a phone's web view can and cannot do:

| | Android | iOS / iPadOS |
|---|---|---|
| microphone | yes | yes |
| audio file | yes | yes |
| MIDI instrument | the web view has Web MIDI, so a USB instrument should work (not yet tried on a device) | no: WebKit has no Web MIDI |
| browser tab / system audio | no | no |
| saving a Handscroll as a picture | no: the web view can neither download nor share it (the page says so) | through the share sheet (not yet tried on a device) |

The page turns off what is not there by itself (the button says why), as it does in a browser that lacks it.

## Build

Needs Node 24 or later. Android: JDK 21 and the Android SDK (`ANDROID_HOME`). iOS: a Mac with Xcode.

```bash
cd mobile
npm ci
```

```bash
npm run android:debug     # android/app/build/outputs/apk/debug/app-debug.apk, installable for trying it
```

```bash
npm run ios:open          # opens the Xcode project: choose your team under Signing & Capabilities, then Run
```

`npm run sync` copies `../public` into `www/` (bundling the font, `../app/scripts/web.js`) and from there into both
native projects; every build command above starts with it. Change the site in `public/`, never in `www/` or the copies
inside `android/` and `ios/`.

Icons and launch screens: `npm run assets` makes every size from `assets/` (which `../app/scripts/icons.py` makes
from the same frame of the Vortex mode as the desktop icon).

## Android: an APK to download

A debug APK installs on any phone that allows apps from unknown sources (Android asks the first time), but not over an
older one from CI: each run there signs with a new debug key, so the old app has to be uninstalled first. For a release
APK, make a signing key once and keep it safe: every update has to be signed with the same key.

```bash
keytool -genkeypair -v -keystore swirl.jks -alias swirl -keyalg RSA -keysize 4096 -validity 10000
```

```bash
ANDROID_KEYSTORE_FILE=$PWD/swirl.jks ANDROID_KEYSTORE_PASSWORD=… ANDROID_KEY_ALIAS=swirl ANDROID_KEY_PASSWORD=… npm run android:release
```

In GitHub Actions the key comes from the secrets `ANDROID_KEYSTORE` (the .jks, base64), `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`; without them CI builds the debug APK.

## iOS

Apple installs apps only through the App Store, TestFlight, or a developer's own Xcode:

- **Your own iPhone**: `npm run ios:open`, sign in with your Apple ID in Xcode (a free account works, for 7 days at
  a time), choose your team, connect the phone and Run.
- **Other people**: an Apple Developer Program membership, then TestFlight or the App Store (Xcode: Product →
  Archive → Distribute).
- CI builds an unsigned `SWIRL-<version>-ios-unsigned.ipa`. It does not install as it is; sideloading tools that sign
  with your own Apple ID (such as AltStore or Sideloadly) accept it.

## Files

- `capacitor.config.json` — app id `de.ilililab.swirl`, black background, system bars hidden
- `android/` — the Android project: microphone permission (`app/src/main/AndroidManifest.xml`), screen kept on
  (`MainActivity.java`), release signing from the environment (`app/build.gradle`)
- `ios/` — the Xcode project: microphone usage text (`App/App/Info.plist`), screen kept on (`App/App/AppDelegate.swift`)
- `assets/` — icon and launch screen sources
