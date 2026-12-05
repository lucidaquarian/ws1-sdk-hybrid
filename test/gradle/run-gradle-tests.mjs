// Exercises android/ws1-repositories.gradle with real Gradle (offline) on a plain
// java-library project, so no Android SDK is needed. Run: npm run test:gradle
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const workRoot = path.join(here, 'work');
const GRADLE = process.env.GRADLE || 'gradle';

const FIXTURE_MANIFEST = {
  version: '1.0.0',
  repositories: ['https://maven.pkg.github.com/example/never-contacted'],
  sdk: [{ notation: 'com.airwatch.android:fake', excludes: [] }],
  extra: [],
};

let counter = 0;

function writeFakeArtifact(repoDir, version = '1.0.0') {
  const dir = path.join(repoDir, 'com/airwatch/android/fake', version);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, `fake-${version}.pom`),
    `<?xml version="1.0"?><project><modelVersion>4.0.0</modelVersion><groupId>com.airwatch.android</groupId><artifactId>fake</artifactId><version>${version}</version><packaging>jar</packaging></project>`,
  );
  // An empty zip is a valid jar for resolution purposes.
  fs.writeFileSync(
    path.join(dir, `fake-${version}.jar`),
    Buffer.from([0x50, 0x4b, 0x05, 0x06, ...new Array(18).fill(0)]),
  );
}

/**
 * Creates a project. `vendored`: write a vendored repo with that version.
 * `multi`: app project that depends on a :lib project which applies the script.
 */
function makeProject({ vendored = null, multi = false, manifest = FIXTURE_MANIFEST } = {}) {
  const dir = path.join(workRoot, `p${++counter}`);
  fs.rmSync(dir, { recursive: true, force: true });
  const pluginAndroid = path.join(dir, 'plugin/android');
  fs.mkdirSync(pluginAndroid, { recursive: true });
  fs.copyFileSync(
    path.join(repoRoot, 'android/ws1-repositories.gradle'),
    path.join(pluginAndroid, 'ws1-repositories.gradle'),
  );
  fs.writeFileSync(path.join(pluginAndroid, 'ws1-sdk.json'), JSON.stringify(manifest));
  if (vendored) {
    const repo = path.join(pluginAndroid, 'maven-repo');
    writeFakeArtifact(repo, vendored);
    fs.writeFileSync(path.join(repo, 'ws1-vendor-manifest.json'), JSON.stringify({ version: vendored }));
  }
  const printTask = `
tasks.register('printClasspath') {
  def files = configurations.runtimeClasspath
  doLast { files.each { println "CP:" + it.name } }
}`;
  if (multi) {
    fs.writeFileSync(path.join(dir, 'settings.gradle'), "rootProject.name = 'root'\ninclude ':app', ':lib'\n");
    fs.writeFileSync(path.join(dir, 'build.gradle'), '');
    fs.mkdirSync(path.join(dir, 'lib'));
    fs.mkdirSync(path.join(dir, 'app'));
    fs.writeFileSync(
      path.join(dir, 'lib/build.gradle'),
      `plugins { id 'java-library' }
ext.ws1ApplyRepositoriesToAllProjects = true
apply from: "\${rootDir}/plugin/android/ws1-repositories.gradle"
`,
    );
    // The app has no repositories of its own, like a Capacitor app resolving a plugin's deps.
    fs.writeFileSync(
      path.join(dir, 'app/build.gradle'),
      `plugins { id 'java' }
evaluationDependsOn(':lib')
dependencies { implementation project(':lib') }
${printTask}`,
    );
  } else {
    fs.writeFileSync(path.join(dir, 'settings.gradle'), "rootProject.name = 'single'\n");
    fs.writeFileSync(
      path.join(dir, 'build.gradle'),
      `plugins { id 'java-library' }
apply from: 'plugin/android/ws1-repositories.gradle'
${printTask}`,
    );
  }
  return dir;
}

const SCRUBBED_ENV = [
  'WS1_REPOSITORY',
  'WS1_SDK_VERSION',
  'WS1_MAVEN_REPO_URL',
  'WS1_MAVEN_REPO_USER',
  'WS1_MAVEN_REPO_PASSWORD',
  'WS1_GITHUB_USER',
  'WS1_GITHUB_TOKEN',
  'GITHUB_TOKEN',
  'GITHUB_ACTOR',
  'WS1_SKIP_SDK',
];

