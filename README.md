# ws1-sdk-hybrid

Unofficial Capacitor and Cordova wrapper for the Omnissa Workspace ONE SDK, for Android and iOS. Published packages build **without GitHub credentials**.

> **Not affiliated with or endorsed by Omnissa.** The Workspace ONE SDK binaries that ship in or are downloaded by this package are subject to the [Omnissa SDK License Agreement](https://www.omnissa.com/omnissa-sdk-agreement/).

## Status

- **Android (phase 2):** implemented on Workspace ONE SDK 25.02.1. CI builds it against the real SDK; it has not been tested on a device yet.
- **iOS (phase 3):** implemented on Workspace ONE SDK 26.11.0. CI builds Capacitor (CocoaPods and Swift Package Manager) and Cordova apps against the real SDK; it has not been tested on a device yet.

See [docs/ASSESSMENT.md](docs/ASSESSMENT.md) and [docs/plans](docs/plans).

| Runtime | Supported versions |
|---|---|
| Capacitor | 7, 8, 9 |
| cordova-android | 13+ |
| cordova-ios | 7+ |
| Android | API 26+ (Workspace ONE SDK requirement) |
| iOS | 17+ (Workspace ONE SDK requirement) |

## Install

Capacitor:

```bash
npm install ws1-sdk-hybrid
```

```bash
npx cap sync
```

Cordova:

```bash
cordova plugin add ws1-sdk-hybrid
```

**Android minSdk:** the Workspace ONE SDK needs API 26. Raise it if your app is lower:

- Capacitor: `minSdkVersion = 26` in `android/variables.gradle` (Capacitor 7 defaults to 23).
- Cordova: `<preference name="android-minSdkVersion" value="26" />` in `config.xml`.

**iOS deployment target:** the Workspace ONE SDK needs iOS 17. Raise it if your app is lower:

- Capacitor: set **iOS Deployment Target** to 17.0 for the App project in Xcode (`IPHONEOS_DEPLOYMENT_TARGET = 17.0` in `ios/App/App.xcodeproj/project.pbxproj`), then run `npx cap sync ios`. With CocoaPods, also set `platform :ios, '17.0'` in `ios/App/Podfile`. (On a new app, the `pod install` that `npx cap add ios` runs fails until you have made the iOS changes below; `npx cap sync ios` runs it again.)
- Cordova: `<preference name="deployment-target" value="17.0" />` in `config.xml`. On cordova-ios 7, also add `<preference name="SwiftVersion" value="5.0" />`: the plugin is written in Swift, and cordova-ios 7 sets no Swift version for the app unless asked.

### Android app setup

The SDK runs its enrollment check, login, passcode lock and inactivity timeout through the app's `Application` class and main activity.

**Capacitor:** three one-line changes in your Android project.

1. In `android/app/src/main/AndroidManifest.xml`, set the application class and turn off backups (the SDK requires `allowBackup="false"`, and Capacitor's template sets it to `true`):

   ```xml
   <application
       android:name="io.github.lucidaquarian.ws1sdk.Ws1Application"
       android:allowBackup="false"
       ...>
   ```

   If you already have an `Application` class, make it extend `io.github.lucidaquarian.ws1sdk.Ws1Application` instead.

2. Make `MainActivity` extend `Ws1BridgeActivity` instead of `BridgeActivity`:

   ```java
   public class MainActivity extends io.github.lucidaquarian.ws1sdk.Ws1BridgeActivity {}
   ```

3. At the end of `android/app/build.gradle`, apply the app settings. They exclude duplicate `META-INF` files from the netty jars that the SDK's tunnel library brings:

   ```groovy
   apply from: '../../node_modules/ws1-sdk-hybrid/android/ws1-app.gradle'
   ```

The `capacitor-app` CI job builds a Capacitor 7 and a Capacitor 9 app with exactly these steps.

**Cordova:** nothing to do. The plugin sets the application class in the manifest and the packaging excludes, raises `compileSdk` to 35 if it is lower (cordova-android 13 defaults to 34; the SDK needs 35), and an `after_prepare` hook makes the generated `MainActivity` extend `Ws1CordovaActivity`. If your `MainActivity` extends something other than `CordovaActivity`, the hook leaves it alone and prints a warning; extend `io.github.lucidaquarian.ws1sdk.cordova.Ws1CordovaActivity` yourself.

If the application class is missing, every call rejects with `UNAVAILABLE` and a message pointing here.

### Android behaviour

- On launch, the SDK shows its own splash and login screens when needed, then returns to `MainActivity`. `initialize()` resolves, and `initSuccess` fires, once that flow has finished.
- `lock` fires on the SDK's inactivity timeout and on `lockSession()`. `unlock` fires when the user is back in the app with a valid session. `wipe` fires when the console sends a clear command.
- `allowCopyPaste` and `restrictDocumentToApps` come from the profile's Data Loss Prevention settings (copy/paste is allowed and documents are unrestricted when DLP is off). `allowOffline` comes from the offline access settings.
- `encrypt` / `decrypt` use the SDK's key manager and need `initSuccess` first.
- `stopNetworkActivity` / `resumeNetworkActivity` and `loadURL` are iOS only; on Android the SDK enforces offline access itself.

### iOS app setup

The plugin configures the SDK when the app launches, starts it each time the app becomes active, and passes the URLs the app is opened with to it. No `AppDelegate` changes are needed: the plugin listens to the open-URL notifications that Capacitor and Cordova already post.

**Capacitor:** add these keys to `ios/App/App/Info.plist`:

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

If `CFBundleURLTypes` or `LSApplicationQueriesSchemes` already exist, add the entries to them. The plugin uses the first registered scheme that ends in `.awsdkcallback`. To use a scheme with another name, also set it in the Info.plist key `WS1SdkCallbackScheme`.

With **CocoaPods** (the default up to Capacitor 7), also declare the SDK pods in `ios/App/Podfile`. The SDK is not on the CocoaPods trunk, so these lines point CocoaPods at specs in this package:

```ruby
target 'App' do
  capacitor_pods
  pod 'Ws1SdkHybridCrypto', :podspec => '../../node_modules/ws1-sdk-hybrid/ios/pods/Ws1SdkHybridCrypto.podspec'
  pod 'Ws1SdkHybridAWSDK', :podspec => '../../node_modules/ws1-sdk-hybrid/ios/pods/Ws1SdkHybridAWSDK.podspec'
  # Add your Pods here
end
```

With **Swift Package Manager** (the default from Capacitor 8), nothing more is needed: the Capacitor CLI adds the plugin's `Package.swift`, which depends on Omnissa's `iOS-WorkspaceONE-SDK` package.

The `ios-capacitor-app` CI job builds a Capacitor 7 (CocoaPods), 8 and 9 (Swift Package Manager) app with exactly these steps.

**Cordova:** nothing to do besides the deployment target (and `SwiftVersion` on cordova-ios 7). The plugin adds the callback scheme (`<bundle id>.awsdkcallback`), the queried schemes, `AWAppIdentifierPrefix` and `NSFaceIDUsageDescription` to the app's Info.plist, and the SDK pods to the Podfile. Set the Face ID text with `cordova plugin add ws1-sdk-hybrid --variable FACE_ID_USAGE_DESCRIPTION="..."`.

If no callback scheme is registered, `initialize()` rejects with `UNAVAILABLE` and a message pointing here.

### iOS behaviour

- The SDK presents its own screens (enrollment check, passcode, login) over the app. `initialize()` resolves, and `initSuccess` fires, when the SDK reports that its initial check has finished; if the check fails, `initFailure` fires with the SDK's message.
- `lock`, `unlock`, `wipe`, `stopNetworkActivity` (with the SDK's `NetworkActivityStatus` as `status`) and `resumeNetworkActivity` come from the SDK's controller delegate.
- Profile values (`allowCopyPaste`, `allowOffline`, `restrictDocumentToApps`, `getAllowedApplications`, `getCustomSettings`) come from the SDK profile and reject with `NOT_INITIALIZED` until it has been received. As on Android, copy/paste is allowed and documents are unrestricted when data loss prevention is off.
- `getServerName` returns the Device Services server as `https://host`. `isCompliant` is `true` when no compliance policy applies to the app.
- `registerPushToken` takes the APNs device token as a hex string.
- `openFile` opens the iOS "open in" menu for the file. Check `restrictDocumentToApps()` and `getAllowedApplications()` yourself if your app must enforce the document restriction.
- `loadURL` loads the URL with the SDK answering authentication challenges (integrated authentication, client certificates); `loadSuccess` carries the body as text, `loadFailure` the error (including HTTP status 400 and above).
- `encrypt` / `decrypt` use `AWController.encrypt` / `decrypt` and need `initSuccess` first.
- `logout`, `changePasscode` and `lockSession` are Android only and reject with `UNSUPPORTED_PLATFORM`.

## Usage

```ts
// Capacitor
import { WS1Sdk, WS1ErrorCode, parseCustomSettings } from 'ws1-sdk-hybrid';
// Cordova: the same API is on window.WS1Sdk after deviceready,
// or: import { WS1Sdk } from 'ws1-sdk-hybrid/cordova';

await WS1Sdk.addListener('lock', () => showLockedUi());
await WS1Sdk.initialize(); // resolves on initSuccess, rejects on initFailure

const { value: user } = await WS1Sdk.getUsername();
const { value: raw } = await WS1Sdk.getCustomSettings();
const settings = parseCustomSettings<{ featureX?: boolean }>(raw);

try {
  await WS1Sdk.openFile({ path: '/data/.../report.pdf' });
} catch (e) {
  if (e.code === WS1ErrorCode.FileNotFound) {
    /* … */
  }
}
```

Every method returns a Promise and fails with a `WS1Error` (`code`, `message`). Events emitted before a listener exists, such as `initSuccess`, are buffered and delivered to the first listener. The full API is in [src/definitions.ts](src/definitions.ts).

### Compatibility with `ws1-sdk-cordova-plugin`

Apps written against `window.plugins.airwatch` (the upstream plugin's callback API) can keep that code:

- **Cordova:** `window.plugins.airwatch` is installed automatically next to `window.WS1Sdk`.
- **Capacitor:** call `installAirwatchCompat()` once at startup.

```ts
import { installAirwatchCompat } from 'ws1-sdk-hybrid';
installAirwatchCompat(); // sets window.plugins.airwatch

window.plugins.airwatch.setSDKEventListener((event, data) => { /* initSuccess, lock, wipe, … */ });
window.plugins.airwatch.username((name) => console.log(name), (err) => console.error(err));
```

`setSDKEventListener` subscribes to every event and starts the SDK. `openFile` failures report `1` (no path) or `2` (file not found), as upstream. Both APIs share one native event channel, so they can be used side by side while migrating.

## Android: where the SDK comes from

Omnissa publishes the Android SDK only on GitHub Packages, and GitHub requires a token there even for public packages. This wrapper resolves it from the first usable source:

1. **Vendored repository (default, no credentials).** Published npm packages include the SDK as a local Maven repository in `android/maven-repo`.
2. **Your proxy.** Set `ws1.mavenRepoUrl` (and `ws1.mavenRepoUser` / `ws1.mavenRepoPassword`), for example an Artifactory remote of GitHub Packages.
3. **GitHub Packages.** Provide a token with the `read:packages` scope in any of these ways:
   - `ws1.github.user` / `ws1.github.token` in `~/.gradle/gradle.properties`
   - the `WS1_GITHUB_USER` / `WS1_GITHUB_TOKEN` environment variables
   - the legacy `github.user` / `github.token` properties
   - `GITHUB_TOKEN` in CI
   - the GitHub CLI's login (`gh auth login`)

If no source is usable, the build stops with these instructions instead of a bare 401. The generic `USERNAME` / `TOKEN` environment variables used by `ws1-sdk-cordova-plugin` are not read: on Windows, `USERNAME` is always the OS login name.

All settings are Gradle properties, and each also has an environment variable:

| Property | Env | Purpose |
|---|---|---|
| `ws1.repository` | `WS1_REPOSITORY` | `auto` (default), `vendored`, `custom`, `github` |
| `ws1.sdkVersion` | `WS1_SDK_VERSION` | Use another SDK version (needs source 2 or 3) |
| `ws1.mavenRepoUrl` / `ws1.mavenRepoUser` / `ws1.mavenRepoPassword` | `WS1_MAVEN_REPO_*` | Custom repository |
| `ws1.github.user` / `ws1.github.token` | `WS1_GITHUB_USER` / `WS1_GITHUB_TOKEN` | GitHub Packages |
| `ws1.useGhCli` / `ws1.ghCliPath` | `WS1_GH_CLI` | GitHub CLI fallback (default on) and its path |
| `ws1.pluginDir` | `WS1_PLUGIN_DIR` | Cordova: location of the installed plugin, if not in `plugins/` or `node_modules/` |

Run `./gradlew ws1Info` (Capacitor: `./gradlew :ws1-sdk-hybrid:ws1Info`) to see which source is used. The SDK coordinates are in [android/ws1-sdk.json](android/ws1-sdk.json).

## iOS: where the SDK comes from

Omnissa publishes the iOS SDK as public GitHub releases, so no credentials are needed and nothing is bundled in the npm package:

- **Swift Package Manager:** `Package.swift` depends on [`iOS-WorkspaceONE-SDK`](https://github.com/euc-releases/iOS-WorkspaceONE-SDK) from 26.11.0, which brings the crypto module (`ws1-crypto-sdk`).
- **CocoaPods (Capacitor and Cordova):** `ios/pods` holds specs for `AWSDK.xcframework` and the crypto module's `fips.xcframework` at 26.11.0. CocoaPods downloads the release archives and checks the SHA-256 published in Omnissa's own `Package.swift` files.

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

### Releasing

The `Release` workflow vendors the SDK, verifies it, packs it, and optionally publishes. It runs on manual dispatch, or on pushing a `v*` tag that matches `package.json`. It needs these repository secrets:

- `WS1_PACKAGES_TOKEN`: a GitHub token with `read:packages`, used to download the Android SDK.
- `NPM_TOKEN`: only needed for publishing.

`npm publish` refuses to run when the vendored repository is missing, incomplete or modified (`scripts/check-vendored-repo.mjs`).

## License

The license for the wrapper code is still to be decided (`UNLICENSED` for now). The bundled Workspace ONE SDK is covered by the Omnissa SDK License Agreement.
