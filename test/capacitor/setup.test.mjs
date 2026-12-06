import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ACTIVITY,
  APPLICATION,
  CALLBACK_SCHEME,
  configure,
  patchInfoPlist,
  patchAppGradle,
  patchMainActivity,
  patchManifest,
  patchPbxproj,
  patchPodfile,
  patchVariablesGradle,
} from '../../capacitor/setup.mjs';
import { buildPlist, parsePlist } from '../../capacitor/lib/plist.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const fixtures = path.join(here, 'fixtures');
const temps = [];

/** Copies the fixture app (Capacitor's templates) to a temporary project directory. */
function makeApp() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ws1-cap-'));
  temps.push(root);
  fs.cpSync(fixtures, root, { recursive: true });
  const plugin = path.join(root, 'node_modules', '@lucidaquarian', 'ws1-sdk-hybrid');
  fs.mkdirSync(plugin, { recursive: true });
  fs.writeFileSync(path.join(plugin, 'package.json'), '{}');
  return { root, plugin };
}

const read = (root, p) => fs.readFileSync(path.join(root, p), 'utf8');

afterEach(() => {
  for (const t of temps.splice(0)) fs.rmSync(t, { recursive: true, force: true });
});

describe('plist', () => {
  it('round-trips the Capacitor Info.plist unchanged', () => {
    const source = fs.readFileSync(path.join(fixtures, 'ios/App/App/Info.plist'), 'utf8');
    expect(buildPlist(parsePlist(source))).toBe(source);
  });

  it('reads every value type and escapes text', () => {
    const xml = `<?xml version="1.0"?><!-- c --><plist version="1.0"><dict>
      <key>a &amp; b</key><string>x &lt; y</string>
      <key>n</key><integer>3</integer><key>r</key><real>1.5</real>
      <key>t</key><true/><key>e</key><array/><key>d</key><dict/><key>s</key><string/>
    </dict></plist>`;
    const root = parsePlist(xml);
    expect(root.get('a & b')).toBe('x < y');
    expect(root.get('n')).toEqual({ integer: '3' });
    expect(root.get('r')).toEqual({ real: '1.5' });
    expect(root.get('t')).toBe(true);
    expect(root.get('e')).toEqual([]);
    expect(root.get('d')).toEqual(new Map());
    expect(root.get('s')).toBe('');
    expect(buildPlist(root)).toContain('<key>a &amp; b</key>\n\t<string>x &lt; y</string>');
  });

  it('rejects documents that are not property lists', () => {
    expect(() => parsePlist('<html></html>')).toThrow();
    expect(() => parsePlist('<plist><dict><key>a</key>')).toThrow();
  });
});

describe('Android edits', () => {
  it('raises minSdkVersion only when lower', () => {
    expect(patchVariablesGradle('ext {\n    minSdkVersion = 23\n}')).toContain('minSdkVersion = 26');
    expect(patchVariablesGradle('ext {\n    minSdkVersion = 28\n}')).toContain('minSdkVersion = 28');
  });

  it('sets the application class and allowBackup', () => {
    const { source, warnings } = patchManifest(
      '<manifest>\n    <application\n        android:allowBackup="true">\n</manifest>',
    );
    expect(source).toContain(`android:name="${APPLICATION}"`);
    expect(source).toContain('android:allowBackup="false"');
    expect(warnings).toEqual([]);
    expect(patchManifest(source).source).toBe(source);
  });

  it('adds allowBackup when missing and keeps another application class with a warning', () => {
    const { source, warnings } = patchManifest('<application android:name="com.example.App">');
    expect(source).toContain('android:allowBackup="false"');
    expect(source).toContain('android:name="com.example.App"');
    expect(warnings[0]).toContain('com.example.App');
  });

  it('moves the script path from the former package name', () => {
    const old = "apply from: '../../node_modules/ws1-sdk-hybrid/android/ws1-app.gradle'\n";
    expect(patchAppGradle(old, 'x')).toBe(
      "apply from: '../../node_modules/@lucidaquarian/ws1-sdk-hybrid/android/ws1-app.gradle'\n",
    );
  });

  it('patches Java and Kotlin activities', () => {
    expect(patchMainActivity('public class MainActivity extends BridgeActivity {}', false)).toBe(
      `public class MainActivity extends ${ACTIVITY} {}`,
    );
    expect(patchMainActivity('class MainActivity : BridgeActivity() {}', true)).toBe(
      `class MainActivity : ${ACTIVITY}() {}`,
    );
    expect(patchMainActivity('class MainActivity extends AppCompatActivity {}', false)).toBeNull();
  });
});