function gradle(dir, args, { env = {} } = {}) {
  const baseEnv = { ...process.env };
  for (const k of SCRUBBED_ENV) delete baseEnv[k];
  // These must never be used as credentials.
  baseEnv.USERNAME = 'windows-login-name';
  baseEnv.TOKEN = 'unrelated-token';
  const res = spawnSync(GRADLE, ['--offline', '--console=plain', '-q', ...args], {
    cwd: dir,
    env: { ...baseEnv, ...env },
    encoding: 'utf8',
  });
  return { code: res.status, out: `${res.stdout}\n${res.stderr}` };
}

function info(dir, args = [], opts) {
  const r = gradle(dir, ['ws1Info', ...args], opts);
  assert.equal(r.code, 0, r.out);
  return r.out;
}

const NO_GH = ['-Pws1.useGhCli=false'];

test('auto mode uses the vendored repo and resolves the SDK without credentials', () => {
  const dir = makeProject({ vendored: '1.0.0' });
  const r = gradle(dir, ['printClasspath', ...NO_GH]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /CP:fake-1\.0\.0\.jar/);
  assert.match(info(dir, NO_GH), /Repository sources:\s+vendored$/m);
});

test('a missing gh executable is ignored', () => {
  const dir = makeProject();
  const r = gradle(dir, ['help', '-Pws1.ghCliPath=/nonexistent/gh']);
  assert.notEqual(r.code, 0);
  assert.match(r.out, /cannot resolve the Workspace ONE Android SDK/);
});

test('auto mode without any source fails with guidance and ignores USERNAME/TOKEN', () => {
  const dir = makeProject();
  const r = gradle(dir, ['help', ...NO_GH]);
  assert.notEqual(r.code, 0);
  assert.match(r.out, /cannot resolve the Workspace ONE Android SDK: no vendored SDK is bundled/);
  assert.match(r.out, /read:packages/);
  assert.doesNotMatch(r.out, /windows-login-name|unrelated-token/);
});

test('WS1_GITHUB_TOKEN enables GitHub Packages', () => {
  const dir = makeProject();
  const out = info(dir, NO_GH, { env: { WS1_GITHUB_TOKEN: 't', WS1_GITHUB_USER: 'u' } });
  assert.match(out, /Repository sources:\s+github$/m);
  assert.match(out, /GitHub token from:\s+gradle property or WS1_GITHUB_TOKEN/);
});

test('legacy github.user / github.token properties are honoured', () => {
  const dir = makeProject();
  const out = info(dir, [...NO_GH, '-Pgithub.user=u', '-Pgithub.token=t']);
  assert.match(out, /Repository sources:\s+github$/m);
});

test('GITHUB_TOKEN is used as a fallback (CI)', () => {
  const dir = makeProject();
  const out = info(dir, NO_GH, { env: { GITHUB_TOKEN: 't', GITHUB_ACTOR: 'bot' } });
  assert.match(out, /GitHub token from:\s+GITHUB_TOKEN/);
});

test('gh auth token is used when gh is installed and nothing else is set', () => {
  const dir = makeProject();
  const bin = path.join(dir, 'fakebin');
  fs.mkdirSync(bin);
  const gh = path.join(bin, 'gh');
  fs.writeFileSync(gh, '#!/bin/sh\nif [ "$1 $2" = "auth token" ]; then echo gho_fake; exit 0; fi\nexit 1\n');
  fs.chmodSync(gh, 0o755);
  const out = info(dir, [`-Pws1.ghCliPath=${gh}`]);
  assert.match(out, /GitHub token from:\s+gh auth token/);
});

test('a failing gh is ignored and the guidance error is shown', () => {
  const dir = makeProject();
  const bin = path.join(dir, 'fakebin');
  fs.mkdirSync(bin);
  const gh = path.join(bin, 'gh');
  fs.writeFileSync(gh, '#!/bin/sh\necho "not logged in" >&2\nexit 1\n');
  fs.chmodSync(gh, 0o755);
  const r = gradle(dir, ['help', `-Pws1.ghCliPath=${gh}`]);
  assert.notEqual(r.code, 0);
  assert.match(r.out, /cannot resolve the Workspace ONE Android SDK/);
});

test('the SDK repositories serve the listed groups and their subgroups', () => {
  const dir = makeProject({ vendored: '1.0.0', manifest: { ...FIXTURE_MANIFEST, repositoryGroups: ['com.airwatch'] } });
  const r = gradle(dir, ['printClasspath', ...NO_GH]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /CP:fake-1\.0\.0\.jar/);
});

