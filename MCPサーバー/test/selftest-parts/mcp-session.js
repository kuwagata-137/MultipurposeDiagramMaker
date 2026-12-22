// selftest の各部分が使う MCP の公式クライアント。サーバーを 1 つ起動し、ツールの呼び出しを短く書けるようにする。
'use strict';
const path = require('path');
const { execFile } = require('child_process');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
const { REPO } = require('../../lib/app');

const PRELOAD = '--require "' + path.join(__dirname, 'server-browser.js').replace(/\\/g, '/') + '"';

// サーバーが起動したブラウザごと止める（サーバーだけを止めるとブラウザが残り、くり返すとメモリを使い切る）
function stopTree(pid) {
  if (process.platform !== 'win32' || !pid) return Promise.resolve();
  return new Promise(resolve => execFile('taskkill', ['/pid', String(pid), '/T', '/F'], { timeout: 30000, windowsHide: true }, () => resolve()));
}

// サーバーが起動するブラウザのプロファイルも tmp の中に作る（TEMP・TMP）＝終了後に残ったブラウザを見分けて片付けられる
async function startServer({ port, tmp }) {
  const transport = new StdioClientTransport({
    command: process.execPath, args: [path.join(REPO, 'MCPサーバー', 'server.js')], cwd: REPO,
    env: Object.assign({}, process.env, { MDM_LIVE_PORT: String(port), MDM_ALLOWED_DIRS: tmp, TEMP: tmp, TMP: tmp, NODE_OPTIONS: PRELOAD }), stderr: 'pipe'
  });
  const serverLog = [];
  transport.stderr && transport.stderr.on('data', d => serverLog.push(String(d)));
  const client = new Client({ name: 'mdm-selftest', version: '1.0.0' });
  try { await client.connect(transport); }
  catch (e) { throw new Error(e.message + '（サーバーの記録: ' + (serverLog.join('').trim().slice(-600) || 'なし') + '）'); }
  const call = async (name, args) => client.callTool({ name, arguments: args || {} }, undefined, { timeout: 180000 });
  const J = r => { try { return JSON.parse(r.content[0].text); } catch (_) { return r.content && r.content[0] && r.content[0].text; } };
  const run = async (session, command, args) => { const r = await call('mdm_run', { session, command, args: args || {} }); return r.isError ? { error: r.content[0].text } : J(r).result; };
  return { client, call, J, run, log: () => serverLog.join(''), close: async () => { await stopTree(transport.pid); await client.close(); } };
}

// パソコンのメモリが足りないと、サーバーの Node が何も書かずに終わることがある。1 回だけやり直し、そのことを表示する
async function connectMcp(opt) {
  try { return await startServer(opt); }
  catch (e) { console.log('  注意 サーバーを起動し直しました（1 回目: ' + e.message + '）'); return startServer(opt); }
}
module.exports = { connectMcp, PRELOAD };
