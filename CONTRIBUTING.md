# Contributing to @lucidaquarian/ws1-sdk-hybrid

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

## Releasing

The `Release` workflow vendors the Android SDK, verifies it and packs the package in one job, then publishes the tarball from a second job that runs no project code and is the only one with npm credentials. It publishes on a pushed `v*` tag that matches `package.json`, or on a manual run on such a tag with "publish" checked. A manual run on a branch only builds the tarball. It needs:

- `WS1_PACKAGES_TOKEN` (repository secret): a GitHub token with `read:packages`, used to download the Android SDK.
- For publishing, either npm trusted publishing configured for `release.yml` and the `release` environment on npmjs.com (preferred, no token), or an `NPM_TOKEN` secret in the `release` environment. Trusted publishing can only be configured once the package exists on npm, so the first version is published with `NPM_TOKEN`; that token must be allowed to create packages in the `@lucidaquarian` scope.

To release:

1. Update `version` in `package.json`, `package-lock.json` and `plugin.xml` (a test checks they match), and add the changes to `CHANGELOG.md`.
2. Merge to `master`, then push a tag `v<version>` on that commit. Versions with a pre-release part (`1.1.0-rc.1`) are published under the `next` dist-tag, others under `latest`.

`npm publish` refuses to run when the vendored repository is missing, incomplete, modified, or differs from the checksums pinned in `android/ws1-sdk.lock.json` (`scripts/check-vendored-repo.mjs`).

To move to a new Android SDK version:

1. Change `version` in `android/ws1-sdk.json`.
2. Run `npm run vendor:android` (needs `WS1_GITHUB_TOKEN`).
3. Review the result in `android/maven-repo/ws1-vendor-manifest.json`. Check the new groups against `repositoryGroups`.
4. Run `node scripts/pin-vendored-repo.mjs --write` and commit `android/ws1-sdk.lock.json`. CI prints the same lock in the `Capacitor * Android library` jobs, so you can compare it with an independent download.

The workflows pin every GitHub Action to a commit; Dependabot (`.github/dependabot.yml`) proposes updates.
