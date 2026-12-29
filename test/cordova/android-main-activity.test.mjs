import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const hook = require('../../cordova/hooks/android-main-activity.js');
const { patch, unpatch } = hook;

const TEMPLATE = 'import org.apache.cordova.*;\n\npublic class MainActivity extends CordovaActivity\n{\n}\n';
const temps = [];

afterEach(() => {
  for (const t of temps.splice(0)) fs.rmSync(t, { recursive: true, force: true });
});

function makeApp() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ws1-cdv-'));
  temps.push(root);
  const dir = path.join(root, 'platforms/android/app/src/main/java/com/example/app');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'MainActivity.java');
  fs.writeFileSync(file, TEMPLATE);
  return { root, file };
}

describe('android-main-activity hook', () => {
  it('patches once and keeps the text cordova-android looks for', () => {
    const out = patch(TEMPLATE);
    expect(out).toContain('extends io.github.lucidaquarian.ws1sdk.cordova.Ws1CordovaActivity');
    expect(out).toMatch(/extends\s+CordovaActivity/);
    expect(patch(out)).toBe(out);
  });

  it('restores the template on uninstall, also when edited by hand', () => {
    expect(unpatch(patch(TEMPLATE))).toBe(TEMPLATE);
    expect(
      unpatch(TEMPLATE.replace('CordovaActivity\n', 'io.github.lucidaquarian.ws1sdk.cordova.Ws1CordovaActivity\n')),
    ).toBe(TEMPLATE);
  });

  it('runs as after_prepare and before_plugin_uninstall', () => {
    const { root, file } = makeApp();
    hook({ hook: 'after_prepare', opts: { projectRoot: root } });
    expect(fs.readFileSync(file, 'utf8')).toContain('Ws1CordovaActivity');
    hook({ hook: 'before_plugin_uninstall', opts: { projectRoot: root } });
    expect(fs.readFileSync(file, 'utf8')).toBe(TEMPLATE);
  });

  it('is registered for both hook types in plugin.xml', () => {
    const xml = fs.readFileSync(new URL('../../plugin.xml', import.meta.url), 'utf8');
    expect(xml).toContain('<hook type="after_prepare" src="cordova/hooks/android-main-activity.js"/>');
    expect(xml).toContain('<hook type="before_plugin_uninstall" src="cordova/hooks/android-main-activity.js"/>');
  });
});
