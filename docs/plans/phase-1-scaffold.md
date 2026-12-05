# Phase 1: scaffold

Goal: one npm package (`ws1-sdk-wrapper`) that installs as a Capacitor 7–9 plugin and as a Cordova plugin (cordova-android 13+, cordova-ios 7+). It has a typed Promise API, Android dependency resolution that needs no credentials (vendored Maven repo, option A), the release tooling that fills that repo, and CI. SDK behaviour comes in phase 2 (Android) and phase 3 (iOS). The native classes in this phase are stubs that reject with `NOT_IMPLEMENTED`.

## Deliverables

1. **Package layout and build**
   - `package.json` has `capacitor` and `cordova` keys, `@capacitor/core` as an optional peer (`>=7 <10`), and `cordovaDependencies`/`engines` for cordova-android 13+ and cordova-ios 7+.
   - `tsc` → `dist/esm` (Capacitor ESM entry and types). `rollup` → `dist/plugin.cjs.js` and `dist/plugin.js` (Capacitor), and `dist/cordova/ws1sdk.js` (Cordova `js-module`, with no Capacitor import).
2. **TypeScript API** (`src/definitions.ts`)
   - `WS1SdkPlugin` interface, the event map, `WS1ErrorCode`, and a `parseCustomSettings` helper.
   - Capacitor entry (`registerPlugin('WS1Sdk')`) plus a web implementation that rejects with `UNAVAILABLE`.
   - Cordova adapter on `cordova.exec` with the same interface: one persistent event channel, listener handles, and native error objects mapped to `WS1Error`.
3. **Android dependency resolution** (`android/ws1-repositories.gradle`, shared by both runtimes). Repository sources, in order:
   1. Vendored repo `android/maven-repo` (option A, the default for published packages).
   2. A custom repo from `ws1.mavenRepoUrl` / `WS1_MAVEN_REPO_URL` (company proxy, option C).
   3. GitHub Packages (option D). Credentials come from `ws1.github.user`/`ws1.github.token`, `WS1_GITHUB_USER`/`WS1_GITHUB_TOKEN`, the legacy `github.user`/`github.token`, or `gh auth token`. The Windows `USERNAME`/`TOKEN` environment variables are **never** read.

   If no source is usable, the build fails with a clear message instead of an opaque 401.
4. **Vendoring tool** (`scripts/vendor-android-maven.mjs`)
   - Starting from `android/ws1-sdk.json`, it walks Gradle module metadata or the POM (parents, properties, `available-at`).
   - It downloads only the artifacts that exist in the WS1 GitHub Packages repos. Anything else is assumed public (Google or Maven Central).
   - It writes them into a local Maven layout, plus `ws1-vendor-manifest.json` with sha256 hashes.
5. **Native stubs**
   - Capacitor Android plugin (Kotlin), Cordova Android plugin (Kotlin), `plugin.xml`, Capacitor Android `build.gradle`, and the Cordova gradle reference.
   - iOS (`Package.swift`, podspec, Cordova iOS and the xcframework download hook) is deferred to phase 3.
6. **CI** (`.github/workflows/ci.yml`): lint, typecheck, unit tests, build, Gradle script tests, `npm pack` dry run. The Android library build runs when the `WS1_PACKAGES_TOKEN` secret is present.
   **Release** (`.github/workflows/release.yml`): vendor (with the token), build, pack, then an optional `npm publish` with `NPM_TOKEN`.

## Verification available in this environment

- Unit tests (vitest) for the Cordova adapter, the web implementation, the helpers, and the vendoring script against a local HTTP fixture server that enforces auth.
- Gradle repository-script tests run on a plain Gradle project with `--offline`: vendored repo resolves; the custom URL is used; GitHub Packages without credentials fails with the clear message; `USERNAME` is ignored.
- Not available here: the Android SDK (so no AGP library build) and macOS/Xcode. Those run in CI or on a developer machine.
