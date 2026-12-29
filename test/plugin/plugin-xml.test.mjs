import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);

function filesWithExtension(dir, ext) {
  const abs = join(root, dir);
  return readdirSync(abs).flatMap((name) => {
    const p = join(abs, name);
    if (statSync(p).isDirectory()) return filesWithExtension(relative(root, p), ext);
    return name.endsWith(ext) ? [relative(root, p).split('\\').join('/')] : [];
  });
}

const javaFiles = (dir) => filesWithExtension(dir, '.java');
const read = (file) => readFileSync(join(root, file), 'utf8');

/** The section of plugin.xml for one platform. */
function platformSection(xml, name) {
  const m = new RegExp(`<platform name="${name}">([\\s\\S]*?)</platform>`).exec(xml);
  if (!m) throw new Error(`no ${name} platform in plugin.xml`);
  return m[1];
}

/** Methods of the JavaScript API, from src/definitions.ts. */
function apiMethods() {
  const src = read('src/definitions.ts');
  const body = /export interface WS1SdkPlugin \{([\s\S]*?)\n\}/.exec(src)[1];
  return [...body.matchAll(/^\s{2}(\w+)(?:<[^>]*>)?\(/gm)]
    .map((m) => m[1])
    .filter((name) => name !== 'addListener' && name !== 'removeAllListeners')
    .sort();
}

describe('plugin.xml', () => {
  const xml = readFileSync(join(root, 'plugin.xml'), 'utf8');
  const android = platformSection(xml, 'android');
  const sources = [...android.matchAll(/<source-file\s+src="([^"]+)"\s+target-dir="([^"]+)"/g)].map((m) => ({
    src: m[1],
    target: m[2],
  }));

  it('copies every shared Java file into the Cordova app', () => {
    const shared = [
      ...javaFiles('android/src/main/java/io/github/lucidaquarian/ws1sdk/core'),
      ...javaFiles('android/src/sdk/java'),
      ...javaFiles('cordova/android/src'),
    ].sort();
    expect(sources.map((s) => s.src).sort()).toEqual(shared);
  });

  it('keeps each file in the directory of its package', () => {
    for (const { src, target } of sources) {
      const pkg = /^package\s+([\w.]+);/m.exec(readFileSync(join(root, src), 'utf8'))?.[1];
      expect(target, src).toBe(`src/${pkg?.split('.').join('/')}`);
    }
  });
});

describe('plugin.xml (iOS)', () => {
  const ios = platformSection(readFileSync(join(root, 'plugin.xml'), 'utf8'), 'ios');
  const sources = [...ios.matchAll(/<source-file\s+src="([^"]+)"/g)].map((m) => m[1]);

  it('compiles the shared Swift core and the Cordova adapter into the app', () => {
    const expected = [
      ...filesWithExtension('ios/Sources/Ws1SdkHybrid/Core', '.swift'),
      ...filesWithExtension('cordova/ios', '.swift'),
    ].sort();
    expect([...sources].sort()).toEqual(expected);
  });

  it('keeps Capacitor out of the shared core', () => {
    for (const file of filesWithExtension('ios/Sources/Ws1SdkHybrid/Core', '.swift')) {
      expect(read(file), file).not.toMatch(/^import (Capacitor|Cordova)/m);
    }
  });

  it('points the pods at specs shipped in the plugin', () => {
    const specs = [...ios.matchAll(/:podspec => '\.\.\/\.\.\/plugins\/@lucidaquarian\/ws1-sdk-hybrid\/([^']+)'/g)].map(
      (m) => m[1],
    );
    expect(specs).toHaveLength(2);
    for (const spec of specs) expect(statSync(join(root, spec)).isFile(), spec).toBe(true);
  });

  it('registers the callback scheme the core looks for', () => {
    expect(ios).toContain('<string>$PACKAGE_NAME.awsdkcallback</string>');
    expect(read('ios/Sources/Ws1SdkHybrid/Core/WS1Core.swift')).toContain('callbackSchemeSuffix = ".awsdkcallback"');
  });
});

describe('native adapters', () => {
  const methods = apiMethods();

  it('serve every method of the JavaScript API on Capacitor iOS', () => {
    const swift = read('ios/Sources/Ws1SdkHybrid/WS1SdkPlugin.swift');
    const listed = /pluginMethods: \[CAPPluginMethod\] = \[([\s\S]*?)\]\.map/.exec(swift)[1];
    expect([...listed.matchAll(/"(\w+)"/g)].map((m) => m[1]).sort()).toEqual(methods);
    for (const name of methods) expect(swift, name).toContain(`@objc func ${name}(_ call: CAPPluginCall)`);
  });

  it('serve every method of the JavaScript API on Cordova iOS', () => {
    const swift = read('cordova/ios/WS1SdkCordovaPlugin.swift');
    for (const name of [...methods, 'subscribeEvents']) expect(swift, name).toContain(`@objc(${name}:)`);
  });

  it('serve every method of the JavaScript API on Android', () => {
    const capacitor = read('android/src/main/java/io/github/lucidaquarian/ws1sdk/capacitor/WS1SdkPlugin.java');
    const cordova = read('cordova/android/src/io/github/lucidaquarian/ws1sdk/cordova/WS1SdkCordovaPlugin.java');
    for (const name of methods) {
      expect(capacitor, name).toContain(`public void ${name}(PluginCall call)`);
      expect(cordova, name).toContain(`case "${name}":`);
    }
  });
});

