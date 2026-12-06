# Assessment: `ws1-sdk-cordova-plugin` → Cordova + Capacitor wrapper

Status: reviewed, decisions recorded below · Based on `ws1-sdk-cordova-plugin@25.6.1` (npm, published 2025-06-12; 24.12.1 also compared)

## 0. Decisions (2026-12-05)

| Topic | Decision | Notes |
|---|---|---|
| Android credentials fix | **Option A: vendored offline Maven repo** inside the npm package | CI with a `read:packages` token resolves the WS1 dependency tree at release time into `android/maven-repo/`. Consumers need no credentials. Option D (better token handling, no `USERNAME` clash) stays as an opt-in fallback through a gradle property. |
| Distribution | **Public npm** | |
| Capacitor | **7, 8 and 9**. Build against 7; `peerDependencies: "@capacitor/core": ">=7.0.0 <10.0.0"` | Test on 7 and 9. |
| cordova-android | **13+** | Requested 8 is not workable: cordova-android 8.1.0 ships AGP 3.3.0 and Gradle 4.10.3, with no AndroidX. The WS1 SDK needs AGP 8.2.2+, AndroidX, Kotlin and compileSdk 35. cordova-android 13 is AGP 8.3 / Gradle 8.7. |
| cordova-ios | **7+** | Cordova iOS has no SPM support before 8. The plugin downloads the xcframeworks at install time from Omnissa's **public** GitHub releases (no credentials) and checks them against the checksums in upstream `Package.swift`: `AWSDK.xcframework.zip` (146 MB, 26.11.0) and `crypto.xcframework.zip` (1.7 MB, from `euc-releases/ws1-crypto-sdk`). Nothing is vendored in npm for iOS. |
| Capacitor iOS | SPM (Capacitor 7+ default) depending on `euc-releases/iOS-WorkspaceONE-SDK`. A CocoaPods podspec uses the same download approach. | |
| Implementation | Clean-room on public SDK APIs. Nothing copied from the "Omnissa Restricted" upstream sources or bridges. | |
| Relationship to `ws1-sdk-cordova-plugin` (2026-12-05) | **Separate package built directly on the Workspace ONE SDK**, not layered on top of the upstream plugin. | Layering on top would bring back its hard-coded GitHub Packages repository and could not support Capacitor (its Android activity is Cordova-only). Its source cannot be patched ("Omnissa Restricted"). Apps migrate by switching packages. |
| Package name (2026-12-05) | **`ws1-sdk-hybrid`** (npm and Cordova plugin id). Repository name unchanged. | Avoids implying it wraps the upstream plugin. Described as unofficial; no "omnissa"/"workspace-one" in the name. |
| Scoped name (2026-12-06) | **`@lucidaquarian/ws1-sdk-hybrid`** (npm and Cordova plugin id), from 1.0.1. `ws1-sdk-hybrid` 1.0.0 is deprecated. Capacitor iOS package `LucidaquarianWs1SdkHybrid`. | Publishes under the owner's npm scope, like their other packages. |
| Capacitor Android app setup (2026-12-05) | **Option (a):** provide `Ws1Application` / `Ws1BridgeActivity` base classes, with the two one-line app changes documented. No automatic file edits. | |
| Migration (2026-12-05) | **Compatibility layer:** an optional `window.plugins.airwatch` shim with the upstream callback API. | |

## 1. What the upstream plugin actually is

| Item | Finding |
|---|---|
| npm package | `ws1-sdk-cordova-plugin` (3 versions: 24.12.1, 25.6.0, 25.6.1). Cordova-only; no Capacitor support. |
| Package size | **~427 MB unpacked**. 426 MB of that is `lib/ios/AWSDK.xcframework`, dSYMs included. |
| License | "Workspace ONE license" / Omnissa SDK License Agreement. Every source file is headed **"Omnissa Restricted"**. |
| JS layer | `www/airwatch.js`, callback-style, put on `window.plugins.airwatch`. No TypeScript types, no Promises. |
| Android native | 5 Java classes and 13 "command" classes. All SDK calls go through a closed **`WorkspaceOneAndroidSDKBridge.aar`** (~10 KB Kotlin, a single class `com.ws1androidsdkbridge.WorkspaceOneSdkBridge`). |
| Android SDK | Not bundled. It is pulled from **GitHub Packages** (`maven.pkg.github.com/euc-releases/...`). `com.airwatch.android:awnetworklibrary:25.02.1` brings in `airwatchsdk`, `awframework` and others. |
| iOS native | `AWSDKPlugin.m` (Obj-C) calls a closed **`WorkspaceOneSDKBridge.xcframework`** (Swift class `WSOSBridge`), which wraps `AWSDK.xcframework`. Both are vendored in the npm package. |
| iOS SDK upstream | `euc-releases/iOS-WorkspaceONE-SDK` ships **SPM only**: `Package.swift`, binary target `AWSDK` 26.11.0, **iOS 17 minimum**, plus a `ws1-crypto-sdk` package dependency. The Cordova plugin lags behind it (README says 24.11/iOS 16). |