test('the SDK repositories do not serve other groups, unless filtering is off', () => {
  const dir = makeProject({
    vendored: '1.0.0',
    manifest: { ...FIXTURE_MANIFEST, repositoryGroups: ['com.airwatchx'] },
  });
  const r = gradle(dir, ['printClasspath', ...NO_GH]);
  assert.notEqual(r.code, 0, r.out);
  assert.match(r.out, /Could not (find|resolve)/);
  const off = gradle(dir, ['printClasspath', '-Pws1.filterRepositories=false', ...NO_GH]);
  assert.equal(off.code, 0, off.out);
});

test('custom mode resolves from ws1.mavenRepoUrl', () => {
  const dir = makeProject();
  const proxy = path.join(dir, 'proxy-repo');
  writeFakeArtifact(proxy);
  const url = new URL(`file://${proxy}`).href;
  const r = gradle(dir, ['printClasspath', '-Pws1.repository=custom', `-Pws1.mavenRepoUrl=${url}`]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /CP:fake-1\.0\.0\.jar/);
});

test('custom mode without a URL fails', () => {
  const dir = makeProject({ vendored: '1.0.0' });
  const r = gradle(dir, ['help', '-Pws1.repository=custom']);
  assert.notEqual(r.code, 0);
  assert.match(r.out, /needs ws1\.mavenRepoUrl/);
});

test('a version override that the vendored repo does not have needs another source', () => {
  const dir = makeProject({ vendored: '1.0.0' });
  const r = gradle(dir, ['help', ...NO_GH, '-Pws1.sdkVersion=2.0.0']);
  assert.notEqual(r.code, 0);
  assert.match(r.out, /the vendored SDK is 1\.0\.0 but 2\.0\.0 was requested/);
});

test('vendored mode without a vendored repo fails', () => {
  const dir = makeProject();
  const r = gradle(dir, ['help', '-Pws1.repository=vendored']);
  assert.notEqual(r.code, 0);
  assert.match(r.out, /has no vendored SDK/);
});

test('an unknown mode fails', () => {
  const dir = makeProject({ vendored: '1.0.0' });
  const r = gradle(dir, ['help', '-Pws1.repository=bogus']);
  assert.notEqual(r.code, 0);
  assert.match(r.out, /must be auto, vendored, custom or github/);
});

test('library mode adds repositories to all projects so the app can resolve the SDK', () => {
  const dir = makeProject({ vendored: '1.0.0', multi: true });
  const r = gradle(dir, [':app:printClasspath', ...NO_GH]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /CP:fake-1\.0\.0\.jar/);
});

test('excludes from ws1-sdk.json are applied', () => {
  const dir = makeProject({ vendored: '1.0.0' });
  const manifest = path.join(dir, 'plugin/android/ws1-sdk.json');
  const m = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  m.sdk[0].excludes = [{ group: 'androidx.work', module: 'work-runtime-ktx' }, { group: 'com.android.support' }];
  fs.writeFileSync(manifest, JSON.stringify(m));
  fs.appendFileSync(
    path.join(dir, 'build.gradle'),
    `
tasks.register('printExcludes') {
  def deps = configurations.implementation.dependencies
  doLast { deps.each { d -> d.excludeRules.each { println "EX:" + it.group + ":" + it.module } } }
}`,
  );
  const r = gradle(dir, ['printExcludes', ...NO_GH]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /EX:androidx\.work:work-runtime-ktx/);
  // An exclude without a module removes the whole group.
  assert.match(r.out, /EX:com\.android\.support:null/);
});

test('ws1.skipSdk adds no repositories or dependencies', () => {
  const dir = makeProject();
  const r = gradle(dir, ['printClasspath', '-Pws1.skipSdk=true']);
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /CP:/);
});

test('ws1.skipExtraDependencies adds only the SDK', () => {
  const dir = makeProject({ vendored: '1.0.0' });
  const manifest = path.join(dir, 'plugin/android/ws1-sdk.json');
  const m = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  m.extra = ['org.example:extra-lib:1.0'];
  fs.writeFileSync(manifest, JSON.stringify(m));
  fs.appendFileSync(
    path.join(dir, 'build.gradle'),
    `
tasks.register('printDeps') {
  def deps = configurations.implementation.dependencies
  doLast { deps.each { println "DEP:" + it.group + ":" + it.name } }
}`,
  );
  const withExtras = gradle(dir, ['printDeps', ...NO_GH]);
  assert.equal(withExtras.code, 0, withExtras.out);
  assert.match(withExtras.out, /DEP:org\.example:extra-lib/);
  const without = gradle(dir, ['printDeps', ...NO_GH, '-Pws1.skipExtraDependencies=true']);
  assert.equal(without.code, 0, without.out);
  assert.match(without.out, /DEP:com\.airwatch\.android:fake/);
  assert.doesNotMatch(without.out, /extra-lib/);
});
