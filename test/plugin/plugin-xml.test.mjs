import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);

function javaFiles(dir) {
  const abs = join(root, dir);
  return readdirSync(abs).flatMap((name) => {
    const p = join(abs, name);
    if (statSync(p).isDirectory()) return javaFiles(relative(root, p));
    return name.endsWith('.java') ? [relative(root, p).split('\\').join('/')] : [];
  });
}

describe('plugin.xml', () => {
  const xml = readFileSync(join(root, 'plugin.xml'), 'utf8');
  const sources = [...xml.matchAll(/<source-file\s+src="([^"]+)"\s+target-dir="([^"]+)"/g)].map((m) => ({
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