### How the plugin integrates (and why that matters for Capacitor)

Android needs app-level takeover, not just a plugin class:
- `plugin.xml` uses `edit-config` to set `<application android:name="...AWCordovaApplication">`. That class extends the SDK's `AWApplication`. It also changes the launcher to the SDK's `GatewaySplashActivity`.
- `AWCordovaApplication.getMainActivityIntent()` returns **`AWCordovaActivity extends CordovaActivity`**. That activity forwards every lifecycle call (`onCreate/onResume/onPause/onStart/onStop/onActivityResult/onDestroy`) to the SDK's `SDKGatewayActivityDelegate`. It also handles geofencing on resume.
- `AirwatchSDKPlugin` overrides `onReceivedHttpAuthRequest` and `onReceivedClientCertRequest` so the SDK can do integrated auth and client certificates in the WebView. It uses **reflection on private Cordova fields** (`handler`, `request`) to do this.

iOS is lighter: `pluginInitialize` calls `[WSOSBridge startWorkspaceOneSDK]`. The app must also add an `openURL` handler to `AppDelegate` by hand (see the upstream README) and register the `$PACKAGE_NAME.awsdkcallback` URL scheme.

**Consequence:** none of the Android activity, application or WebView-client code works in Capacitor. Capacitor uses `BridgeActivity` and `BridgeWebViewClient`, not `CordovaActivity`. Capacitor's Cordova-compat layer would install the plugin, but the app would not be SDK-managed. The Android integration has to be rewritten for Capacitor whatever else we decide.

## 2. API surface (current state)

| JS method | Android | iOS | Notes |
|---|---|---|---|
| `setSDKEventListener(fn)` | ✅ also **starts** SDK init | ✅ (SDK already started at plugin load) | Init timing differs per platform (see bugs) |
| `setLoadURLEventListener(fn,url)` | ❌ native returns `false` → "invalid action" | ✅ | Also overwrites the global event listener |
| `loadURL(url)` | ❌ same | ✅ | |
| `groupId` / `username` / `serverName` | ✅ | ✅ (`username` can hang) | |
| `allowCopyPaste` / `allowOffline` / `restrictDocumentToApps` | ✅ | ✅ | |
| `allowedApplications` | ✅ (sent as a multipart result) | ✅ | |
| `customSettings` | ✅ | ✅ | Raw string; JS must parse it |
| `isCompromised` | ✅ | ✅ | |
| `registerPushNotificationToken(t)` | ✅ | ✅ | |
| `openFile(path)` | ✅ | ❌ **implementation commented out** | Declared in `.h`, missing in `.m` |

**Exposed natively but missing from JS (low-cost additions):**

| Capability | Android bridge | iOS bridge |
|---|---|---|
| `isCompliant` | ✅ | ✅ (native method exists, JS missing) |
| `isEnrolled` | ✅ | ✅ |
| `encrypt` / `decrypt` (SDK keystore) | ✅ (String) | ✅ (Data) |
| `processMessage` (push payload) | ✅ | — |
| `enableIntegratedAuthentication`, `allowedSitesForIA` | — | ✅ |
| Activity-level `logout()`, `changePasscode()`, `lockSession()`, `isTunnelingEnabled()` | ✅ (protected or public on activity, not reachable from JS) | — |

**Events:** iOS emits `initSuccess, initFailure, wipe, lock, unlock, stopNetworkActivity, resumeNetworkActivity, loadSuccess, loadFailure` (and declares `recievedProfiles`, typo included). Android emits **only** `initSuccess` and `initFailure`.

## 3. Defects found in the upstream code

