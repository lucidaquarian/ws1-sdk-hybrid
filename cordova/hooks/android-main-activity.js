// after_prepare hook (Android): makes the generated MainActivity extend Ws1CordovaActivity,
// which connects it to the Workspace ONE SDK. Cordova regenerates platforms/, so this runs
// on every prepare; it is idempotent and only touches `extends CordovaActivity`.
// before_plugin_uninstall hook: puts `extends CordovaActivity` back, because removing the
// plugin removes Ws1CordovaActivity.
'use strict';

const fs = require('fs');
const path = require('path');

const BASE = 'io.github.lucidaquarian.ws1sdk.cordova.Ws1CordovaActivity';
// cordova-android finds MainActivity by searching for /extends\s+CordovaActivity/ on every
// prepare, so that text is kept in a comment.
const MARKER = '/* ws1-sdk-hybrid: was extends CordovaActivity */';

function findMainActivities(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) return findMainActivities(p);
    return entry.name === 'MainActivity.java' ? [p] : [];
  });
}

function patch(source) {
  if (source.includes(`extends ${BASE}`)) return source;
  return source.replace(/\bextends\s+(?:org\.apache\.cordova\.)?CordovaActivity\b/, `extends ${BASE} ${MARKER}`);
}

function unpatch(source) {
  const patched = `extends ${BASE} ${MARKER}`;
  if (source.includes(patched)) return source.replace(patched, 'extends CordovaActivity');
  return source.replace(`extends ${BASE}`, 'extends CordovaActivity');
}

module.exports = function (context) {
  const root = context.opts.projectRoot;
  const javaDir = path.join(root, 'platforms', 'android', 'app', 'src', 'main', 'java');
  const files = findMainActivities(javaDir);
  if (context.hook === 'before_plugin_uninstall') {
    for (const file of files) {
      const before = fs.readFileSync(file, 'utf8');
      const after = unpatch(before);
      if (after !== before) fs.writeFileSync(file, after);
    }
    return;
  }
  if (files.length === 0) {
    console.warn('ws1-sdk-hybrid: MainActivity.java not found; make your activity extend ' + BASE);
    return;
  }
  for (const file of files) {
    const before = fs.readFileSync(file, 'utf8');
    const after = patch(before);
    if (after === before && !before.includes(BASE)) {
      console.warn(`ws1-sdk-hybrid: ${file} does not extend CordovaActivity; make it extend ${BASE}`);
    } else if (after !== before) {
      fs.writeFileSync(file, after);
    }
  }
};

module.exports.patch = patch;
module.exports.unpatch = unpatch;
