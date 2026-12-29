import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkVendoredRepo } from '../../scripts/check-vendored-repo.mjs';
import { VendorError, vendor } from '../../scripts/vendor-android-maven.mjs';
import { formatLock, lockFromManifest } from '../../scripts/pin-vendored-repo.mjs';

/** Pins the vendored files, as the maintainer does after reviewing them. */
const pin = (androidDir, result) =>
  fs.writeFileSync(path.join(androidDir, 'ws1-sdk.lock.json'), formatLock(lockFromManifest(result)));

const TOKEN = 'good-token';
const pom = (g, a, v, body = '') =>
  `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0"><modelVersion>4.0.0</modelVersion>
<groupId>${g}</groupId><artifactId>${a}</artifactId><version>${v}</version>${body}</project>`;

// path (under /repoA or /repoB) -> body
const repoA = {
  // Gradle-metadata module: depends on awframework (WS1) and androidx.core (public).
  'com/airwatch/android/awnetworklibrary/1.0.0/awnetworklibrary-1.0.0.pom': pom(
    'com.airwatch.android',
    'awnetworklibrary',
    '1.0.0',
    '<packaging>aar</packaging>',
  ),
  'com/airwatch/android/awnetworklibrary/1.0.0/awnetworklibrary-1.0.0.module': JSON.stringify({
    formatVersion: '1.1',
    variants: [
      {
        name: 'releaseRuntimeElements',
        files: [{ name: 'awnetworklibrary-1.0.0.aar', url: 'awnetworklibrary-1.0.0.aar' }],
        dependencies: [
          { group: 'com.airwatch.android', module: 'awframework', version: { requires: '1.0.0' } },
          { group: 'androidx.core', module: 'core', version: { requires: '1.0.0' } },
          { group: 'com.airwatch.android', module: 'ranged', version: { requires: '[1.0,2.0)' } },
          { group: 'com.airwatch.act', module: 'featuremodule-android', version: { requires: '2.0.2' } },
        ],
      },
      {
        name: 'jvmElements',
        'available-at': {
          url: '../../awkotlin/1.0.0/awkotlin-1.0.0.module',
          group: 'com.airwatch.android',
          module: 'awkotlin',
          version: '1.0.0',
        },
      },
    ],
  }),
  'com/airwatch/android/awnetworklibrary/1.0.0/awnetworklibrary-1.0.0.aar': 'AAR-network',
  'com/airwatch/android/awkotlin/1.0.0/awkotlin-1.0.0.pom': pom('com.airwatch.android', 'awkotlin', '1.0.0'),
  'com/airwatch/android/awkotlin/1.0.0/awkotlin-1.0.0.jar': 'JAR-kotlin',
  // POM-only module with a WS1 parent providing a property and dependencyManagement.
  'com/airwatch/android/parent/1.0.0/parent-1.0.0.pom': pom(
    'com.airwatch.android',
    'parent',
    '1.0.0',
    `<packaging>pom</packaging>
     <properties><sdk.version>1.0.0</sdk.version></properties>
     <dependencyManagement><dependencies>
       <dependency><groupId>com.vmware.ws1</groupId><artifactId>intel</artifactId><version>2.0.0</version></dependency>
     </dependencies></dependencyManagement>`,
  ),
  'com/airwatch/android/awframework/1.0.0/awframework-1.0.0.pom': `<?xml version="1.0"?>
<project><modelVersion>4.0.0</modelVersion>
<!-- a comment with <tags> inside -->
<parent><groupId>com.airwatch.android</groupId><artifactId>parent</artifactId><version>1.0.0</version></parent>
<artifactId>awframework</artifactId><packaging>aar</packaging>
<dependencies>
  <dependency><groupId>\${project.groupId}</groupId><artifactId>airwatchsdk</artifactId><version>\${sdk.version}</version></dependency>
  <dependency><groupId>com.vmware.ws1</groupId><artifactId>intel</artifactId></dependency>
  <dependency><groupId>junit</groupId><artifactId>junit</artifactId><version>4.13</version><scope>test</scope></dependency>
  <dependency><groupId>com.airwatch.android</groupId><artifactId>optional-thing</artifactId><version>1.0.0</version><optional>true</optional></dependency>
  <dependency><groupId>org.jetbrains.kotlin</groupId><artifactId>kotlin-stdlib</artifactId><version>1.8.22</version><scope>runtime</scope></dependency>
</dependencies></project>`,
  'com/airwatch/android/awframework/1.0.0/awframework-1.0.0.aar': 'AAR-framework',
  // Declares aar packaging but only a jar exists: falls back to the jar.
  'com/airwatch/android/airwatchsdk/1.0.0/airwatchsdk-1.0.0.pom': pom(
    'com.airwatch.android',
    'airwatchsdk',
    '1.0.0',
    '<packaging>aar</packaging>',
  ),
  'com/airwatch/android/airwatchsdk/1.0.0/airwatchsdk-1.0.0.jar': 'JAR-sdk',
};
// Module metadata lists only a non-conventional file name; the POM (which Gradle may
// use instead) expects featuremodule-android-2.0.2.aar, which is not in the repo.
Object.assign(repoA, {
  'com/airwatch/act/featuremodule-android/2.0.2/featuremodule-android-2.0.2.pom': pom(
    'com.airwatch.act',
    'featuremodule-android',
    '2.0.2',
    '<packaging>aar</packaging>',
  ),
  'com/airwatch/act/featuremodule-android/2.0.2/featuremodule-android-2.0.2.module': JSON.stringify({
    formatVersion: '1.1',
    variants: [
      {
        name: 'releaseVariantReleaseRuntimePublication',
        files: [{ name: 'featuremodule-android-release.aar', url: 'featuremodule-android-release.aar' }],
      },
      {
        name: 'releaseVariantReleaseSourcePublication',
        files: [{ name: 'featuremodule-android-2.0.2-sources.jar', url: 'featuremodule-android-2.0.2-sources.jar' }],
      },
    ],
  }),
  'com/airwatch/act/featuremodule-android/2.0.2/featuremodule-android-release.aar': 'AAR-feature',
});

