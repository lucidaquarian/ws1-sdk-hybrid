#!/usr/bin/env node
// Downloads the Workspace ONE Android SDK and its WS1-hosted transitive
// dependencies from GitHub Packages into a local Maven repository
// (android/maven-repo) that is shipped inside the npm package, so that apps
// can build without GitHub credentials.
//
// Only artifacts hosted in the repositories listed in android/ws1-sdk.json are
// downloaded. Anything those repositories do not have (AndroidX, Kotlin, …) is
// recorded as "external": apps resolve it from Google / Maven Central as usual.
//
// Usage: WS1_GITHUB_TOKEN=<token with read:packages> node scripts/vendor-android-maven.mjs
//        [--manifest android/ws1-sdk.json] [--out android/maven-repo] [--version 25.02.1]

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { child, childText, children, parseXml } from './lib/xml.mjs';

const MANIFEST_NAME = 'ws1-vendor-manifest.json';

export class VendorError extends Error {}

const key = (g) => `${g.group}:${g.artifact}:${g.version}`;
const isRange = (v) => /[[\]()]|,/.test(v);

function parseNotation(notation, version) {
  const [group, artifact, v] = notation.split(':');
  if (!group || !artifact) throw new VendorError(`Bad notation '${notation}' in manifest`);
  return { group, artifact, version: v ?? version };
}

// Coordinates come from downloaded POM and .module files and become paths and URLs.
const SAFE_PART = /^[A-Za-z0-9_][A-Za-z0-9_.+-]*$/;

function artifactDir(g) {
  for (const part of [g.group, g.artifact, g.version]) {
    if (typeof part !== 'string' || !SAFE_PART.test(part) || part.includes('..')) {
      throw new VendorError(`Refusing unsafe Maven coordinate '${g.group}:${g.artifact}:${g.version}'`);
    }
  }
  return [...g.group.split('.'), g.artifact, g.version].join('/');
}

/**
 * Vendors the SDK. Returns the manifest that was written.
 * @param {object} o
 * @param {object} o.manifest   parsed android/ws1-sdk.json
 * @param {string} o.outDir     target Maven repository directory (emptied first, .gitkeep kept)
 * @param {string} o.token      GitHub token with read:packages
 * @param {string} [o.user]     GitHub user (any non-empty value works for PATs)
 * @param {string} [o.version]  override manifest.version
 * @param {typeof fetch} [o.fetchImpl]
 * @param {(msg: string) => void} [o.log]
 */
