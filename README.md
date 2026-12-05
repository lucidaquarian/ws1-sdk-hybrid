# ws1-sdk-hybrid

A Capacitor and Cordova plugin that brings the **Omnissa Workspace ONE SDK** to hybrid apps on Android and iOS, with one Promise-based JavaScript API for both runtimes.

> **Not affiliated with or endorsed by Omnissa.** The Workspace ONE SDK binaries that ship in or are downloaded by this package are subject to the [Omnissa SDK License Agreement](https://www.omnissa.com/omnissa-sdk-agreement/).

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

| Platform | State |
|---|---|
| Android | Workspace ONE SDK 25.02.1. CI builds Capacitor and Cordova apps against the real SDK. |
| iOS | Workspace ONE SDK 26.11.0. CI builds Capacitor (CocoaPods and Swift Package Manager) and Cordova apps against the real SDK. |

Neither platform has been tested on a managed device yet. Treat this as a pre-release.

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
npm install ws1-sdk-hybrid
```

```bash
npx cap sync
```

Then make the platform changes below. Each is a one-time edit to your native project; the plugin never edits Capacitor projects for you. The CI jobs `capacitor-app` and `ios-capacitor-app` build fresh Capacitor apps with exactly these steps.

### Android (Capacitor)

The SDK runs its enrollment check, login, passcode lock and inactivity timeout through the app's `Application` class and main activity.

1. **minSdk 26.** In `android/variables.gradle`, set `minSdkVersion = 26` (Capacitor 7 defaults to 23).

2. **Application class.** In `android/app/src/main/AndroidManifest.xml`, set the application class and turn off backups. The SDK requires `allowBackup="false"`, and Capacitor's template sets it to `true`.

   ```xml
   <application
       android:name="io.github.lucidaquarian.ws1sdk.Ws1Application"
       android:allowBackup="false"
       ...>
   ```

   If you already have an `Application` class, make it extend `io.github.lucidaquarian.ws1sdk.Ws1Application` instead.

3. **Main activity.** Make `MainActivity` extend `Ws1BridgeActivity` instead of `BridgeActivity`:

   ```java
   public class MainActivity extends io.github.lucidaquarian.ws1sdk.Ws1BridgeActivity {}
   ```

4. **Packaging settings.** At the end of `android/app/build.gradle`, apply the app settings. They exclude duplicate `META-INF` files and native libraries that the SDK's dependencies bring:

   ```groovy
   apply from: '../../node_modules/ws1-sdk-hybrid/android/ws1-app.gradle'
   ```

### iOS (Capacitor)

1. **iOS 17.**
   - In Xcode, set **iOS Deployment Target** to 17.0 for the App project (`IPHONEOS_DEPLOYMENT_TARGET = 17.0` in `ios/App/App.xcodeproj/project.pbxproj`).
   - With CocoaPods, also set `platform :ios, '17.0'` in `ios/App/Podfile`.

2. **Info.plist.** Add these keys to `ios/App/App/Info.plist`, replacing `com.example.app` with your bundle id:

   ```xml
   <!-- The URL scheme Intelligent Hub calls back on: <bundle id>.awsdkcallback -->
   <key>CFBundleURLTypes</key>
   <array>
       <dict>
           <key>CFBundleURLName</key>
           <string>ws1-sdk-callback</string>
           <key>CFBundleURLSchemes</key>
           <array>
               <string>com.example.app.awsdkcallback</string>
           </array>
       </dict>
   </array>
   <!-- The Workspace ONE apps the SDK opens -->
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

   - If `CFBundleURLTypes` or `LSApplicationQueriesSchemes` already exist, add the entries to them.
   - The plugin uses the first registered scheme that ends in `.awsdkcallback`. To use a scheme with another name, also put it in the Info.plist key `WS1SdkCallbackScheme`.

3. **CocoaPods only** (the default up to Capacitor 7): declare the SDK pods in `ios/App/Podfile`. The SDK is not on the CocoaPods trunk, so these lines point CocoaPods at specs in this package:

   ```ruby
   target 'App' do
     capacitor_pods
     pod 'Ws1SdkHybridCrypto', :podspec => '../../node_modules/ws1-sdk-hybrid/ios/pods/Ws1SdkHybridCrypto.podspec'
     pod 'Ws1SdkHybridAWSDK', :podspec => '../../node_modules/ws1-sdk-hybrid/ios/pods/Ws1SdkHybridAWSDK.podspec'
     # Add your Pods here
   end
   ```

   With **Swift Package Manager** (the default from Capacitor 8), skip this step: the plugin's `Package.swift` depends on Omnissa's `iOS-WorkspaceONE-SDK` package.

4. Run `npx cap sync ios`.

No `AppDelegate` changes are needed: the plugin listens to the open-URL notifications Capacitor already posts. On a new CocoaPods app, the `pod install` that `npx cap add ios` runs fails until steps 1–3 are done; `npx cap sync ios` runs it again.

## Cordova setup

```bash
cordova plugin add ws1-sdk-hybrid
```

Set the minimum OS versions in `config.xml`:

```xml
<preference name="android-minSdkVersion" value="26" />
<preference name="deployment-target" value="17.0" />
<!-- cordova-ios 7 only: the plugin is written in Swift, and cordova-ios 7 sets no Swift version unless asked -->
<preference name="SwiftVersion" value="5.0" />
```

The plugin does the rest of the setup itself.

**Android:**

- sets the application class in the manifest;
- adds the packaging excludes;
- raises `compileSdk` to 35 if it is lower (cordova-android 13 defaults to 34);
- an `after_prepare` hook makes the generated `MainActivity` extend `Ws1CordovaActivity`.

If your `MainActivity` extends something other than `CordovaActivity`, the hook leaves it alone and prints a warning: extend `io.github.lucidaquarian.ws1sdk.cordova.Ws1CordovaActivity` yourself.

**iOS:**

- adds the callback scheme (`<bundle id>.awsdkcallback`) to the app's Info.plist;
- adds the queried schemes, `AWAppIdentifierPrefix` and `NSFaceIDUsageDescription`;
- adds the SDK pods to the Podfile.

To change the Face ID text:

```bash
cordova plugin add ws1-sdk-hybrid --variable FACE_ID_USAGE_DESCRIPTION="..."
```

The API is on `window.WS1Sdk` after `deviceready`. With a bundler, import it instead:

```ts
import { WS1Sdk } from 'ws1-sdk-hybrid/cordova';
```

The CI jobs `android-cordova` and `ios-cordova` build fresh Cordova apps with these settings.

## Using the API

```ts
// Capacitor:
import { WS1Sdk, WS1Error, WS1ErrorCode, parseCustomSettings } from 'ws1-sdk-hybrid';
// Cordova with a bundler: from 'ws1-sdk-hybrid/cordova'. Without one: window.WS1Sdk after deviceready.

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
```

Every method returns a Promise. Failures are `WS1Error` objects with a `code` from `WS1ErrorCode` and a `message`. The typed API is in [src/definitions.ts](src/definitions.ts).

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
| `encrypt({ data })`, `decrypt({ data })` | `{ value: string }` | UTF-8 text in, base64 out (and back). Need `initSuccess` first. |
| `loadURL({ url })` | nothing | **iOS only.** Loads the URL with the SDK answering authentication challenges; the result arrives as `loadSuccess` / `loadFailure`. |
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
import { installAirwatchCompat } from 'ws1-sdk-hybrid';
installAirwatchCompat(); // sets window.plugins.airwatch

window.plugins.airwatch.setSDKEventListener((event, data) => { /* initSuccess, lock, wipe, … */ });
window.plugins.airwatch.username((name) => console.log(name), (err) => console.error(err));
```

- `setSDKEventListener` subscribes to every event and starts the SDK.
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

Run `./gradlew ws1Info` (Capacitor: `./gradlew :ws1-sdk-hybrid:ws1Info`) to see which source is used. The SDK coordinates are in [android/ws1-sdk.json](android/ws1-sdk.json).

### iOS

Omnissa publishes the iOS SDK as public GitHub releases, so nothing is bundled and no credentials are needed:

- **Swift Package Manager:** `Package.swift` depends on [`iOS-WorkspaceONE-SDK`](https://github.com/euc-releases/iOS-WorkspaceONE-SDK) from 26.11.0, which brings the crypto module (`ws1-crypto-sdk`).
- **CocoaPods (Capacitor and Cordova):** `ios/pods` holds specs for `AWSDK.xcframework` and the crypto module's `fips.xcframework` at 26.11.0. CocoaPods downloads the release archives and checks the SHA-256 published in Omnissa's own `Package.swift` files.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Every call rejects with `UNAVAILABLE` on Android | The application class is not `Ws1Application` (Android step 2). |
| `initialize()` rejects with `UNAVAILABLE` on iOS | No callback URL scheme is registered (iOS step 2). |
| Android manifest merger fails on `allowBackup` | Set `android:allowBackup="false"` (Android step 2). |
| Android build fails with duplicate `META-INF/...` or `lib/*/libc++_shared.so` | Apply `ws1-app.gradle` (Android step 4). |
| `pod install` says the specs need a higher minimum deployment target | Raise the deployment target and the Podfile `platform` to 17.0. |
| cordova-ios 7 build fails with `SWIFT_VERSION '' is unsupported` | Add `<preference name="SwiftVersion" value="5.0" />`. |
| `initialize()` never settles | The SDK is waiting on, or blocking the app with, its own screens (login, Hub enrollment). Check that the device is enrolled and that the app has an SDK profile in the console. |

## Development

```bash
npm ci
```

```bash
npm run lint && npm run typecheck && npm test
```

```bash
npm run test:gradle
```

`test:gradle` runs the repository-script tests with your local Gradle, offline.

Build the Android library without the SDK (Android SDK required):

```bash
gradle -p android assembleDebug testDebugUnitTest -Pws1.skipSdk=true
```

Vendor the SDK locally (token with `read:packages`):

```bash
WS1_GITHUB_TOKEN=... npm run vendor:android
```

Design notes are in [docs/ASSESSMENT.md](docs/ASSESSMENT.md) and [docs/plans](docs/plans).

### Releasing

The `Release` workflow vendors the Android SDK, verifies it, packs the package, and optionally publishes. It runs on manual dispatch, or on pushing a `v*` tag that matches `package.json`. It needs these repository secrets:

- `WS1_PACKAGES_TOKEN`: a GitHub token with `read:packages`, used to download the Android SDK.
- `NPM_TOKEN`: only needed for publishing.

`npm publish` refuses to run when the vendored repository is missing, incomplete or modified (`scripts/check-vendored-repo.mjs`).

## License

The wrapper code is licensed under the [MIT License](LICENSE).

The Workspace ONE SDK is not covered by it. The SDK is bundled in the published package for Android (`android/maven-repo`) and downloaded for iOS, and it is subject to the [Omnissa SDK License Agreement](https://www.omnissa.com/omnissa-sdk-agreement/).