Android
1. `DLPFileOpenCommand` and `PushNotificationTokenRegistrationCommand` call the SDK **before** they validate input. On empty input they send **two** plugin results (ERROR, then OK).
2. `openFile` never returns the documented error code `2` (file not found).
3. `AWCordovaActivity.getContext()` is `static` and calls itself, so it hits a **StackOverflowError** if anything calls it.
4. The auth and client-certificate overrides cast `cordova.getActivity()` to `AWCordovaActivity` without a check, and use reflection on Cordova internals. That breaks with any other host activity or a future Cordova version.
5. `plugin.xml` sets `android-minSdkVersion=24`, but the gradle file and the AAR require **26**.
6. `build.gradle` is out of date: `buildToolsVersion "28.0.3"`, `dexOptions` (deprecated in AGP 7 and later), and the legacy `com.android.support.constraint` library mixed with AndroidX (needs Jetifier). It also pins two versions of `kotlinx-coroutines-core`, and hard-codes `abiFilters`, which changes the host app's ABI list.
7. Its manifest asks for `READ/WRITE_EXTERNAL_STORAGE` and `READ_PHONE_STATE`, which can cause Play policy and permissions friction.
8. `AWCertificateProvider.java` and `AWPKCS12KeyManager.java` are shipped but never compiled. They depend on the SAP SMP SDK and are dead code.

iOS
9. `openFile` is missing, so JS calls fail ("method not defined") and the callback never fires.
10. `username`: if the stored username is empty, **no result is ever sent**, so the JS callback hangs forever.
11. The SDK starts in `pluginInitialize` (`onload=true`). `initSuccess` can fire **before** JS calls `setPersistentCallback`, and is then sent to a `nil` callback ID and lost. Android has the opposite behaviour: init starts only when the listener is set.

JS
12. `eventListenerErrorCallback` calls `alert()`.
13. There is a single global `sdkEventListener`, and `setLoadURLEventListener` overwrites it.

## 4. The Android credentials problem: root cause

```groovy
maven {
  url = uri("https://maven.pkg.github.com/euc-releases/Android-WorkspaceONE-SDK/")
  credentials {
    username = project.findProperty("github.user") ?: System.getenv("USERNAME")
    password = project.findProperty("github.token") ?: System.getenv("TOKEN")
  }
}
// plus the same for ws1-intelligencesdk-sdk-android
```

- Omnissa calls this a "public Maven repository", but it is **GitHub Packages**. GitHub Packages' Maven registry **requires an authenticated token (`read:packages`) even for public packages**. That is a GitHub platform rule, not something the plugin can switch off. The upstream note (`WorkspaceONE_Android_PublicMavenNote.md`) confirms GitHub Packages is the only distribution channel. It is not on Maven Central.
- **Extra bug:** the env-var fallback reads **`USERNAME`**, and Windows always sets that variable to the OS login name. On Windows the gradle build therefore sends the wrong user and gets a 401 with no clear cause.
- The repository block is hard-coded in the plugin's `build.gradle`, which Cordova applies with `custom="true"`. The app cannot override it cleanly.

### Options to remove the manual step

| # | Approach | Consumer needs credentials? | Trade-offs |
|---|---|---|---|
| A | **Vendored offline Maven repo in our npm package.** At release time, CI with a token resolves the full WS1 dependency tree into `android/maven-repo/` (a `file://` repo). The plugin gradle points at it. | **No** | Best developer experience. Works offline, in CI and on Windows. Adds about 30–60 MB to the package (estimate, to measure). **Redistributes Omnissa binaries**: needs a licence check, though Omnissa already redistributes the iOS SDK through npm. |
| B | **Self-hosted public mirror** (GitHub Pages, S3 or Cloudflare R2 as a static Maven repo), filled by CI | No | Small npm package. Same licence question. We have to run and host the mirror. |
| C | **Company proxy** (Artifactory or Nexus, remote repo pointed at GitHub Packages with one service token) | No for developers; the proxy holds one token | No redistribution issue. Only works inside an organisation that has the proxy. |
| D | **Better credential handling only.** Read `WS1_GITHUB_USER`/`WS1_GITHUB_TOKEN` (no `USERNAME` clash), `~/.gradle/gradle.properties`, or `gh auth token` if present. Fail early with a clear message. Let apps add their own repo or turn ours off. | Yes, but automatic or clear | No legal risk. Fixes the Windows bug and the confusing failures. Does not remove the need for a token. |

**Recommendation:** build **D** in all cases as the fallback. Add **A** as the default if the licence review allows it, otherwise **C** for internal use. Make the repo source configurable through a gradle property so the same package supports all three.

## 5. Proposed architecture

One npm package that installs as a **Capacitor plugin** and as a **Cordova plugin**. Both platforms share one Kotlin/Swift core.