describe('iOS edits', () => {
  it('raises the deployment target only when lower', () => {
    const src =
      'IPHONEOS_DEPLOYMENT_TARGET = 16.0;\nIPHONEOS_DEPLOYMENT_TARGET = 17.4;\nIPHONEOS_DEPLOYMENT_TARGET = 9;';
    expect(patchPbxproj(src)).toBe(
      'IPHONEOS_DEPLOYMENT_TARGET = 17.0;\nIPHONEOS_DEPLOYMENT_TARGET = 17.4;\nIPHONEOS_DEPLOYMENT_TARGET = 17.0;',
    );
  });

  it('adds the SDK pods after capacitor_pods, once', () => {
    const podfile = fs.readFileSync(path.join(fixtures, 'ios/App/Podfile'), 'utf8');
    const { source } = patchPodfile(podfile, '../../node_modules/@lucidaquarian/ws1-sdk-hybrid/ios/pods');
    expect(source).toContain("platform :ios, '17.0'");
    expect(source).toContain(
      "  capacitor_pods\n  pod 'Ws1SdkHybridCrypto', :podspec => '../../node_modules/@lucidaquarian/ws1-sdk-hybrid/ios/pods/Ws1SdkHybridCrypto.podspec'\n" +
        "  pod 'Ws1SdkHybridAWSDK', :podspec => '../../node_modules/@lucidaquarian/ws1-sdk-hybrid/ios/pods/Ws1SdkHybridAWSDK.podspec'\n",
    );
    expect(patchPodfile(source, 'x').source).toBe(source);
  });

  it('moves the pod paths from the former package name', () => {
    const old =
      "  pod 'Ws1SdkHybridAWSDK', :podspec => '../../node_modules/ws1-sdk-hybrid/ios/pods/Ws1SdkHybridAWSDK.podspec'\n";
    expect(patchPodfile(old, 'x').source).toBe(
      "  pod 'Ws1SdkHybridAWSDK', :podspec => '../../node_modules/@lucidaquarian/ws1-sdk-hybrid/ios/pods/Ws1SdkHybridAWSDK.podspec'\n",
    );
  });

  it('adds the Info.plist keys and keeps existing entries', () => {
    const src = buildPlist(
      new Map([
        ['LSApplicationQueriesSchemes', ['mailto', 'airwatch']],
        ['NSFaceIDUsageDescription', 'Mine'],
      ]),
    );
    const root = parsePlist(patchInfoPlist(src));
    expect(root.get('LSApplicationQueriesSchemes')).toEqual([
      'mailto',
      'airwatch',
      'AWSSOBroker2',
      'awws1enroll',
      'wsonesdk',
    ]);
    expect(root.get('NSFaceIDUsageDescription')).toBe('Mine');
    expect(root.get('AWAppIdentifierPrefix')).toBe('$(AppIdentifierPrefix)');
    expect(root.get('CFBundleURLTypes')[0].get('CFBundleURLSchemes')).toEqual([CALLBACK_SCHEME]);
  });

  it('keeps an existing callback scheme', () => {
    const src = buildPlist(
      new Map([['CFBundleURLTypes', [new Map([['CFBundleURLSchemes', ['com.example.awsdkcallback']]])]]]),
    );
    expect(parsePlist(patchInfoPlist(src)).get('CFBundleURLTypes')).toHaveLength(1);
  });
});

