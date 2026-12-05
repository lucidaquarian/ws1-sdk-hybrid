#!/usr/bin/env node
// Pins the SHA-256 of every file in the vendored Android SDK (android/maven-repo) in
// android/ws1-sdk.lock.json. check-vendored-repo.mjs (run before every publish) then refuses
// a vendored repository whose files differ from the pinned ones, so a package replaced on
// GitHub Packages cannot reach npm unnoticed.
//
// When the SDK version changes: vendor it, review the result, then run
//   node scripts/pin-vendored-repo.mjs --write
// and commit the lock file. Without --write, prints the lock to stdout.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LOCK_NAME = 'ws1-sdk.lock.json';

/** Builds the lock from the vendor manifest: { version, files: { path: sha256 } }. */
export function lockFromManifest(manifest) {
  const files = {};
  for (const artifact of manifest.artifacts ?? []) {
    const [group, name, version] = artifact.gav.split(':');
    const dir = [...group.split('.'), name, version].join('/');
    for (const f of artifact.files) files[`${dir}/${f.name}`] = f.sha256;
  }
  const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b)));
  return { version: manifest.version, files: sorted };
}

export function formatLock(lock) {
  return `${JSON.stringify(lock, null, 2)}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const androidDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../android');
  const manifestPath = path.join(androidDir, 'maven-repo', 'ws1-vendor-manifest.json');
  if (!fs.existsSync(manifestPath)) {
    console.error(`error: ${manifestPath} is missing: run npm run vendor:android first`);
    process.exit(1);
  }
  const lock = lockFromManifest(JSON.parse(fs.readFileSync(manifestPath, 'utf8')));
  if (process.argv.includes('--write')) {
    fs.writeFileSync(path.join(androidDir, LOCK_NAME), formatLock(lock));
    console.log(`Pinned ${Object.keys(lock.files).length} files for SDK ${lock.version} in android/${LOCK_NAME}.`);
  } else {
    process.stdout.write(formatLock(lock));
  }
}
