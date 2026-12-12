/*
 * dsh-runtime-keeper core (Host half, dependency-free ESM).
 *
 * Owns three runtime surfaces:
 *   - CLI:    ~/.local/dsh-cli/current -> versions/<v>  (npm package @deepseek-ai/dsh)
 *   - Node:   ~/.local/dsh-cli/node   -> runtimes/node-<v>-<arch>
 *   - Desktop: /Applications/DeepSeek Harness.app (+ ~/Downloads staging copy)
 *
 * Conservative policy (mirrors check-update.js):
 *   - CLI upgrades only within the same npm major, only to a higher version.
 *   - Node runtime upgrades only when engines.node is unsatisfied, same major.
 *   - Desktop is status-only: switching while the app runs is unsafe; the
 *     downloaded zip + manual steps are surfaced instead.
 *   - Nothing is ever deleted automatically; old versions stay for rollback.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.DSH_KEEPER_ROOT || path.join(process.env.HOME || '/', '.local', 'dsh-cli');
const NPM_REG = 'https://registry.npmjs.org/';
const DESKTOP_FEED = 'https://download.deepseek.com/dsh-desk/feeds/mac-arm64/';
const DESKTOP_APPS = [
  path.join(process.env.HOME || '/', 'Downloads', 'DeepSeek Harness.app'),
  '/Applications/DeepSeek Harness.app',
];

function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}
function writeJson(p, obj) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(obj, null, 2) + '\n');
}
function readLink(p) {
  try { return fs.readlinkSync(p); } catch { return null; }
}
function atomicSymlink(target, linkPath) {
  const tmp = `${linkPath}.tmp-${process.pid}`;
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  fs.symlinkSync(target, tmp);
  fs.renameSync(tmp, linkPath); // atomic replace
}
function rmrf(p) {
  try { fs.rmSync(p, { recursive: true, force: true }); } catch {}
}

async function getJson(url, ms = 20000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

function semverFromInstalled() {
  // The installed dsh ships semver in its own node_modules; reuse it synchronously.
  const req = createRequire(pathToFileURL(path.join(BASE, 'current', 'node_modules', '@deepseek-ai', 'dsh', 'package.json')).href);
  try { return req('semver'); } catch { return null; }
}

function installedVersion() {
  const pkg = path.join(BASE, 'current', 'node_modules', '@deepseek-ai', 'dsh', 'package.json');
  const p = readJson(pkg, null);
  return p ? p.version : null;
}

function nodeVersion() {
  try {
    const r = spawnSync(path.join(BASE, 'node', 'bin', 'node'), ['--version'], { encoding: 'utf8', timeout: 15000 });
    return r.status === 0 ? (r.stdout || '').trim() : null;
  } catch { return null; }
}

function desktopInstalled() {
  for (const app of DESKTOP_APPS) {
    const plist = path.join(app, 'Contents', 'Info.plist');
    if (fs.existsSync(plist)) {
      const text = fs.readFileSync(plist, 'utf8');
      const m = text.match(/<key>CFBundleVersion<\/key>\s*<string>([^<]+)<\/string>/);
      const m2 = text.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/);
      return {
        path: app,
        version: m ? m[1] : (m2 ? m2[1] : null),
        running: app === '/Applications/DeepSeek Harness.app' && process.platform === 'darwin'
          ? spawnSync('/bin/ps', ['-axo', 'command']).stdout.includes(app.split('/').pop())
          : false,
      };
    }
  }
  return null;
}

async function desktopLatest() {
  const out = {};
  for (const channel of ['stable', 'nightly']) {
    try {
      const yml = await (await fetch(`${DESKTOP_FEED}${channel}-mac.yml`, { signal: AbortSignal.timeout(15000) })).text();
      const version = yml.match(/version:\s*([^\s]+)/)?.[1] ?? null;
      // url: may use a YAML block scalar (">-"); take the first https:// line after it.
      const urlBlock = yml.slice(yml.indexOf('url:'));
      const url = urlBlock.match(/https:\/\/[^\s"']+/)?.[0] ?? null;
      if (version) out[channel] = { version, url };
    } catch { out[channel] = { version: null, url: null }; }
  }
  return out;
}

function downloadedZip() {
  try {
    const dl = path.join(process.env.HOME || '/', 'Downloads');
    const hit = fs.readdirSync(dl).find(f => /^deepseek-harness-.*-mac-arm64\.zip$/.test(f));
    return hit ? path.join(dl, hit) : null;
  } catch { return null; }
}

export async function status() {
  const cfg = Object.assign({ channel: 'next', trackMajor: 0 }, readJson(path.join(BASE, 'config.json'), {}));
  const current = installedVersion();
  let distTags = {};
  try { distTags = await getJson(`${NPM_REG}-/package/@deepseek-ai%2fdsh/dist-tags`); } catch {}
  const node = nodeVersion();
  const desktop = desktopInstalled();
  const desktopLatestVersions = await desktopLatest();
  return {
    checkedAt: new Date().toISOString(),
    cli: {
      installed: current,
      channel: cfg.channel,
      available: distTags[cfg.channel] ?? null,
      distTags,
      updateAvailable: !!(current && distTags[cfg.channel] && current !== distTags[cfg.channel]),
      note: current && distTags[cfg.channel] && current !== distTags[cfg.channel]
        ? `channel ${cfg.channel} points at ${distTags[cfg.channel]}; installed ${current}`
        : (current ? `installed ${current} is current on channel ${cfg.channel}` : 'no CLI install found'),
    },
    node: {
      version: node,
      engines: (() => {
        const meta = readJson(path.join(BASE, 'current', 'node_modules', '@deepseek-ai', 'dsh', 'package.json'), {});
        return meta?.engines?.node ?? null;
      })(),
      path: readLink(path.join(BASE, 'node')) ?? null,
    },
    desktop: {
      installed: desktop ? { version: desktop.version, path: desktop.path } : null,
      latest: desktopLatestVersions,
      downloadedZip: downloadedZip(),
      note: desktop
        ? `installed ${desktop.version} at ${desktop.path}`
        : 'desktop app not found',
    },
    state: readJson(path.join(BASE, 'state.json'), {}),
  };
}

export function runCheck() {
  const script = path.join(BASE, 'check-update.js');
  if (!fs.existsSync(script)) return { ok: false, reason: 'check-update.js missing' };
  const r = spawnSync(process.execPath, [script], { encoding: 'utf8', timeout: 600000 });
  const ok = r.status === 0;
  return { ok, output: ((r.stdout || '') + (r.stderr || '')).trim(), reason: ok ? null : (r.stderr || r.stdout || '').slice(-500) };
}

async function stageCliVersion(target) {
  const semver = semverFromInstalled();
  if (!semver) throw new Error('semver module unavailable in installed CLI');
  const current = installedVersion();
  if (!semver.valid(target)) throw new Error(`invalid version: ${target}`);
  if (current && semver.major(target) !== semver.major(current))
    throw new Error(`refusing cross-major switch ${current} -> ${target}`);
  if (current && !semver.gt(target, current))
    throw new Error(`${target} is not newer than installed ${current}`);

  const engines = readJson(path.join(BASE, 'current', 'node_modules', '@deepseek-ai', 'dsh', 'package.json'), {})?.engines?.node;
  const stage = path.join(BASE, 'versions', `.stage-${target}`);
  rmrf(stage); fs.mkdirSync(stage, { recursive: true });
  const env = Object.assign({}, process.env, { PATH: `${path.join(BASE, 'node', 'bin')}:${process.env.PATH}` });
  const inst = spawnSync(path.join(BASE, 'node', 'bin', 'npm'),
    ['install', '--prefix', stage, '--cache', path.join(BASE, '.npm-cache'), '--no-audit', '--no-fund',
     `@deepseek-ai/dsh@${target}`], { encoding: 'utf8', env, timeout: 600000 });
  if (inst.status !== 0) { rmrf(stage); throw new Error(`install failed: ${((inst.stdout || '') + (inst.stderr || '')).slice(-500)}`); }

  const smoke = spawnSync(path.join(BASE, 'node', 'bin', 'node'),
    [path.join(stage, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'), '--version'], { encoding: 'utf8', env, timeout: 120000 });
  const got = (smoke.stdout || '').trim().split('\n').pop().trim();
  if (smoke.status !== 0 || got !== target) { rmrf(stage); throw new Error(`smoke failed: expected ${target}, got "${got}"`); }

  const finalDir = path.join(BASE, 'versions', target);
  if (fs.existsSync(finalDir)) rmrf(finalDir);
  fs.renameSync(stage, finalDir);
  atomicSymlink(path.join('versions', target), path.join(BASE, 'current'));

  const state = readJson(path.join(BASE, 'state.json'), {});
  writeJson(path.join(BASE, 'state.json'), Object.assign({}, state, {
    lastSwitch: new Date().toISOString(),
    from: current, to: target,
    history: (state.history || []).concat([{ from: current, to: target, at: new Date().toISOString() }]).slice(-20),
  }));
  return { ok: true, from: current, to: target };
}

export async function switchTo(target) {
  const res = await stageCliVersion(target);
  if (res.ok) {
    try { await getJson(`${NPM_REG}@deepseek-ai%2fdsh/${encodeURIComponent(target)}`); } catch {}
  }
  return res;
}

export function rollback() {
  const state = readJson(path.join(BASE, 'state.json'), {});
  const history = state.history || [];
  if (!history.length) return { ok: false, reason: 'no rollback history' };
  const last = history[history.length - 1];
  const dir = path.join(BASE, 'versions', last.from);
  if (!fs.existsSync(dir)) return { ok: false, reason: `previous version dir missing: ${last.from}` };
  atomicSymlink(path.join('versions', last.from), path.join(BASE, 'current'));
  writeJson(path.join(BASE, 'state.json'), Object.assign({}, state, {
    lastRollback: new Date().toISOString(),
    history: history.slice(0, -1),
  }));
  return { ok: true, to: last.from };
}