```
ws1-sdk-hybrid/
├─ src/                    TypeScript API (Promise-based, typed), definitions.ts
│   ├─ index.ts            registerPlugin('WS1Sdk', { web })  ← Capacitor
│   └─ cordova.ts          cordova.exec adapter with the same interface
├─ android/                Capacitor Android library
│   ├─ core/               shared Kotlin: Ws1Core (SDKManager calls), events
│   ├─ capacitor/          @CapacitorPlugin class + Ws1BridgeActivity (BridgeActivity + SDK delegate)
│   └─ cordova/            CordovaPlugin class + Ws1CordovaActivity
├─ ios/                    Swift: Ws1Core (AWSDK directly) + CAPPlugin + CDVPlugin adapters
├─ plugin.xml              Cordova manifest
├─ Package.swift / *.podspec  Capacitor iOS (SPM default in Cap 7+, CocoaPods supported)
└─ package.json            "capacitor" + "cordova" keys
```

Key decisions:
- **Do not depend on or copy the upstream plugin.** Its source is marked *Omnissa Restricted*, so copying it is not an option, and depending on it would bring its hard-coded GitHub repo back in. Write a clean wrapper directly on the **public SDK APIs** (`SDKManager`, `SDKContextManager`, `AWApplication`, `SDKGatewayActivityDelegate`, `PushNotificationManager`, `UriOpenerFactory` on Android; `AWController` and related on iOS). The closed bridge layers are thin (one Kotlin class, one Swift class), so dropping them costs little.
- **iOS:** consume `AWSDK` through **SPM from `euc-releases/iOS-WorkspaceONE-SDK`** (and CocoaPods if a podspec is available) instead of vendoring 426 MB. Cordova-iOS SPM support has to be checked against the target cordova-ios version. If it is missing, Cordova falls back to a vendored or downloaded xcframework.
- **Android app takeover:** provide `Ws1Application` (extends `AWApplication`) and an activity per runtime. Capacitor apps change one line in `MainActivity` (`extends Ws1BridgeActivity`) and one manifest attribute. A Capacitor CLI hook can do both automatically. Integrated auth and client certificates go through a custom `BridgeWebViewClient` subclass, with no reflection.
- **Same behaviour on both platforms:** SDK init is explicit (`initialize()`), or auto-init buffers events until a listener is attached. Every call resolves or rejects. Typed events go through `addListener('initSuccess' | 'lock' | 'wipe' | ...)`.
- **Proposed API (v1):** `initialize`, `getGroupId`, `getUsername`, `getServerName`, `allowCopyPaste`, `allowOffline`, `restrictDocumentToApps`, `allowedApplications`, `getCustomSettings` (returned already parsed), `isCompromised`, `isCompliant`, `isEnrolled`, `registerPushToken`, `openFile`, `loadURL` (iOS), `encrypt`/`decrypt`, and Android-only `logout`/`changePasscode`/`lockSession`. Optional thin `window.plugins.airwatch` shim for migrating existing apps.

## 6. Risks and open questions (need your input)

1. **Licensing:** can we redistribute the Android SDK artifacts (option A or B) and publish publicly? This decides the credentials fix. Is the package going to public npm or a private registry?
2. **Version targets:** which WS1 SDK versions? Upstream iOS is 26.11 and needs iOS 17. The Cordova plugin is on 25.x and iOS 16. Which minimum Capacitor version (6? 7?) and cordova-android/cordova-ios versions?
3. **Scope of "most functionality":** is the v1 API above right? Is `loadURL` needed on Android (upstream never had it)?
4. **Upstream compatibility:** do existing apps need the `window.plugins.airwatch` callback API kept?
5. **Testing:** real verification needs a WS1 UEM console, an enrolled device and Intelligent Hub. This container can build and unit-test, but cannot run SDK enrolment end to end. iOS builds need macOS/Xcode.
6. **Credentials for the release pipeline:** a GitHub token with `read:packages` is needed in CI to resolve and vendor the Android artifacts (options A and B).

## 7. Suggested implementation phases

1. Scaffold: TS API and types, package layout for both runtimes, CI (lint, build, unit tests), Android gradle with configurable repo source and option D credential handling.
2. Android core plus Capacitor adapter (Application, BridgeActivity delegate, WebView auth), then the Cordova adapter.
3. iOS core (Swift on AWSDK through SPM) plus Capacitor and Cordova adapters, AppDelegate URL handling.
4. Credentials fix A/B/C (after the licence decision), with a release script that vendors artifacts.
5. Example apps (Capacitor and Cordova), migration guide from `ws1-sdk-cordova-plugin`, docs, publishing.
