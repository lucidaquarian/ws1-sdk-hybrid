#!/usr/bin/env node
// prepublishOnly guard: refuses to publish unless android/maven-repo holds a
// complete vendored SDK matching android/ws1-sdk.json. Set
// WS1_ALLOW_UNVENDORED=1 to pack a development build without it.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function checkVendoredRepo(androidDir) {
  const problems = [];
  const sdk = JSON.parse(fs.readFileSync(path.join(androidDir, 'ws1-sdk.json'), 'utf8'));
  const repo = path.join(androidDir, 'maven-repo');
  const manifestPath = path.join(repo, 'ws1-vendor-manifest.json');
  if (!fs.existsSync(manifestPath)) return [`${manifestPath} is missing: run npm run vendor:android`];
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (manifest.version !== sdk.version) {
    problems.push(`vendored SDK is ${manifest.version} but android/ws1-sdk.json wants ${sdk.version}`);
  }
  for (const entry of sdk.sdk) {
    const gav = `${entry.notation}:${sdk.version}`;
    if (!manifest.artifacts?.some((a) => a.gav === gav)) problems.push(`${gav} is not vendored`);
  }
  // A missing .aar/.jar would make every app build fail; other warnings (sources jars,
  // optional dependencies) are reported by the vendor run.
  for (const w of manifest.warnings ?? []) {
    if (/: no \S+ file found for packaging/.test(w)) problems.push(w);
  }
  for (const artifact of manifest.artifacts ?? []) {
    const [group, name, version] = artifact.gav.split(':');
    const dir = path.join(repo, ...group.split('.'), name, version);
    for (const f of artifact.files) {
      const file = path.join(dir, f.name);
      if (!fs.existsSync(file)) {
        problems.push(`missing ${path.relative(repo, file)}`);
        continue;
      }
      const sha = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
      if (sha !== f.sha256) problems.push(`checksum mismatch for ${path.relative(repo, file)}`);
    }
  }
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const androidDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../android');
  const problems = checkVendoredRepo(androidDir);
  if (problems.length > 0) {
    if (process.env.WS1_ALLOW_UNVENDORED === '1') {
      console.warn('warning: publishing WITHOUT a complete vendored Android SDK:\n  ' + problems.join('\n  '));
    } else {
      console.error('error: the vendored Android SDK is incomplete:\n  ' + problems.join('\n  '));
      console.error('Run `npm run vendor:android` (needs WS1_GITHUB_TOKEN) or set WS1_ALLOW_UNVENDORED=1.');
      process.exit(1);
    }
  } else {
    console.log('Vendored Android SDK verified.');
  }
}
