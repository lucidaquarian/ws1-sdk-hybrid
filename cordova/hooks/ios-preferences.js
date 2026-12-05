// before_plugin_install and before_prepare hook (iOS): sets the preferences the Workspace ONE
// SDK needs in config.xml, so that the Podfile, the Xcode project and the Swift compiler get
// them.
// - deployment-target: raised to 17.0 (AWSDK needs iOS 17; pod install fails below).
// - SwiftVersion: 5.0 if none is set (cordova-ios 7 sets no Swift version of its own).
// The app's config.xml gets them inside <platform name="ios">. The platform's own copy is
// edited too, because cordova-ios writes the Podfile from it when it installs this plugin,
// before the next prepare copies config.xml over.
'use strict';

const fs = require('fs');
const path = require('path');

const DEPLOYMENT_TARGET = '17.0';
const SWIFT_VERSION = '5.0';

function versionBelow(value, min) {
  const a = String(value).split('.').map(Number);
  const b = String(min).split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d !== 0) return d < 0;
  }
  return false;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches <preference name="NAME" value="..."/> (names are case-insensitive in Cordova). */
const prefPattern = (name) =>
  new RegExp(`<preference\\s+name\\s*=\\s*"${escapeRe(name)}"\\s+value\\s*=\\s*"([^"]*)"\\s*/>`, 'i');

/** Returns [start, end] of the inner text of <platform name="ios">, or null. */
function iosBlock(xml) {
  const open = /<platform\s+name\s*=\s*"ios"\s*>/.exec(xml);
  if (!open) return null;
  const start = open.index + open[0].length;
  const end = xml.indexOf('</platform>', start);
  return end === -1 ? null : [start, end];
}

/**
 * Raises or adds the iOS preferences in a config.xml. With `scoped`, new preferences go in
 * <platform name="ios"> (the app's config.xml); otherwise at the top level (the platform's
 * copy, which has no platform sections).
 */
function patchConfigXml(xml, scoped) {
  const wanted = [];
  const block = iosBlock(xml);
  const inBlock = (name) => (block ? prefPattern(name).exec(xml.slice(block[0], block[1])) : null);
  const effective = (name) => {
    const m = inBlock(name) || prefPattern(name).exec(xml);
    return m ? m[1] : undefined;
  };

  const target = effective('deployment-target');
  if (target === undefined || versionBelow(target, DEPLOYMENT_TARGET))
    wanted.push(['deployment-target', DEPLOYMENT_TARGET]);
  if (!effective('SwiftVersion')) wanted.push(['SwiftVersion', SWIFT_VERSION]);
  if (wanted.length === 0) return xml;

  let out = xml;
  const additions = [];
  for (const [name, value] of wanted) {
    const b = iosBlock(out);
    const scope = scoped ? (b ? [b[0], b[1]] : null) : [0, out.length];
    const m = scope ? prefPattern(name).exec(out.slice(scope[0], scope[1])) : null;
    if (m) {
      // Replace the value where the preference already is (in the scope that wins).
      const at = scope[0] + m.index;
      out = out.slice(0, at) + m[0].replace(/value\s*=\s*"[^"]*"/, `value="${value}"`) + out.slice(at + m[0].length);
    } else {
      additions.push(`<preference name="${name}" value="${value}" />`);
    }
  }
  if (additions.length === 0) return out;
  const b = iosBlock(out);
  if (scoped && b) {
    const insert = additions.map((a) => `\n        ${a}`).join('');
    return out.slice(0, b[0]) + insert + out.slice(b[0]);
  }
  const close = out.lastIndexOf('</widget>');
  if (close === -1) throw new Error('config.xml has no </widget>');
  const lines = scoped
    ? `    <platform name="ios">\n${additions.map((a) => `        ${a}\n`).join('')}    </platform>\n`
    : additions.map((a) => `    ${a}\n`).join('');
  return out.slice(0, close) + lines + out.slice(close);
}

function edit(file, scoped) {
  if (!fs.existsSync(file)) return;
  const before = fs.readFileSync(file, 'utf8');
  const after = patchConfigXml(before, scoped);
  if (after !== before) {
    fs.writeFileSync(file, after);
    console.log(`ws1-sdk-hybrid: set deployment-target ${DEPLOYMENT_TARGET} and SwiftVersion in ${file}`);
  }
}

module.exports = function (context) {
  const root = context.opts.projectRoot;
  try {
    edit(path.join(root, 'config.xml'), true);
    const ios = path.join(root, 'platforms', 'ios');
    if (fs.existsSync(ios)) {
      for (const entry of fs.readdirSync(ios, { withFileTypes: true })) {
        if (entry.isDirectory()) edit(path.join(ios, entry.name, 'config.xml'), false);
      }
    }
  } catch (e) {
    console.warn(
      `ws1-sdk-hybrid: could not set the iOS preferences (${e.message}). Set deployment-target ${DEPLOYMENT_TARGET} and SwiftVersion ${SWIFT_VERSION} in config.xml.`,
    );
  }
};

module.exports.patchConfigXml = patchConfigXml;