export async function vendor({ manifest, outDir, token, user, version, fetchImpl = fetch, log = () => {} }) {
  if (!token) throw new VendorError('A GitHub token with the read:packages scope is required (WS1_GITHUB_TOKEN).');
  const sdkVersion = version ?? manifest.version;
  const repos = manifest.repositories.map((r) => r.replace(/\/+$/, ''));
  const auth = `Basic ${Buffer.from(`${user || 'ws1-sdk-hybrid'}:${token}`).toString('base64')}`;
  const warnings = [];
  const warn = (m) => {
    warnings.push(m);
    log(`warning: ${m}`);
  };

  async function get(url) {
    for (let attempt = 1; ; attempt++) {
      let res;
      try {
        res = await fetchImpl(url, { headers: { Authorization: auth }, redirect: 'follow' });
      } catch (err) {
        if (attempt >= 3) throw new VendorError(`Network error for ${url}: ${err.message}`);
        await sleep(250 * attempt);
        continue;
      }
      if (res.status === 200) return Buffer.from(await res.arrayBuffer());
      if (res.status === 404) return null;
      if (res.status === 401 || res.status === 403) {
        throw new VendorError(
          `GitHub Packages refused ${url} (HTTP ${res.status}). Check that the token is valid and has the read:packages scope.`,
        );
      }
      if ((res.status >= 500 || res.status === 429) && attempt < 3) {
        await sleep((res.status === 429 ? 2000 : 250) * attempt);
        continue;
      }
      throw new VendorError(`Unexpected HTTP ${res.status} for ${url}`);
    }
  }

  // Reset the output, keeping .gitkeep.
  fs.mkdirSync(outDir, { recursive: true });
  for (const entry of fs.readdirSync(outDir)) {
    if (entry !== '.gitkeep') fs.rmSync(path.join(outDir, entry), { recursive: true, force: true });
  }

  const vendored = new Map(); // key -> { gav, repo, files: [{name, sha256, size}] }
  const external = new Set();
  const pomCache = new Map(); // key -> parsed pom root (WS1-hosted only)
  const queue = [];
  const enqueue = (g, from) => {
    if (!g.version) {
      warn(`${g.group}:${g.artifact} (needed by ${from}) has no version; skipped`);
      return;
    }
    if (isRange(g.version)) {
      warn(`${key(g)} (needed by ${from}) uses a version range; skipped`);
      return;
    }
    artifactDir(g); // throws on unsafe coordinates
    queue.push(g);
  };

  function save(g, name, data) {
    const entry0 = vendored.get(key(g));
    if (entry0.files.some((f) => f.name === name)) return;
    const dir = path.join(outDir, artifactDir(g));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), data);
    const entry = vendored.get(key(g));
    entry.files.push({ name, size: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') });
  }

  /** Finds which WS1 repo hosts g (by its POM). Returns { repo, pom } or null. */
  async function locate(g) {
    const base = `${artifactDir(g)}/${g.artifact}-${g.version}`;
    for (const repo of repos) {
      const pom = await get(`${repo}/${base}.pom`);
      if (pom) return { repo, pom };
    }
    return null;
  }

  async function loadPom(g) {
    const k = key(g);
    if (pomCache.has(k)) return pomCache.get(k);
    const found = await locate(g);
    const root = found ? parseXml(found.pom.toString('utf8')) : null;
    pomCache.set(k, root);
    return root;
  }

  /** Effective properties and dependencyManagement of a POM, following WS1-hosted parents. */
  async function effective(pomRoot, depth = 0) {
    const props = {};
    const managed = new Map();
    const parentNode = child(pomRoot, 'parent');
    if (parentNode && depth < 10) {
      const pg = {
        group: childText(parentNode, 'groupId'),
        artifact: childText(parentNode, 'artifactId'),
        version: childText(parentNode, 'version'),
      };
      const parentRoot = await loadPom(pg);
      if (parentRoot) {
        const pe = await effective(parentRoot, depth + 1);
        Object.assign(props, pe.props);
        for (const [k, v] of pe.managed) managed.set(k, v);
      }
      props['project.parent.version'] = pg.version;
      props['parent.version'] = pg.version;
      props['project.parent.groupId'] = pg.group;
    }
    const groupId = childText(pomRoot, 'groupId') ?? props['project.parent.groupId'];
    const ver = childText(pomRoot, 'version') ?? props['project.parent.version'];
    for (const p of child(pomRoot, 'properties')?.children ?? []) props[p.name] = p.text.trim();
    Object.assign(props, {
      'project.groupId': groupId,
      'pom.groupId': groupId,
      groupId,
      'project.artifactId': childText(pomRoot, 'artifactId'),
      'project.version': ver,
      'pom.version': ver,
      version: ver,
    });
    const interp = (s) => interpolate(s, props);
    const dm = child(child(pomRoot, 'dependencyManagement'), 'dependencies');
    for (const d of children(dm, 'dependency')) {
      const g = interp(childText(d, 'groupId'));
      const a = interp(childText(d, 'artifactId'));
      const v = interp(childText(d, 'version'));
      if (g && a && v) managed.set(`${g}:${a}`, v);
    }
    return { props, managed, groupId, version: ver };
  }

  function interpolate(s, props) {
    if (s == null) return s;
    let out = s;
    for (let n = 0; n < 10 && /\$\{[^}]+\}/.test(out); n++) {
      out = out.replace(/\$\{([^}]+)\}/g, (m, name) => (props[name] != null ? props[name] : m));
    }
    return out;
  }

  async function processPom(g, pomRoot, moduleFiles = new Map()) {
    const { props, managed } = await effective(pomRoot);
    const interp = (s) => interpolate(s, props);

    const parentNode = child(pomRoot, 'parent');
    if (parentNode) {
      enqueue(
        {
          group: childText(parentNode, 'groupId'),
          artifact: childText(parentNode, 'artifactId'),
          version: childText(parentNode, 'version'),
        },
        `${key(g)} (parent)`,
      );
    }

    const packaging = interp(childText(pomRoot, 'packaging')) || 'jar';
    if (packaging !== 'pom') {
      const prefer = packaging === 'aar' ? ['aar', 'jar'] : ['jar', 'aar'];
      let got = false;
      for (const ext of prefer) {
        const name = `${g.artifact}-${g.version}.${ext}`;
        const data = await get(`${vendored.get(key(g)).repo}/${artifactDir(g)}/${name}`);
        if (data) {
          save(g, name, data);
          got = true;
          break;
        }
      }
      if (!got) {
        // Gradle reads the POM when it ignores the module metadata, and then expects
        // <artifact>-<version>.<ext>. Reuse the module's file if it is unambiguous.
        for (const ext of prefer) {
          const candidates = [...moduleFiles.entries()].filter(
            ([name]) => name.endsWith(`.${ext}`) && !/-(sources|javadoc)\./.test(name),
          );
          if (candidates.length === 1) {
            save(g, `${g.artifact}-${g.version}.${ext}`, candidates[0][1]);
            got = true;
            break;
          }
        }
      }
      if (!got) warn(`${key(g)}: no ${prefer.join('/')} file found for packaging '${packaging}'`);
    }

    const deps = child(pomRoot, 'dependencies');
    for (const d of children(deps, 'dependency')) {
      const scope = interp(childText(d, 'scope')) || 'compile';
      if (!['compile', 'runtime'].includes(scope)) continue;
      if (interp(childText(d, 'optional')) === 'true') continue;
      const dg = interp(childText(d, 'groupId'));
      const da = interp(childText(d, 'artifactId'));
      let dv = interp(childText(d, 'version'));
      if (!dv) dv = managed.get(`${dg}:${da}`);
      if (dv && /\$\{/.test(dv)) {
        warn(`${dg}:${da} (needed by ${key(g)}) has unresolved version '${dv}'; skipped`);
        continue;
      }
      enqueue({ group: dg, artifact: da, version: dv }, key(g));
    }
  }

  async function processModule(g, moduleJson) {
    const dir = artifactDir(g);
    const repo = vendored.get(key(g)).repo;
    const names = new Set();
    const downloaded = new Map();
    for (const variant of moduleJson.variants ?? []) {
      if (variant['available-at']) {
        const at = variant['available-at'];
        enqueue({ group: at.group, artifact: at.module, version: at.version }, `${key(g)} (available-at)`);
        continue;
      }
      for (const f of variant.files ?? []) names.add(f.url);
      for (const d of variant.dependencies ?? []) {
        const v = d.version?.strictly ?? d.version?.requires ?? d.version?.prefers;
        enqueue({ group: d.group, artifact: d.module, version: v }, key(g));
      }
    }
    for (const name of names) {
      if (name.includes('/') || name.includes('..')) {
        warn(`${key(g)}: file url '${name}' is not in the module directory; skipped`);
        continue;
      }
      const data = await get(`${repo}/${dir}/${name}`);
      if (!data) {
        warn(`${key(g)}: listed file ${name} is missing in the repository`);
        continue;
      }
      save(g, name, data);
      downloaded.set(name, data);
    }
    return downloaded;
  }

  for (const entry of manifest.sdk) enqueue(parseNotation(entry.notation, sdkVersion), 'ws1-sdk.json');

  while (queue.length > 0) {
    const g = queue.shift();
    const k = key(g);
    if (vendored.has(k) || external.has(k)) continue;
    const found = await locate(g);
    if (!found) {
      external.add(k);
      continue;
    }
    log(`vendoring ${k}`);
    vendored.set(k, { gav: k, repo: found.repo, files: [] });
    save(g, `${g.artifact}-${g.version}.pom`, found.pom);
    const pomRoot = parseXml(found.pom.toString('utf8'));
    pomCache.set(k, pomRoot);
    const moduleData = await get(`${found.repo}/${artifactDir(g)}/${g.artifact}-${g.version}.module`);
    if (moduleData) {
      save(g, `${g.artifact}-${g.version}.module`, moduleData);
      let moduleJson;
      try {
        moduleJson = JSON.parse(moduleData.toString('utf8'));
      } catch {
        throw new VendorError(`${k}: .module file is not valid JSON`);
      }
      const moduleFiles = await processModule(g, moduleJson);
      // Gradle falls back to the POM when the POM lacks the Gradle-metadata marker, so
      // also vendor what the POM needs: the conventional main artifact, parent and deps.
      await processPom(g, pomRoot, moduleFiles);
    } else {
      await processPom(g, pomRoot);
    }
  }

  const missingRoots = manifest.sdk
    .map((e) => key(parseNotation(e.notation, sdkVersion)))
    .filter((k) => !vendored.has(k));
  if (missingRoots.length > 0) {
    throw new VendorError(`Not found in any WS1 repository: ${missingRoots.join(', ')}`);
  }

  const result = {
    version: sdkVersion,
    generatedAt: new Date().toISOString(),
    repositories: repos,
    artifacts: [...vendored.values()]
      .map(({ gav, files }) => ({ gav, files: files.sort((a, b) => a.name.localeCompare(b.name)) }))
      .sort((a, b) => a.gav.localeCompare(b.gav)),
    external: [...external].sort(),
    warnings,
  };
  fs.writeFileSync(path.join(outDir, MANIFEST_NAME), `${JSON.stringify(result, null, 2)}\n`);
  return result;
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) throw new VendorError(`Unexpected argument '${a}'`);
    const value = argv[i + 1];
    if (value === undefined) throw new VendorError(`Missing value for ${a}`);
    out[a.slice(2)] = value;
    i++;
  }
  return out;
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const args = parseArgs(process.argv.slice(2));
  const manifestPath = path.resolve(args.manifest ?? path.join(root, 'android/ws1-sdk.json'));
  const outDir = path.resolve(args.out ?? path.join(root, 'android/maven-repo'));
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const result = await vendor({
    manifest,
    outDir,
    version: args.version,
    token: process.env.WS1_GITHUB_TOKEN || process.env.GITHUB_TOKEN,
    user: process.env.WS1_GITHUB_USER || process.env.GITHUB_ACTOR,
    log: (m) => console.log(m),
  });
  const bytes = result.artifacts.flatMap((a) => a.files).reduce((n, f) => n + f.size, 0);
  console.log(
    `Vendored ${result.artifacts.length} artifacts (${(bytes / 1024 / 1024).toFixed(1)} MB) for SDK ${result.version}; ` +
      `${result.external.length} external dependencies; ${result.warnings.length} warnings.`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err instanceof VendorError ? `error: ${err.message}` : err);
    process.exit(1);
  });
}
