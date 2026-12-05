# ws1-sdk-hybrid

Unofficial Capacitor and Cordova wrapper for the Omnissa Workspace ONE SDK. Published packages build on Android **without GitHub credentials**.

> **Not affiliated with or endorsed by Omnissa.** The Workspace ONE SDK binaries that ship in or are downloaded by this package are subject to the [Omnissa SDK License Agreement](https://www.omnissa.com/omnissa-sdk-agreement/).

## Status

- **Android (phase 2):** implemented on Workspace ONE SDK 25.02.1. CI builds it against the real SDK; it has not been tested on a device yet.
- **iOS (phase 3):** not started. Every method rejects with `NOT_IMPLEMENTED`.

See [docs/ASSESSMENT.md](docs/ASSESSMENT.md) and [docs/plans](docs/plans).

| Runtime | Supported versions |
|---|---|
| Capacitor | 7, 8, 9 |
| cordova-android | 13+ |
| cordova-ios | 7+ (phase 3) |
| Android | API 26+ (Workspace ONE SDK requirement) |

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
