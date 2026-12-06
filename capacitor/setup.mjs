// Capacitor hook (package.json "capacitor:update:before"): makes the native project changes
// the Workspace ONE SDK needs. The Capacitor CLI runs it on `cap sync`, `cap update` and
// `cap add`, before it installs pods or generates the Swift package, with the plugin's
// directory as the working directory.
//
// Every edit is idempotent and only adds or raises what is missing. Turn it off with
// `plugins: { WS1Sdk: { autoConfigure: false } }` in capacitor.config.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPlist, parsePlist } from './lib/plist.mjs';

export const APPLICATION = 'io.github.lucidaquarian.ws1sdk.Ws1Application';
export const ACTIVITY = 'io.github.lucidaquarian.ws1sdk.Ws1BridgeActivity';
export const MIN_SDK = 26;
export const IOS_TARGET = '17.0';
export const QUERY_SCHEMES = ['airwatch', 'AWSSOBroker2', 'awws1enroll', 'wsonesdk'];
export const CALLBACK_SCHEME = '$(PRODUCT_BUNDLE_IDENTIFIER).awsdkcallback';
export const FACE_ID_TEXT = 'Face ID is used to unlock the app.';
const PACKAGE = '@lucidaquarian/ws1-sdk-hybrid';
const LOG = '[ws1-sdk-hybrid]';

const versionBelow = (value, min) => {
  const a = String(value).split('.').map(Number);
  const b = String(min).split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d !== 0) return d < 0;
  }
  return false;
};

const posix = (p) => p.split(path.sep).join('/');

/** Points paths into the package's former, unscoped name (ws1-sdk-hybrid 1.0.0) at this one. */
const movePackagePaths = (source) => source.replace(/\bnode_modules\/ws1-sdk-hybrid\//g, `node_modules/${PACKAGE}/`);

// --- Android -------------------------------------------------------------------------------

/** Raises `minSdkVersion` in variables.gradle to 26. */
export function patchVariablesGradle(source) {
  return source.replace(/(\bminSdkVersion\s*=\s*)(\d+)/, (m, head, value) =>
    Number(value) < MIN_SDK ? `${head}${MIN_SDK}` : m,
  );
}

/**
 * Sets the application class and turns off backups in AndroidManifest.xml. Returns the new
 * source and warnings (an app that already has its own application class).
 */
export function patchManifest(source) {
  const warnings = [];
  const match = /<application\b[^>]*>/.exec(source);
  if (!match) return { source, warnings: ['AndroidManifest.xml has no <application> element'] };
  let tag = match[0];
  const name = /\sandroid:name\s*=\s*"([^"]*)"/.exec(tag);
  if (!name) {
    tag = tag.replace(/^<application\b/, `<application\n        android:name="${APPLICATION}"`);
  } else if (name[1] !== APPLICATION) {
    warnings.push(`the application class is ${name[1]}: make it extend ${APPLICATION}`);
  }
  if (/\sandroid:allowBackup\s*=\s*"true"/.test(tag)) {
    tag = tag.replace(/(\sandroid:allowBackup\s*=\s*)"true"/, '$1"false"');
  } else if (!/\sandroid:allowBackup\s*=/.test(tag)) {
    tag = tag.replace(/^<application\b/, '<application\n        android:allowBackup="false"');
  }
  return { source: source.slice(0, match.index) + tag + source.slice(match.index + match[0].length), warnings };
}

/** Makes a Java or Kotlin MainActivity extend Ws1BridgeActivity. Returns null if it cannot. */
export function patchMainActivity(source, kotlin) {
  if (source.includes('Ws1BridgeActivity')) return source;
  const pattern = kotlin
    ? /:\s*(?:com\.getcapacitor\.)?BridgeActivity\s*\(\s*\)/
    : /\bextends\s+(?:com\.getcapacitor\.)?BridgeActivity\b/;
  if (!pattern.test(source)) return null;
  return source.replace(pattern, kotlin ? `: ${ACTIVITY}()` : `extends ${ACTIVITY}`);
}

/** Applies ws1-app.gradle at the end of the app module's build.gradle. */
export function patchAppGradle(source, scriptPath) {
  if (source.includes('ws1-app.gradle')) return movePackagePaths(source);
  const sep = source.endsWith('\n') ? '' : '\n';
  return `${source}${sep}\n// ws1-sdk-hybrid: packaging settings for the Workspace ONE SDK\napply from: '${scriptPath}'\n`;
}