describe('configure', () => {
  it('sets up a Capacitor app and is idempotent', () => {
    const { root, plugin } = makeApp();
    const log = configure({ rootDir: root, pluginDir: plugin, config: {} });
    expect(log.filter((l) => l.startsWith('warn'))).toEqual([]);
    expect(log).toHaveLength(7);

    expect(read(root, 'android/variables.gradle')).toContain('minSdkVersion = 26');
    const manifest = read(root, 'android/app/src/main/AndroidManifest.xml');
    expect(manifest).toContain(`android:name="${APPLICATION}"`);
    expect(manifest).toContain('android:allowBackup="false"');
    expect(read(root, 'android/app/src/main/java/com/getcapacitor/myapp/MainActivity.java')).toContain(
      `extends ${ACTIVITY}`,
    );
    expect(read(root, 'android/app/build.gradle')).toContain(
      "apply from: '../../node_modules/@lucidaquarian/ws1-sdk-hybrid/android/ws1-app.gradle'",
    );
    expect(read(root, 'ios/App/App.xcodeproj/project.pbxproj')).not.toContain('14.0');
    expect(read(root, 'ios/App/Podfile')).toContain(
      "'../../node_modules/@lucidaquarian/ws1-sdk-hybrid/ios/pods/Ws1SdkHybridAWSDK.podspec'",
    );
    expect(read(root, 'ios/App/App/Info.plist')).toContain(`<string>${CALLBACK_SCHEME}</string>`);

    expect(configure({ rootDir: root, pluginDir: plugin, config: {} })).toEqual([]);
  });

  it('only touches the platform being synced, at the configured path', () => {
    const { root, plugin } = makeApp();
    fs.renameSync(path.join(root, 'ios'), path.join(root, 'native-ios'));
    const log = configure({
      rootDir: root,
      pluginDir: plugin,
      platform: 'ios',
      config: { ios: { path: 'native-ios' } },
    });
    expect(log.every((l) => l.includes('native-ios'))).toBe(true);
    expect(read(root, 'android/variables.gradle')).toContain('minSdkVersion = 23');
  });

  it('does nothing when autoConfigure is false', () => {
    const { root, plugin } = makeApp();
    const log = configure({
      rootDir: root,
      pluginDir: plugin,
      config: { plugins: { WS1Sdk: { autoConfigure: false } } },
    });
    expect(log).toEqual(['skip: autoConfigure is false in capacitor.config']);
    expect(read(root, 'android/variables.gradle')).toContain('minSdkVersion = 23');
  });

  it('uses the Face ID text from the config', () => {
    const { root, plugin } = makeApp();
    configure({
      rootDir: root,
      pluginDir: plugin,
      config: { plugins: { WS1Sdk: { faceIdUsageDescription: 'Unlock' } } },
    });
    expect(parsePlist(read(root, 'ios/App/App/Info.plist')).get('NSFaceIDUsageDescription')).toBe('Unlock');
  });

  it('runs as the Capacitor hook does', () => {
    const { root } = makeApp();
    const out = execFileSync(process.execPath, [path.join(repo, 'capacitor/setup.mjs')], {
      cwd: repo,
      env: {
        ...process.env,
        CAPACITOR_ROOT_DIR: root,
        CAPACITOR_CONFIG: '{"appId":"com.example"}',
        CAPACITOR_PLATFORM_NAME: 'android',
      },
      encoding: 'utf8',
    });
    expect(out).toContain('[ws1-sdk-hybrid] edit: android/variables.gradle');
    expect(read(root, 'ios/App/Podfile')).toContain("'14.0'");
  });

  it('is wired as a Capacitor hook and published', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8'));
    expect(pkg.scripts['capacitor:update:before']).toBe('node capacitor/setup.mjs');
    expect(pkg.files).toContain('capacitor/');
  });
});
