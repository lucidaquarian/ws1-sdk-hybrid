# Changelog

All notable changes to this package are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [1.0.1] - 2026-12-06

### Changed

- The package is now published as `@lucidaquarian/ws1-sdk-hybrid`, which is also the Cordova plugin id. `ws1-sdk-hybrid` is deprecated. To move an app:
  - **Capacitor:** `npm uninstall ws1-sdk-hybrid`, `npm install @lucidaquarian/ws1-sdk-hybrid`, change the imports, then `npx cap sync`. The hook moves the `node_modules/ws1-sdk-hybrid/` paths it wrote in `android/app/build.gradle` and the Podfile to the new name.
  - **Cordova:** `cordova plugin remove ws1-sdk-hybrid`, then `cordova plugin add @lucidaquarian/ws1-sdk-hybrid`.
- The Capacitor iOS package is named `LucidaquarianWs1SdkHybrid`, as the Capacitor CLI derives it from the npm name.
- Events kept for a listener that does not exist yet: at most 20 per event on every platform, and a kept event is dropped when its opposite follows (`lock`/`unlock`, `stopNetworkActivity`/`resumeNetworkActivity`, `initSuccess`/`initFailure`). Capacitor previously kept every event and replayed a stale `lock`.
- `@lucidaquarian/ws1-sdk-hybrid/cordova` returns the same instance as `window.WS1Sdk`, and `instanceof WS1Error` holds across both.
- The package also works with Node's ESM loader, `require('@lucidaquarian/ws1-sdk-hybrid/cordova')` and TypeScript's `node10` module resolution.
- Releases build in one job and publish from another that runs no project code, and only from a `v*` tag.

### Fixed

- Android (Capacitor): SDK calls no longer run on Capacitor's shared plugin thread, where a slow call to the Hub app held up every other plugin.
- Android: after `logout()` or a wipe, `initialize()` waits for the next login, and `encrypt`/`decrypt` are refused until then.
- iOS: `initialize()` called again after a failed start, while earlier calls were waiting, now starts a new check instead of waiting for the app to come back to the foreground.
- iOS (cordova-ios 8 without scenes): a URL the app is opened with reaches the SDK once, not twice.
- `window.plugins.airwatch.setSDKEventListener` reports `initSuccess` when the SDK was already running, and works again after `removeAllListeners()`.
- Cordova: removing the plugin puts `MainActivity` back to `extends CordovaActivity`.
- The vendored repository check compares file names case-sensitively and refuses files the vendor manifest does not list.

## [1.0.0] - 2026-12-05

First release.

### Added

- One Promise-based, typed `WS1Sdk` API for Capacitor 7–9 and Cordova (cordova-android 13+, cordova-ios 7+), on Android and iOS:
  - initialization;
  - user and server details;
  - data loss prevention, offline and custom settings;
  - compromised, compliance and enrollment checks;
  - push token registration;
  - `openFile`, encryption, and `loadURL` (iOS);
  - session actions (Android);
  - SDK events.
- Workspace ONE SDK 25.02.1 for Android, bundled as a local Maven repository. Builds need no credentials. The SHA-256 of every file is pinned, and the SDK repositories serve only the Workspace ONE groups.
- Workspace ONE SDK 26.11.0 for iOS, from Omnissa's public releases, through Swift Package Manager or CocoaPods with verified checksums.
- Automatic native setup:
  - **Capacitor:** a `capacitor:update:before` hook edits the Android manifest, `MainActivity`, the Gradle files, the iOS deployment target, the Podfile and Info.plist. Turn it off with `autoConfigure: false`.
  - **Cordova:** minSdk, compileSdk, the deployment target, the Swift version, the Info.plist entries and `MainActivity`.
- A `window.plugins.airwatch` compatibility layer for apps migrating from `ws1-sdk-cordova-plugin`.

[1.0.1]: https://github.com/lucidaquarian/ws1-sdk-hybrid/releases/tag/v1.0.1
[1.0.0]: https://github.com/lucidaquarian/ws1-sdk-hybrid/releases/tag/v1.0.0