// --- iOS -----------------------------------------------------------------------------------

/** Raises every IPHONEOS_DEPLOYMENT_TARGET in a project.pbxproj to 17.0. */
export function patchPbxproj(source) {
  return source.replace(/(IPHONEOS_DEPLOYMENT_TARGET\s*=\s*)"?([\d.]+)"?;/g, (m, head, value) =>
    versionBelow(value, IOS_TARGET) ? `${head}${IOS_TARGET};` : m,
  );
}

/**
 * Raises the Podfile platform and declares the SDK pods after `capacitor_pods`. Returns the
 * new source and warnings.
 */
export function patchPodfile(source, podspecDir) {
  const warnings = [];
  let out = movePackagePaths(source).replace(/^(\s*platform\s+:ios\s*,\s*)(['"])([\d.]+)\2/m, (m, head, q, value) =>
    versionBelow(value, IOS_TARGET) ? `${head}${q}${IOS_TARGET}${q}` : m,
  );
  if (!out.includes('Ws1SdkHybridAWSDK')) {
    const call = /^([ \t]*)capacitor_pods[ \t]*$/m.exec(out);
    if (call) {
      const pods = ['Ws1SdkHybridCrypto', 'Ws1SdkHybridAWSDK']
        .map((pod) => `${call[1]}pod '${pod}', :podspec => '${podspecDir}/${pod}.podspec'`)
        .join('\n');
      const end = call.index + call[0].length;
      out = `${out.slice(0, end)}\n${pods}${out.slice(end)}`;
    } else {
      warnings.push(`the Podfile does not call capacitor_pods: add the pods from ${podspecDir} yourself`);
    }
  }
  return { source: out, warnings };
}

/** Adds the Info.plist keys the SDK needs. Returns the new source, or the same if complete. */
export function patchInfoPlist(source, { faceIdText = FACE_ID_TEXT } = {}) {
  const root = parsePlist(source);
  if (!(root instanceof Map)) throw new Error('Info.plist root is not a dictionary');
  let changed = false;

  const urlTypes = Array.isArray(root.get('CFBundleURLTypes')) ? root.get('CFBundleURLTypes') : [];
  const hasCallback =
    root.has('WS1SdkCallbackScheme') ||
    urlTypes.some(
      (t) =>
        t instanceof Map &&
        Array.isArray(t.get('CFBundleURLSchemes')) &&
        t.get('CFBundleURLSchemes').some((s) => typeof s === 'string' && s.endsWith('.awsdkcallback')),
    );
  if (!hasCallback) {
    urlTypes.push(
      new Map([
        ['CFBundleURLName', 'ws1-sdk-callback'],
        ['CFBundleURLSchemes', [CALLBACK_SCHEME]],
      ]),
    );
    root.set('CFBundleURLTypes', urlTypes);
    changed = true;
  }

  const queried = Array.isArray(root.get('LSApplicationQueriesSchemes')) ? root.get('LSApplicationQueriesSchemes') : [];
  for (const scheme of QUERY_SCHEMES) {
    if (!queried.includes(scheme)) {
      queried.push(scheme);
      changed = true;
    }
  }
  root.set('LSApplicationQueriesSchemes', queried);

  if (!root.has('AWAppIdentifierPrefix')) {
    root.set('AWAppIdentifierPrefix', '$(AppIdentifierPrefix)');
    changed = true;
  }
  if (!root.has('NSFaceIDUsageDescription')) {
    root.set('NSFaceIDUsageDescription', faceIdText);
    changed = true;
  }
  return changed ? buildPlist(root) : source;
}

// --- Runner --------------------------------------------------------------------------------

function findFiles(dir, names) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) return findFiles(p, names);
    return names.includes(entry.name) ? [p] : [];
  });
}