describe('Swift package and podspec', () => {
  it('name the package the way the Capacitor CLI expects (LucidaquarianWs1SdkHybrid)', () => {
    expect(read('Package.swift')).toMatch(/^ {4}name: "LucidaquarianWs1SdkHybrid",/m);
    expect(read('Package.swift')).toMatch(
      /\.library\(name: "LucidaquarianWs1SdkHybrid", targets: \["Ws1SdkHybrid"\]\)/,
    );
    expect(read('LucidaquarianWs1SdkHybrid.podspec')).toContain("s.name = 'LucidaquarianWs1SdkHybrid'");
  });

  it('declare every target that a product names', () => {
    const swift = read('Package.swift');
    const targets = [...swift.matchAll(/\.target\(\s*name: "([^"]+)"/g)].map((m) => m[1]);
    expect(targets).toEqual(['Ws1SdkHybrid']);
    for (const [, list] of swift.matchAll(/\.library\([^)]*targets: \[([^\]]*)\]/g)) {
      for (const [, name] of list.matchAll(/"([^"]+)"/g)) expect(targets).toContain(name);
    }
  });

  it('use the same SDK version everywhere', () => {
    // Pinned exactly, as the pods are: another SDK release can change the API.
    const spm = /iOS-WorkspaceONE-SDK\.git", exact: "([\d.]+)"/.exec(read('Package.swift'))[1];
    expect(read('LucidaquarianWs1SdkHybrid.podspec')).toContain(`'Ws1SdkHybridAWSDK', '${spm}'`);
    expect(read('ios/pods/Ws1SdkHybridAWSDK.podspec')).toContain(`s.version = '${spm}'`);
    expect(read('ios/pods/Ws1SdkHybridCrypto.podspec')).toContain(`s.version = '${spm}'`);
  });

  it('give plugin.xml the package version', () => {
    const version = JSON.parse(read('package.json')).version;
    expect(read('plugin.xml')).toMatch(new RegExp(`<plugin[^>]*\\sversion="${version.replace(/\./g, '\\.')}"`));
  });

  it('use the npm name as the Cordova plugin id', () => {
    // cordova prepare restores plugins by looking their id up in the app's dependencies.
    const pkg = JSON.parse(read('package.json'));
    expect(pkg.name).toBe('@lucidaquarian/ws1-sdk-hybrid');
    expect(pkg.cordova.id).toBe(pkg.name);
    expect(read('plugin.xml')).toMatch(new RegExp(`<plugin[^>]*\\sid="${pkg.name}"`));
    expect(read('src/cordova/compat-entry.ts')).toContain(`require('${pkg.name}.WS1Sdk')`);
  });

  it('ship the iOS files in the npm package', () => {
    const files = JSON.parse(read('package.json')).files;
    expect(files).toEqual(expect.arrayContaining(['ios/', 'Package.swift', 'LucidaquarianWs1SdkHybrid.podspec']));
  });
});

describe('cordova/hooks/android-main-activity.js', () => {
  const { patch } = require('../../cordova/hooks/android-main-activity.js');
  const BASE = 'io.github.lucidaquarian.ws1sdk.cordova.Ws1CordovaActivity';
  const generated = [
    'package com.example.app;',
    'import org.apache.cordova.*;',
    'public class MainActivity extends CordovaActivity',
    '{',
    '}',
  ].join('\n');

  it('makes the generated MainActivity extend Ws1CordovaActivity', () => {
    const out = patch(generated);
    expect(out).toContain(`public class MainActivity extends ${BASE}`);
    expect(out).toContain('import org.apache.cordova.*;');
  });

  it('keeps the text cordova-android uses to find MainActivity', () => {
    // cordova-android lib/prepare.js: /extends\s+CordovaActivity/
    expect(/extends\s+CordovaActivity/.test(patch(generated))).toBe(true);
  });

  it('is idempotent', () => {
    const once = patch(generated);
    expect(patch(once)).toBe(once);
  });

  it('accepts the fully qualified base class', () => {
    expect(patch('class MainActivity extends org.apache.cordova.CordovaActivity {}')).toMatch(
      new RegExp(`^class MainActivity extends ${BASE.replace(/\./g, '\\.')} /\\*.*\\*/ \\{\\}$`),
    );
  });

  it('leaves other base classes alone', () => {
    const custom = 'class MainActivity extends MyActivity {}';
    expect(patch(custom)).toBe(custom);
  });
});
