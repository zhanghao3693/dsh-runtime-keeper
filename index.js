/** Host half of @dpharness/dsh-runtime-keeper: version keeper API + model-facing tools. */
import { status, runCheck, switchTo, rollback } from './lib/keeper.js';

const ROUTE = '/dsh-runtime-keeper';

function sendJson(res, code, body) {
  const payload = JSON.stringify(body);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'cache-control': 'no-store',
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e6) reject(new Error('body too large')); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

async function handle(req, res, peer, kind, payload) {
  if (peer?.principal?.kind !== 'owner') {
    sendJson(res, 401, { error: 'owner peer required' });
    return;
  }
  const method = req.method;
  try {
    if (kind === 'status' && method === 'GET') {
      sendJson(res, 200, await status());
    } else if (kind === 'check' && method === 'POST') {
      sendJson(res, 200, runCheck());
    } else if (kind === 'switch' && method === 'POST') {
      const target = String(payload?.target ?? '');
      if (!target) { sendJson(res, 400, { error: 'target version required' }); return; }
      sendJson(res, 200, await switchTo(target));
    } else if (kind === 'rollback' && method === 'POST') {
      sendJson(res, 200, rollback());
    } else {
      sendJson(res, 404, { error: `no route for ${method} ${ROUTE}/${kind}` });
    }
  } catch (e) {
    sendJson(res, 500, { error: String(e?.message || e) });
  }
}

export function apply(ctx) {
  ctx.inject(['webServer', 'tools'], (child) => {
  ctx.effect(() => child.webServer.register({
    kind: 'exact',
    auth: 'required',
    path: `${ROUTE}/status`,
    handler: (req, res, peer) => handle(req, res, peer, 'status'),
  }), 'dsh-runtime-keeper: status route');

  ctx.effect(() => child.webServer.register({
    kind: 'exact',
    auth: 'required',
    path: `${ROUTE}/check`,
    handler: (req, res, peer) => handle(req, res, peer, 'check'),
  }), 'dsh-runtime-keeper: check route');

  ctx.effect(() => child.webServer.register({
    kind: 'exact',
    auth: 'required',
    path: `${ROUTE}/switch`,
    handler: async (req, res, peer) => {
      if (req.method !== 'POST') { sendJson(res, 405, { error: 'POST required' }); return; }
      const payload = await readBody(req);
      await handle(req, res, peer, 'switch', payload);
    },
  }), 'dsh-runtime-keeper: switch route');

  ctx.effect(() => child.webServer.register({
    kind: 'exact',
    auth: 'required',
    path: `${ROUTE}/rollback`,
    handler: async (req, res, peer) => {
      if (req.method !== 'POST') { sendJson(res, 405, { error: 'POST required' }); return; }
      await handle(req, res, peer, 'rollback', {});
    },
  }), 'dsh-runtime-keeper: rollback route');

  // Model-facing tools so the agent can operate the keeper from chat too.
  ctx.effect(() => child.tools.register({
    name: 'dsh_runtime_status',
    description: 'Report current DSH runtime versions: CLI (channel + installed + available), Node runtime, and Desktop app (installed + latest from feed). Read-only.',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    output: { schema: { type: 'object', additionalProperties: true }, render: (_a, v) => [{ type: 'text', text: JSON.stringify(v, null, 2) }] },
    execute: async () => status(),
  }), 'dsh-runtime-keeper: status tool');

  ctx.effect(() => child.tools.register({
    name: 'dsh_runtime_check',
    description: 'Run the conservative DSH CLI self-update check (same-major, higher-only, staged install + smoke test + atomic flip). Returns the check output.',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    output: { schema: { type: 'object', additionalProperties: true }, render: (_a, v) => [{ type: 'text', text: JSON.stringify(v, null, 2) }] },
    execute: async () => runCheck(),
  }), 'dsh-runtime-keeper: check tool');

  ctx.effect(() => child.tools.register({
    name: 'dsh_runtime_switch',
    description: 'Switch the DSH CLI to a specific newer version within the same major (staged install, smoke test, atomic symlink flip, old version kept for rollback). Desktop app switching is not supported while running.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: { target: { type: 'string', description: 'target semver, e.g. 0.3.0-rc.2' } },
      required: ['target'],
    },
    output: { schema: { type: 'object', additionalProperties: true }, render: (_a, v) => [{ type: 'text', text: JSON.stringify(v, null, 2) }] },
    execute: async (args) => switchTo(String(args.target)),
  }), 'dsh-runtime-keeper: switch tool');

  ctx.effect(() => child.tools.register({
    name: 'dsh_runtime_rollback',
    description: 'Roll the DSH CLI back to the previous version recorded in state history (symlink flip; nothing is deleted).',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    output: { schema: { type: 'object', additionalProperties: true }, render: (_a, v) => [{ type: 'text', text: JSON.stringify(v, null, 2) }] },
    execute: async () => rollback(),
  }), 'dsh-runtime-keeper: rollback tool');
  });
}