/** Runs the edits on the app at `rootDir`. Returns the log lines, prefixed with the action. */
export function configure({ rootDir, pluginDir, platform, config = {} }) {
  const log = [];
  const options = config.plugins?.WS1Sdk ?? {};
  if (options.autoConfigure === false) {
    log.push('skip: autoConfigure is false in capacitor.config');
    return log;
  }
  const rel = (from, to) => posix(path.relative(from, to)) || '.';
  const edit = (file, fn, what) => {
    if (!fs.existsSync(file)) return;
    try {
      const before = fs.readFileSync(file, 'utf8');
      const result = fn(before);
      const after = typeof result === 'string' || result === null ? result : result.source;
      for (const w of result?.warnings ?? []) log.push(`warn: ${w}`);
      if (after === null) {
        log.push(`warn: ${path.relative(rootDir, file)}: ${what} not done, make it by hand`);
      } else if (after !== before) {
        fs.writeFileSync(file, after);
        log.push(`edit: ${path.relative(rootDir, file)}: ${what}`);
      }
    } catch (e) {
      log.push(`warn: ${path.relative(rootDir, file)}: ${e.message}; ${what} not done`);
    }
  };

  if (!platform || platform === 'android') {
    const android = path.resolve(rootDir, config.android?.path ?? 'android');
    if (fs.existsSync(android)) {
      edit(path.join(android, 'variables.gradle'), patchVariablesGradle, `minSdkVersion ${MIN_SDK}`);
      edit(
        path.join(android, 'app', 'src', 'main', 'AndroidManifest.xml'),
        patchManifest,
        'application class and allowBackup="false"',
      );
      const activities = findFiles(path.join(android, 'app', 'src', 'main'), ['MainActivity.java', 'MainActivity.kt']);
      if (activities.length === 0) log.push(`warn: MainActivity not found: make your activity extend ${ACTIVITY}`);
      for (const file of activities) {
        edit(file, (s) => patchMainActivity(s, file.endsWith('.kt')), `extend ${ACTIVITY}`);
      }
      const appDir = path.join(android, 'app');
      const gradle = ['build.gradle', 'build.gradle.kts'].map((n) => path.join(appDir, n)).find(fs.existsSync);
      if (gradle?.endsWith('.kts')) {
        log.push(
          `warn: app/build.gradle.kts: add apply(from = "${rel(appDir, path.join(pluginDir, 'android', 'ws1-app.gradle'))}")`,
        );
      } else if (gradle) {
        const script = rel(appDir, path.join(pluginDir, 'android', 'ws1-app.gradle'));
        edit(gradle, (s) => patchAppGradle(s, script), 'apply ws1-app.gradle');
      }
    }
  }

  if (!platform || platform === 'ios') {
    const ios = path.resolve(rootDir, config.ios?.path ?? 'ios');
    const app = path.join(ios, 'App');
    if (fs.existsSync(app)) {
      edit(path.join(app, 'App.xcodeproj', 'project.pbxproj'), patchPbxproj, `deployment target ${IOS_TARGET}`);
      const podspecs = rel(app, path.join(pluginDir, 'ios', 'pods'));
      edit(path.join(app, 'Podfile'), (s) => patchPodfile(s, podspecs), `iOS ${IOS_TARGET} and the SDK pods`);
      const faceIdText =
        typeof options.faceIdUsageDescription === 'string' ? options.faceIdUsageDescription : undefined;
      edit(
        path.join(app, 'App', 'Info.plist'),
        (s) => patchInfoPlist(s, { faceIdText }),
        'callback scheme, queried schemes, AWAppIdentifierPrefix, NSFaceIDUsageDescription',
      );
    }
  }
  return log;
}

function main() {
  const rootDir = process.env.CAPACITOR_ROOT_DIR;
  if (!rootDir) {
    console.log(`${LOG} not run by the Capacitor CLI; nothing to do`);
    return;
  }
  let config = {};
  try {
    config = JSON.parse(process.env.CAPACITOR_CONFIG || '{}');
  } catch {
    console.warn(`${LOG} could not read CAPACITOR_CONFIG; using defaults`);
  }
  // Paths written into the app are relative to node_modules/@lucidaquarian/ws1-sdk-hybrid
  // when it is there, so that they stay valid on other machines even if the package is linked.
  const installed = path.join(rootDir, 'node_modules', ...PACKAGE.split('/'));
  const pluginDir = fs.existsSync(path.join(installed, 'package.json'))
    ? installed
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const platform = process.env.CAPACITOR_PLATFORM_NAME;
  for (const line of configure({ rootDir, pluginDir, platform, config })) {
    (line.startsWith('warn') ? console.warn : console.log)(`${LOG} ${line}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (e) {
    // Never fail the Capacitor command: the README lists the same edits.
    console.warn(`${LOG} automatic setup failed: ${e.message}`);
  }
}