const repoB = {
  'com/vmware/ws1/intel/2.0.0/intel-2.0.0.pom': pom('com.vmware.ws1', 'intel', '2.0.0', '<packaging>aar</packaging>'),
  'com/vmware/ws1/intel/2.0.0/intel-2.0.0.aar': 'AAR-intel',
};

let server;
let base;
const requests = [];
let tmp;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    requests.push(req.url);
    const expected = `Basic ${Buffer.from(`u:${TOKEN}`).toString('base64')}`;
    if (req.headers.authorization !== expected) {
      res.writeHead(401).end();
      return;
    }
    const [, repo, ...rest] = req.url.split('/');
    const files = repo === 'repoA' ? repoA : repo === 'repoB' ? repoB : {};
    const body = files[rest.join('/')];
    if (body === undefined) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200).end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ws1-vendor-'));
});

afterAll(async () => {
  await new Promise((r) => server.close(r));
  fs.rmSync(tmp, { recursive: true, force: true });
});

const manifest = () => ({
  version: '1.0.0',
  repositories: [`${base}/repoA/`, `${base}/repoB`],
  sdk: [{ notation: 'com.airwatch.android:awnetworklibrary' }],
  extra: [],
});

describe('vendor-android-maven', () => {
  it('vendors WS1-hosted artifacts transitively and records public ones as external', async () => {
    const outDir = path.join(tmp, 'repo1');
    fs.mkdirSync(outDir);
    fs.writeFileSync(path.join(outDir, '.gitkeep'), '');
    fs.writeFileSync(path.join(outDir, 'stale.txt'), 'old');
    const result = await vendor({ manifest: manifest(), outDir, token: TOKEN, user: 'u' });

    expect(result.artifacts.map((a) => a.gav)).toEqual([
      'com.airwatch.act:featuremodule-android:2.0.2',
      'com.airwatch.android:airwatchsdk:1.0.0',
      'com.airwatch.android:awframework:1.0.0',
      'com.airwatch.android:awkotlin:1.0.0',
      'com.airwatch.android:awnetworklibrary:1.0.0',
      'com.airwatch.android:parent:1.0.0',
      'com.vmware.ws1:intel:2.0.0',
    ]);
    expect(result.external).toEqual(['androidx.core:core:1.0.0', 'org.jetbrains.kotlin:kotlin-stdlib:1.8.22']);
    expect(result.warnings.some((w) => w.includes('version range'))).toBe(true);
    // test-scoped and optional dependencies are not followed at all
    expect(requests.some((u) => u.includes('junit') || u.includes('optional-thing'))).toBe(false);

    const file = (p) => path.join(outDir, p);
    expect(
      fs.readFileSync(file('com/airwatch/android/awnetworklibrary/1.0.0/awnetworklibrary-1.0.0.aar'), 'utf8'),
    ).toBe('AAR-network');
    expect(fs.existsSync(file('com/airwatch/android/awnetworklibrary/1.0.0/awnetworklibrary-1.0.0.module'))).toBe(true);
    expect(fs.readFileSync(file('com/airwatch/android/airwatchsdk/1.0.0/airwatchsdk-1.0.0.jar'), 'utf8')).toBe(
      'JAR-sdk',
    );
    expect(fs.existsSync(file('com/airwatch/android/parent/1.0.0/parent-1.0.0.pom'))).toBe(true);
    expect(fs.existsSync(file('com/vmware/ws1/intel/2.0.0/intel-2.0.0.aar'))).toBe(true);
    // The POM's conventional file is created from the module's only aar.
    const feature = 'com/airwatch/act/featuremodule-android/2.0.2/';
    expect(fs.readFileSync(file(`${feature}featuremodule-android-release.aar`), 'utf8')).toBe('AAR-feature');
    expect(fs.readFileSync(file(`${feature}featuremodule-android-2.0.2.aar`), 'utf8')).toBe('AAR-feature');
    expect(result.warnings.some((w) => w.includes('featuremodule-android-2.0.2-sources.jar is missing'))).toBe(true);
    // Files are recorded once even when both the module and the POM name them.
    const network = result.artifacts.find((a) => a.gav === 'com.airwatch.android:awnetworklibrary:1.0.0');
    expect(network.files.map((f) => f.name)).toEqual([
      'awnetworklibrary-1.0.0.aar',
      'awnetworklibrary-1.0.0.module',
      'awnetworklibrary-1.0.0.pom',
    ]);
    expect(fs.existsSync(file('stale.txt'))).toBe(false);
    expect(fs.existsSync(file('.gitkeep'))).toBe(true);

    const intel = result.artifacts.find((a) => a.gav === 'com.vmware.ws1:intel:2.0.0');
    const aar = intel.files.find((f) => f.name === 'intel-2.0.0.aar');
    expect(aar.sha256).toBe(crypto.createHash('sha256').update('AAR-intel').digest('hex'));
    const written = JSON.parse(fs.readFileSync(file('ws1-vendor-manifest.json'), 'utf8'));
    expect(written.version).toBe('1.0.0');
  });

  it('passes the integrity check, and detects tampering and version drift', async () => {
    const androidDir = path.join(tmp, 'android');
    const outDir = path.join(androidDir, 'maven-repo');
    fs.mkdirSync(outDir, { recursive: true });
    const m = manifest();
    fs.writeFileSync(path.join(androidDir, 'ws1-sdk.json'), JSON.stringify(m));
    const result = await vendor({ manifest: m, outDir, token: TOKEN, user: 'u' });
    expect(checkVendoredRepo(androidDir)[0]).toMatch(/ws1-sdk\.lock\.json is missing/);
    pin(androidDir, result);
    expect(checkVendoredRepo(androidDir)).toEqual([]);

    fs.writeFileSync(path.join(outDir, 'com/vmware/ws1/intel/2.0.0/intel-2.0.0.aar'), 'tampered');
    fs.rmSync(path.join(outDir, 'com/airwatch/android/awkotlin/1.0.0/awkotlin-1.0.0.jar'));
    fs.writeFileSync(path.join(androidDir, 'ws1-sdk.json'), JSON.stringify({ ...m, version: '9.9.9' }));
    const problems = checkVendoredRepo(androidDir);
    expect(problems).toEqual(
      expect.arrayContaining([
        'vendored SDK is 1.0.0 but android/ws1-sdk.json wants 9.9.9',
        'com.airwatch.android:awnetworklibrary:9.9.9 is not vendored',
        'checksum mismatch for com/vmware/ws1/intel/2.0.0/intel-2.0.0.aar',
        'missing com/airwatch/android/awkotlin/1.0.0/awkotlin-1.0.0.jar',
      ]),
    );

    // Files the manifest does not list, and a path that exists only in another case (what a
    // case-insensitive file system leaves of two artifacts that differ only in case).
    fs.writeFileSync(path.join(outDir, 'com/vmware/ws1/intel/2.0.0/extra.jar'), 'x');
    const intel = path.join(outDir, 'com/vmware/ws1/intel');
    fs.renameSync(intel, path.join(outDir, 'com/vmware/ws1/Intel'));
    const later = checkVendoredRepo(androidDir);
    expect(later).toEqual(
      expect.arrayContaining([
        'com/vmware/ws1/Intel/2.0.0/extra.jar is not in the vendor manifest',
        expect.stringMatching(
          /^missing com\/vmware\/ws1\/intel\/2\.0\.0\/intel-2\.0\.0\.aar \(found com\/vmware\/ws1\/Intel\/.*case-sensitive/,
        ),
      ]),
    );
  });

  it('refuses unsafe Maven coordinates', async () => {
    const outDir = path.join(tmp, 'repo-unsafe');
    const m = { ...manifest(), sdk: [{ notation: 'com.airwatch.android:../../../escaped' }] };
    await expect(vendor({ manifest: m, outDir, token: TOKEN, user: 'u' })).rejects.toThrow(/unsafe Maven coordinate/);
  });

  it('fails the integrity check when a binary could not be vendored', async () => {
    const androidDir = path.join(tmp, 'android-missing-binary');
    const outDir = path.join(androidDir, 'maven-repo');
    fs.mkdirSync(outDir, { recursive: true });
    const m = manifest();
    fs.writeFileSync(path.join(androidDir, 'ws1-sdk.json'), JSON.stringify(m));
    pin(androidDir, await vendor({ manifest: m, outDir, token: TOKEN, user: 'u' }));
    const manifestFile = path.join(outDir, 'ws1-vendor-manifest.json');
    const written = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    written.warnings.push("com.example:lib:1.0.0: no aar/jar file found for packaging 'aar'");
    fs.writeFileSync(manifestFile, JSON.stringify(written));
    expect(checkVendoredRepo(androidDir)).toEqual(["com.example:lib:1.0.0: no aar/jar file found for packaging 'aar'"]);
  });

  it('refuses files that differ from the pinned checksums', async () => {
    const androidDir = path.join(tmp, 'android-pinned');
    const outDir = path.join(androidDir, 'maven-repo');
    fs.mkdirSync(outDir, { recursive: true });
    const m = manifest();
    fs.writeFileSync(path.join(androidDir, 'ws1-sdk.json'), JSON.stringify(m));
    const result = await vendor({ manifest: m, outDir, token: TOKEN, user: 'u' });
    const lock = lockFromManifest(result);
    const aar = 'com/vmware/ws1/intel/2.0.0/intel-2.0.0.aar';
    const pom = 'com/vmware/ws1/intel/2.0.0/intel-2.0.0.pom';
    // The package was replaced upstream after it was pinned: the manifest and the file agree,
    // but not with the lock.
    lock.files[aar] = '0'.repeat(64);
    delete lock.files[pom];
    lock.files['com/example/gone/1.0/gone-1.0.jar'] = '1'.repeat(64);
    fs.writeFileSync(path.join(androidDir, 'ws1-sdk.lock.json'), formatLock(lock));
    expect(checkVendoredRepo(androidDir).sort()).toEqual(
      [
        `${aar} differs from the checksum pinned in android/ws1-sdk.lock.json`,
        `${pom} is not pinned in android/ws1-sdk.lock.json`,
        'com/example/gone/1.0/gone-1.0.jar is pinned but was not vendored',
      ].sort(),
    );

    fs.writeFileSync(
      path.join(androidDir, 'ws1-sdk.lock.json'),
      formatLock({ ...lockFromManifest(result), version: '0.9.0' }),
    );
    expect(checkVendoredRepo(androidDir)[0]).toMatch(/pins SDK 0\.9\.0, not 1\.0\.0/);
  });

  it('reports a missing vendored repo', () => {
    const androidDir = path.join(tmp, 'empty-android');
    fs.mkdirSync(androidDir);
    fs.writeFileSync(path.join(androidDir, 'ws1-sdk.json'), JSON.stringify(manifest()));
    expect(checkVendoredRepo(androidDir)[0]).toMatch(/ws1-vendor-manifest\.json is missing/);
  });

  it('fails clearly on a bad token', async () => {
    const outDir = path.join(tmp, 'repo2');
    await expect(vendor({ manifest: manifest(), outDir, token: 'bad', user: 'u' })).rejects.toThrow(/read:packages/);
  });

  it('requires a token', async () => {
    await expect(vendor({ manifest: manifest(), outDir: path.join(tmp, 'x'), token: '' })).rejects.toBeInstanceOf(
      VendorError,
    );
  });

  it('fails when the SDK root is not in any WS1 repository', async () => {
    const m = { ...manifest(), version: '0.0.1' };
    await expect(vendor({ manifest: m, outDir: path.join(tmp, 'repo3'), token: TOKEN, user: 'u' })).rejects.toThrow(
      /Not found in any WS1 repository: com\.airwatch\.android:awnetworklibrary:0\.0\.1/,
    );
  });
});

describe('android/ws1-sdk.lock.json', () => {
  const android = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../android');
  const sdk = JSON.parse(fs.readFileSync(path.join(android, 'ws1-sdk.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(android, 'ws1-sdk.lock.json'), 'utf8'));

  it('pins the SDK version of ws1-sdk.json', () => {
    expect(lock.version).toBe(sdk.version);
    expect(Object.keys(lock.files).length).toBeGreaterThan(0);
    for (const sha of Object.values(lock.files)) expect(sha).toMatch(/^[0-9a-f]{64}$/);
  });

  it('only has groups that the repository filter lets through', () => {
    for (const file of Object.keys(lock.files)) {
      const group = file.split('/').slice(0, -3).join('.');
      expect(
        sdk.repositoryGroups.some((g) => group === g || group.startsWith(`${g}.`)),
        `${file} (group ${group})`,
      ).toBe(true);
    }
  });
});
