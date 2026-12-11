// Run with: npm test
// BREADBOARD_TRANSPORT=http: the server runs on its own and MCP clients connect to /mcp on the viewer's port.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server.js');

async function startHttpServer(env = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-http-'));
  const port = 5900 + Math.floor(Math.random() * 90);
  const base = { ...process.env };
  delete base.CLAUDE_CODE_SESSION_ID; delete base.BREADBOARD_DESIGN; delete base.BREADBOARD_DESIGNS_DIR;
  const child = spawn(process.execPath, [SERVER], {
    env: { ...base, HOME: home, BREADBOARD_TRANSPORT: 'http', BREADBOARD_PORT: String(port), ...env },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let log = '';
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`server did not start:\n${log}`)), 10000);
      child.stderr.on('data', (c) => { log += c; if (log.includes('MCP endpoint at')) { clearTimeout(timer); resolve(); } });
      child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`server exited ${code}:\n${log}`)); });
    });
  } catch (e) { child.kill(); fs.rmSync(home, { recursive: true, force: true }); throw e; } // a live server would keep the runner alive
  const url = `http://127.0.0.1:${port}/mcp`;
  const stop = () => { child.kill(); fs.rmSync(home, { recursive: true, force: true }); };
  return { url, port, home, stop };
}

async function connect(url, headers = {}) {
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } }));
  const call = async (name, args = {}) => {
    const r = await client.callTool({ name, arguments: args });
    return { text: r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'), isError: !!r.isError };
  };
  return { client, call };
}

test('http transport: two clients share one design', async () => {
  const s = await startHttpServer();
  try {
    const a = await connect(s.url);
    const b = await connect(s.url);
    const tools = await a.client.listTools();
    assert.ok(tools.tools.some((t) => t.name === 'place_part'));
    await a.call('new_design', { name: 'shared' });
    const placed = await a.call('place_part', { type: 'resistor', at: 'a10', to: 'a14', id: 'R1' });
    assert.equal(placed.isError, false, placed.text);
    assert.match((await b.call('get_design')).text, /R1/);
    assert.match((await b.call('get_viewer_url')).text, new RegExp(`:${s.port}/`));
    await a.client.close(); await b.client.close();
  } finally { s.stop(); }
});

test('http transport: bearer token is enforced when set', async () => {
  const s = await startHttpServer({ BREADBOARD_TOKEN: 's3cret' });
  try {
    await assert.rejects(connect(s.url));
    await assert.rejects(connect(s.url, { authorization: 'Bearer wrong' }));
    const ok = await connect(s.url, { authorization: 'Bearer s3cret' });
    assert.match((await ok.call('board_info')).text, /holes/);
    await ok.client.close();
  } finally { s.stop(); }
});

test('http transport: rejects foreign Host and Origin headers', async () => {
  const s = await startHttpServer();
  try {
    const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } };
    // http.request rather than fetch, which won't send a Host header of our choosing.
    const post = (headers, body = init) => new Promise((resolve, reject) => {
      const req = http.request(s.url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers } }, (res) => { res.resume(); resolve(res.statusCode); });
      req.on('error', reject);
      req.end(JSON.stringify(body));
    });
    assert.equal(await post({ host: `evil.example:${s.port}` }), 403);
    assert.equal(await post({ origin: 'http://evil.example' }), 403);
    assert.equal(await post({ host: `localhost:${s.port}` }), 200);
    assert.equal(await post({ 'mcp-session-id': 'nope' }, { jsonrpc: '2.0', id: 2, method: 'tools/list' }), 404);
  } finally { s.stop(); }
});

test('stdio stays the default and serves no /mcp route', async () => {
  const { startServer } = await import('./helpers/mcp.js');
  const s = await startServer();
  try {
    assert.equal((await fetch(`http://127.0.0.1:${s.port}/mcp`, { method: 'POST' })).status, 404);
  } finally { await s.stop(); }
});
