# @lucidaquarian/ws1-sdk-hybrid

[![npm](https://img.shields.io/npm/v/@lucidaquarian/ws1-sdk-hybrid.svg)](https://www.npmjs.com/package/@lucidaquarian/ws1-sdk-hybrid)
[![CI](https://github.com/lucidaquarian/ws1-sdk-hybrid/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/lucidaquarian/ws1-sdk-hybrid/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/lucidaquarian/ws1-sdk-hybrid/blob/master/LICENSE)

The **Omnissa Workspace ONE SDK** for **Capacitor** and **Cordova** apps on **Android** and **iOS**: one Promise-based, typed JavaScript API, automatic native setup, and no credentials needed to build.

> Formerly published as `ws1-sdk-hybrid`, now deprecated. To move an app, see the [changelog](https://github.com/lucidaquarian/ws1-sdk-hybrid/blob/master/CHANGELOG.md#101---2026-12-06).

```bash
npm install @lucidaquarian/ws1-sdk-hybrid
npx cap sync                       # Capacitor
# or, in a Cordova app:
cordova plugin add @lucidaquarian/ws1-sdk-hybrid
```

```ts
import { WS1Sdk } from '@lucidaquarian/ws1-sdk-hybrid';

// Resolves once the SDK's enrollment check, login and passcode screens are done.
await WS1Sdk.initialize();
const { value: user } = await WS1Sdk.getUsername();
const { value: canCopy } = await WS1Sdk.allowCopyPaste();
```

> **Not affiliated with or endorsed by Omnissa.** The Workspace ONE SDK binaries that ship in or are downloaded by this package are subject to the [Omnissa SDK License Agreement](https://www.omnissa.com/omnissa-sdk-agreement/).

**Contents:** [What it does](#what-it-does) · [Requirements](#requirements) · [Capacitor setup](#capacitor-setup) · [Cordova setup](#cordova-setup) · [Using the API](#using-the-api) · [Methods](#methods) · [Events](#events) · [Error codes](#error-codes) · [Platform notes](#platform-notes) · [Migrating from ws1-sdk-cordova-plugin](#migrating-from-ws1-sdk-cordova-plugin) · [Where the SDK comes from](#where-the-sdk-comes-from) · [Troubleshooting](#troubleshooting)

## What it does

The Workspace ONE SDK lets an app managed by a Workspace ONE UEM console:

- check enrollment and log the user in through Intelligent Hub (single sign-on);
- enforce the console's passcode, inactivity lock and wipe commands;
- read the SDK profile assigned to the app: data loss prevention (copy/paste, "open in" restrictions), offline access, and free-form custom settings;
- report compromised (rooted or jailbroken) and non-compliant devices;
- encrypt data with an SDK-managed key.

This plugin runs the native SDK inside your Capacitor or Cordova app and exposes it to JavaScript as `WS1Sdk`.

**Why this plugin:**

- **One API** for Capacitor 7–9 and Cordova, on Android and iOS, with typed results and error codes.
- **No credentials to build.**
  - Omnissa publishes the Android SDK only on GitHub Packages, which requires a token even for public packages, so the npm package bundles it as a local Maven repository.
  - The iOS SDK is downloaded from Omnissa's public GitHub releases.
- **Migration path** from `ws1-sdk-cordova-plugin`: its `window.plugins.airwatch` API is available as a compatibility layer.

## Status

| Platform | Workspace ONE SDK | Verified in CI |
|---|---|---|
| Android | 25.02.1 | Capacitor 7 and 9 apps, cordova-android 13 and 14 |
| iOS | 26.11.0 | Capacitor 7 (CocoaPods), 8 and 9 (Swift Package Manager), cordova-ios 7 and 8 |

CI builds fresh apps against the real SDK on every change. Behaviour on managed devices depends on your UEM console configuration; please report problems on [GitHub](https://github.com/lucidaquarian/ws1-sdk-hybrid/issues).

## Requirements

| | Supported |
|---|---|
| Capacitor | 7, 8, 9 |
| Cordova | cordova-android 13+, cordova-ios 7+ |
| Android | API 26+ (`minSdk`), compiled against API 35+ |
| iOS | 17+ |
| Devices | Enrolled in Workspace ONE UEM, with the app assigned an SDK profile in the console |

## Capacitor setup

```bash
npm install @lucidaquarian/ws1-sdk-hybrid
```

```bash
npx cap sync
```

That is the whole setup. The plugin has a Capacitor hook (`capacitor:update:before`) that the Capacitor CLI runs on every `npx cap sync`, `npx cap update` and `npx cap add`. It makes the native changes the SDK needs, before CocoaPods or Swift Package Manager runs. Each change is made only when it is missing, and is printed as `[ws1-sdk-hybrid] edit: …`:

| Platform | File | Change |
|---|---|---|
| Android | `android/variables.gradle` | `minSdkVersion` raised to 26 (Capacitor 7 defaults to 23). |
| Android | `android/app/src/main/AndroidManifest.xml` | `android:name="io.github.lucidaquarian.ws1sdk.Ws1Application"` and `android:allowBackup="false"` on `<application>`. The SDK runs its enrollment check, login, passcode and inactivity lock through the application class, and requires backups to be off. |
| Android | `MainActivity.java` / `.kt` | Extends `io.github.lucidaquarian.ws1sdk.Ws1BridgeActivity` instead of `BridgeActivity`. |
| Android | `android/app/build.gradle` | `apply from: '../../node_modules/@lucidaquarian/ws1-sdk-hybrid/android/ws1-app.gradle'`: excludes duplicate `META-INF` files and native libraries that the SDK's dependencies bring. |
| iOS | `ios/App/App.xcodeproj/project.pbxproj` | iOS deployment target raised to 17.0. |
| iOS | `ios/App/Podfile` (CocoaPods only) | `platform :ios, '17.0'`, and the SDK pods after `capacitor_pods` (the SDK is not on the CocoaPods trunk, so the pods point at specs in this package). |
| iOS | `ios/App/App/Info.plist` | The callback URL scheme `$(PRODUCT_BUNDLE_IDENTIFIER).awsdkcallback`, the queried schemes `airwatch`, `AWSSOBroker2`, `awws1enroll` and `wsonesdk`, `AWAppIdentifierPrefix`, and `NSFaceIDUsageDescription`. Existing entries are kept. |

No `AppDelegate` changes are needed: the plugin listens to the open-URL notifications Capacitor already posts. With Swift Package Manager (the default from Capacitor 8), the plugin's `Package.swift` brings the SDK.

Commit the changed native files as usual. Then call the API from your app code: see [In a Capacitor app](#in-a-capacitor-app). The CI jobs `capacitor-app` and `ios-capacitor-app` create fresh Capacitor 7, 8 and 9 apps, run only `npx cap add`, and build them.

### Options

In `capacitor.config.ts` (or `.json`):

```ts
plugins: {
  WS1Sdk: {
    // Make the native changes yourself (see below). Default: true.
    autoConfigure: false,
    // The NSFaceIDUsageDescription text, used when the key is not set yet.
    faceIdUsageDescription: 'Unlock with Face ID',
  },
},
```

### When the hook cannot make a change

The hook prints a `warn:` line and leaves the file alone when:

- the app already has its own `Application` class: make it extend `io.github.lucidaquarian.ws1sdk.Ws1Application`;
- `MainActivity` does not extend `BridgeActivity`: make it extend `io.github.lucidaquarian.ws1sdk.Ws1BridgeActivity` (which extends `BridgeActivity`);
- the app module uses `build.gradle.kts`: add the `apply(from = …)` line it prints;
- the Podfile has no `capacitor_pods` line: add the two pods from `node_modules/@lucidaquarian/ws1-sdk-hybrid/ios/pods`.

With `autoConfigure: false`, make every change in the table yourself. The Info.plist entries look like this:

```xml
<key>CFBundleURLTypes</key>
<array>
    <dict>
        <key>CFBundleURLName</key>
        <string>ws1-sdk-callback</string>
        <key>CFBundleURLSchemes</key>
        <array>
            <string>$(PRODUCT_BUNDLE_IDENTIFIER).awsdkcallback</string>
        </array>
    </dict>
</array>
<key>LSApplicationQueriesSchemes</key>
<array>
    <string>airwatch</string>
    <string>AWSSOBroker2</string>
    <string>awws1enroll</string>
    <string>wsonesdk</string>
</array>
<key>AWAppIdentifierPrefix</key>
<string>$(AppIdentifierPrefix)</string>
<key>NSFaceIDUsageDescription</key>
<string>Face ID is used to unlock the app.</string>
```

The plugin uses the first registered scheme that ends in `.awsdkcallback`. To use a scheme with another name, also put it in the Info.plist key `WS1SdkCallbackScheme`. The Podfile lines are:

```ruby
target 'App' do
  capacitor_pods
  pod 'Ws1SdkHybridCrypto', :podspec => '../../node_modules/@lucidaquarian/ws1-sdk-hybrid/ios/pods/Ws1SdkHybridCrypto.podspec'
  pod 'Ws1SdkHybridAWSDK', :podspec => '../../node_modules/@lucidaquarian/ws1-sdk-hybrid/ios/pods/Ws1SdkHybridAWSDK.podspec'
end
```

## Cordova setup

```bash
cordova plugin add @lucidaquarian/ws1-sdk-hybrid
```

That is the whole setup; nothing in `config.xml` or the native projects needs editing by hand.

**Android.** The plugin:

- sets the application class and `allowBackup="false"` in the manifest;
- adds the packaging excludes;
- raises `minSdk` to 26 and `compileSdk` to 35 if they are lower (cordova-android 13 defaults to 24 and 34);
- makes the generated `MainActivity` extend `Ws1CordovaActivity`, with an `after_prepare` hook.

If your `MainActivity` extends something other than `CordovaActivity`, the hook leaves it alone and prints a warning: extend `io.github.lucidaquarian.ws1sdk.cordova.Ws1CordovaActivity` yourself.

**iOS.** The plugin:

- adds `<preference name="deployment-target" value="17.0" />` (if the app's is lower or unset) and `<preference name="SwiftVersion" value="5.0" />` (if unset) to `config.xml`, inside `<platform name="ios">`, with a hook that runs before the plugin installs its pods and before each prepare;
- adds the callback scheme (`<bundle id>.awsdkcallback`) to the app's Info.plist;
- adds the queried schemes, `AWAppIdentifierPrefix` and `NSFaceIDUsageDescription`;
- adds the SDK pods to the Podfile.

To change the Face ID text:

```bash
cordova plugin add @lucidaquarian/ws1-sdk-hybrid --variable FACE_ID_USAGE_DESCRIPTION="..."
```

The API is on `window.WS1Sdk` after `deviceready` (see [In a Cordova app](#in-a-cordova-app)).

The CI jobs `android-cordova` and `ios-cordova` create fresh Cordova apps with no preferences set, add the plugin and build them.

## Using the API

Both runtimes get the same `WS1Sdk` object, with the same methods, events and errors. Only the way you get it differs.

### In a Capacitor app

Import it from the package, in any framework (Angular, React, Vue, plain TypeScript):

```ts
import { Capacitor } from '@capacitor/core';
import { WS1Sdk, WS1Error, WS1ErrorCode, parseCustomSettings } from '@lucidaquarian/ws1-sdk-hybrid';
```

- Start it once at app startup, for example in `main.ts`, an Angular `APP_INITIALIZER` or a root component's effect, before the app shows managed data (see the example below).
- In the browser (`ionic serve`, `vite dev`) there is no SDK: every method rejects with `UNAVAILABLE`. Guard the startup with `Capacitor.isNativePlatform()` if the app must also run on the web.
- `addListener` returns a handle; call `await handle.remove()` when a component that listens is destroyed.

### In a Cordova app

Without a bundler, the API is on `window.WS1Sdk` once `deviceready` has fired:

```js
document.addEventListener('deviceready', async () => {
  await WS1Sdk.initialize();
  const { value: user } = await WS1Sdk.getUsername();
});
```

With a bundler (webpack, Vite) and TypeScript types, import the Cordova entry instead. It is the same object as `window.WS1Sdk`. Call it only after `deviceready`:

```ts
import { WS1Sdk, WS1Error, WS1ErrorCode, parseCustomSettings } from '@lucidaquarian/ws1-sdk-hybrid/cordova';
```

### Example

The same code works in both runtimes:

```ts
async function startWorkspaceOne() {
  // 1. Listen for SDK events. Events emitted before a listener exists are kept and
  //    delivered to the first listener for that event.
  await WS1Sdk.addListener('lock', () => hideSensitiveData());
  await WS1Sdk.addListener('wipe', () => clearLocalData());

  // 2. Wait for the SDK. The SDK shows its own screens (enrollment check, login, passcode)
  //    first; initialize() resolves when they are done and rejects if the SDK fails to start.
  try {
    await WS1Sdk.initialize();
  } catch (e) {
    showBlockedScreen((e as WS1Error).message);
    return;
  }

  // 3. Read what the console configured.
  const { value: user } = await WS1Sdk.getUsername();
  const { value: copyPaste } = await WS1Sdk.allowCopyPaste();
  const { value: raw } = await WS1Sdk.getCustomSettings();
  const settings = parseCustomSettings<{ featureX?: boolean }>(raw); // null if empty or not JSON

  // 4. Act through the SDK.
  try {
    await WS1Sdk.openFile({ path: reportPath });
  } catch (e) {
    if (e instanceof WS1Error && e.code === WS1ErrorCode.FileNotFound) {
      /* … */
    }
  }
}
```

Every method returns a Promise. Failures are `WS1Error` objects with a `code` from `WS1ErrorCode` and a `message`. The typed API is in [src/definitions.ts](https://github.com/lucidaquarian/ws1-sdk-hybrid/blob/master/src/definitions.ts).

### Methods

| Method | Resolves with | Notes |
|---|---|---|
| `initialize()` | nothing | Resolves on `initSuccess`, rejects (`SDK_ERROR`) on `initFailure`. Safe to call more than once. See the platform notes for when it can stay pending. |
| `getGroupId()`, `getUsername()`, `getServerName()` | `{ value: string \| null }` | Enrollment details. `getServerName` is `https://host` on iOS and the SDK's own value on Android (often a bare host). |
| `allowCopyPaste()` | `{ value: boolean }` | `true` unless data loss prevention is on and blocks copy out. |
| `restrictDocumentToApps()` | `{ value: boolean }` | Data loss prevention "open in" restriction. |
| `getAllowedApplications()` | `{ applications: string[] }` | Apps documents may be opened in. |
| `allowOffline()` | `{ value: boolean }` | Offline access setting. |
| `getCustomSettings()` | `{ value: string \| null }` | Raw custom settings text; parse with `parseCustomSettings`. |
| `isCompromised()`, `isCompliant()`, `isEnrolled()` | `{ value: boolean }` | On iOS, `isCompliant` is `true` when no compliance policy applies. |
| `registerPushToken({ token })` | nothing | FCM token on Android, APNs token (hex) on iOS. |
| `openFile({ path })` | nothing | Plain path or `file://` URL. Android: the SDK's DLP-aware opener. iOS: the system "open in" menu. |
| `encrypt({ data })`, `decrypt({ data })` | `{ value: string }` | UTF-8 text in, base64 out (and back). Need `initSuccess` first. On Android, `decrypt` rejects while the SDK has locked the app. |
| `loadURL({ url })` | nothing | **iOS only.** Loads an `http`/`https` URL with the SDK answering authentication challenges (the user's enterprise credentials or certificate); the response body arrives as `loadSuccess` / `loadFailure`. Any script in the web view can call it, so do not load untrusted content in the app. |
| `logout()`, `changePasscode()`, `lockSession()` | nothing | **Android only.** |
| `addListener(event, fn)`, `removeAllListeners()` | a handle with `remove()` | See [Events](#events). |

A method that exists only on the other platform rejects with `UNSUPPORTED_PLATFORM`.

### Events

| Event | Payload | When |
|---|---|---|
| `initSuccess` | `{}` | The SDK finished starting. |
| `initFailure` | `{ reason? }` | The SDK could not start (device not enrolled, app not managed, …). |
| `lock` / `unlock` | `{}` | The SDK locked the app (inactivity, `lockSession()`), or the user unlocked it. |
| `wipe` | `{}` | The console sent a wipe / clear-data command. Delete the app's local data. |
| `stopNetworkActivity` | `{ status }` | **iOS only.** Network use must stop (`status` is the SDK's `NetworkActivityStatus`). |
| `resumeNetworkActivity` | `{}` | **iOS only.** |
| `loadSuccess` / `loadFailure` | `{ response }` / `{ error }` | **iOS only.** Result of `loadURL`; HTTP status 400 and above count as failures. |

An event emitted while it has no listener is kept and delivered to its first listener, at most 20 per event. A kept event is dropped when its opposite follows (`lock` and `unlock`, `stopNetworkActivity` and `resumeNetworkActivity`, `initSuccess` and `initFailure`), so a listener added late does not see a stale `lock`.

### Error codes

| Code | Meaning |
|---|---|
| `UNAVAILABLE` | The plugin is not set up: web platform, Android application class missing, or iOS callback scheme missing. The message says what to fix. |
| `NOT_INITIALIZED` | Called too early: wait for `initSuccess` (profile values, `encrypt`, `decrypt`). |
| `INVALID_ARGUMENT` | A required argument is missing or malformed. |
| `FILE_NOT_FOUND` | `openFile`: no file at the path. |
| `UNSUPPORTED_PLATFORM` | The method exists only on the other platform. |
| `SDK_ERROR` | The SDK reported an error; see `message`. |

## Platform notes

**Android**

- On launch, the SDK shows its own splash and login screens when needed, then returns to `MainActivity`.
- `initFailure` fires (and `initialize()` rejects) only when the SDK cannot start at all. When the SDK blocks the app, for example on a device that is not enrolled, it keeps its own screen in front and `initialize()` stays pending.
- `lock` fires on the SDK's inactivity timeout and on `lockSession()`. `unlock` fires when the user is back in the app with a valid session.
- `wipe` fires when the console sends a clear-data command.
- On Android the SDK enforces offline access itself, so there are no network events.

**iOS**

- The plugin configures the SDK when the app launches, starts it each time the app becomes active, and passes the URLs the app is opened with to it.
- Profile values reject with `NOT_INITIALIZED` until the SDK has received its profile.
- If the SDK's initial check fails before `initialize()` is called, `initialize()` rejects at once with that error and asks the SDK to check again; call it again to wait for the new result.
- `openFile` shows the system "open in" menu. If your app must enforce the document restriction, check `restrictDocumentToApps()` and `getAllowedApplications()` before calling it.

## Migrating from `ws1-sdk-cordova-plugin`

Apps written against `window.plugins.airwatch`, the callback API of `ws1-sdk-cordova-plugin`, can keep that code. Remove `ws1-sdk-cordova-plugin` first: both plugins provide `window.plugins.airwatch` and bring the native SDK.

- **Cordova:** `window.plugins.airwatch` is installed automatically next to `window.WS1Sdk`.
- **Capacitor:** call `installAirwatchCompat()` once at startup.

```ts
import { installAirwatchCompat } from '@lucidaquarian/ws1-sdk-hybrid';
installAirwatchCompat(); // sets window.plugins.airwatch

window.plugins.airwatch.setSDKEventListener((event, data) => { /* initSuccess, lock, wipe, … */ });
window.plugins.airwatch.username((name) => console.log(name), (err) => console.error(err));
```

The usual upstream pattern works as before:

```js
window.plugins.airwatch.setSDKEventListener(function (event, eventData) {
  if (event === 'initSuccess') {
    window.plugins.airwatch.username(
      function (username) { /* signed-in user */ },
      function (error) { /* message string */ },
    );
  } else if (event === 'initFailure') {
    /* the SDK could not start: eventData.reason */
  }
});
```

- `setSDKEventListener` subscribes to every event and starts the SDK. The callback gets `(eventName, eventData)` as upstream; `eventData` is always an object (upstream Android passed none). It always reports `initSuccess` or `initFailure`, also when the SDK was already running (for example after a page reload), and not the same one twice in a row. Calling it again replaces the listener, and subscribes again after `removeAllListeners()`.
- `username` calls the success callback with the name, or with `null` when the SDK has none (upstream iOS called no callback at all then).
- `openFile` failures report `1` (no path) or `2` (file not found), as in the original plugin.
- Both APIs share one native event channel, so they can be used side by side while you migrate.

## Where the SDK comes from

### Android

The npm package bundles the SDK as a local Maven repository in `android/maven-repo`, so builds need no credentials. To use another source, set Gradle properties (or the matching environment variables). The wrapper uses the first usable source:

1. **Vendored repository** (default).
2. **Your proxy.** Set `ws1.mavenRepoUrl` (and `ws1.mavenRepoUser` / `ws1.mavenRepoPassword`), for example an Artifactory remote of GitHub Packages.
3. **GitHub Packages.** Provide a token with the `read:packages` scope in any of these ways:
   - `ws1.github.user` / `ws1.github.token` in `~/.gradle/gradle.properties`
   - the `WS1_GITHUB_USER` / `WS1_GITHUB_TOKEN` environment variables
   - the legacy `github.user` / `github.token` properties
   - `GITHUB_TOKEN` in CI
   - the GitHub CLI's login (`gh auth login`)

If no source is usable, the build stops with these instructions instead of a bare 401. The generic `USERNAME` / `TOKEN` environment variables used by `ws1-sdk-cordova-plugin` are not read: on Windows, `USERNAME` is always the OS login name.

| Property | Env | Purpose |
|---|---|---|
| `ws1.repository` | `WS1_REPOSITORY` | `auto` (default), `vendored`, `custom`, `github` |
| `ws1.sdkVersion` | `WS1_SDK_VERSION` | Use another SDK version (needs source 2 or 3) |
| `ws1.mavenRepoUrl` / `ws1.mavenRepoUser` / `ws1.mavenRepoPassword` | `WS1_MAVEN_REPO_*` | Custom repository |
| `ws1.github.user` / `ws1.github.token` | `WS1_GITHUB_USER` / `WS1_GITHUB_TOKEN` | GitHub Packages |
| `ws1.useGhCli` / `ws1.ghCliPath` | `WS1_GH_CLI` | GitHub CLI fallback (default on) and its path |
| `ws1.pluginDir` | `WS1_PLUGIN_DIR` | Cordova: location of the installed plugin, if not in `plugins/` or `node_modules/` |
| `ws1.filterRepositories` | | `false` lets the SDK repositories serve any group (default `true`, see below) |

Run `./gradlew ws1Info` (Capacitor: `./gradlew :lucidaquarian-ws1-sdk-hybrid:ws1Info`) to see which source is used. The SDK coordinates are in [android/ws1-sdk.json](https://github.com/lucidaquarian/ws1-sdk-hybrid/blob/master/android/ws1-sdk.json).

**Integrity.**

- The SHA-256 of every file in the bundled repository is pinned in [android/ws1-sdk.lock.json](https://github.com/lucidaquarian/ws1-sdk-hybrid/blob/master/android/ws1-sdk.lock.json). A release whose downloaded files differ from the pinned ones fails, so a package replaced on GitHub Packages cannot reach npm unnoticed.
- The SDK repositories (bundled, proxy or GitHub Packages) serve only the Workspace ONE groups listed in `repositoryGroups` in `ws1-sdk.json` (`com.airwatch`, `com.ws1`, `com.google.gson`). Your app's other dependencies always come from your own repositories. If you override `ws1.sdkVersion` with a version that uses other groups, set `ws1.filterRepositories=false`.

### iOS

Omnissa publishes the iOS SDK as public GitHub releases, so nothing is bundled and no credentials are needed:

- **Swift Package Manager:** `Package.swift` depends on [`iOS-WorkspaceONE-SDK`](https://github.com/euc-releases/iOS-WorkspaceONE-SDK) 26.11.0 exactly, which brings the crypto module (`ws1-crypto-sdk`).
- **CocoaPods (Capacitor and Cordova):** `ios/pods` holds specs for `AWSDK.xcframework` and the crypto module's `fips.xcframework` at 26.11.0. CocoaPods downloads the release archives and checks the SHA-256 published in Omnissa's own `Package.swift` files.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Every call rejects with `UNAVAILABLE` on Android | The application class is not `Ws1Application`. Look for a `[ws1-sdk-hybrid] warn:` line in the `cap sync` output. |
| `initialize()` rejects with `UNAVAILABLE` on iOS | No callback URL scheme is registered in Info.plist (see [Capacitor setup](#capacitor-setup)). |
| Android manifest merger fails on `allowBackup` | Set `android:allowBackup="false"` on `<application>`. |
| Android build fails with duplicate `META-INF/...` or `lib/*/libc++_shared.so` | Apply `ws1-app.gradle` in `android/app/build.gradle`. |
| `pod install` says the specs need a higher minimum deployment target | Run `npx cap sync ios` (the hook raises it), or raise the deployment target and the Podfile `platform` to 17.0 yourself. |
| cordova-ios 7 build fails with `SWIFT_VERSION '' is unsupported` | Run `cordova prepare ios` (the hook adds the preference), or add `<preference name="SwiftVersion" value="5.0" />` yourself. |
| `initialize()` never settles | The SDK is waiting on, or blocking the app with, its own screens (login, Hub enrollment). Check that the device is enrolled and that the app has an SDK profile in the console. |

## Contributing

Development, testing and the release process are described in [CONTRIBUTING.md](https://github.com/lucidaquarian/ws1-sdk-hybrid/blob/master/CONTRIBUTING.md). Issues and pull requests are welcome on [GitHub](https://github.com/lucidaquarian/ws1-sdk-hybrid/issues).

## License

The wrapper code is licensed under the [MIT License](https://github.com/lucidaquarian/ws1-sdk-hybrid/blob/master/LICENSE).

The Workspace ONE SDK is not covered by it. The SDK is bundled in the published package for Android (`android/maven-repo`) and downloaded for iOS, and it is subject to the [Omnissa SDK License Agreement](https://www.omnissa.com/omnissa-sdk-agreement/).
