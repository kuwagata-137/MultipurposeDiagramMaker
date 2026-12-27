// 開いている画面: 127.0.0.1 だけで待ち受ける HTTP（最新アプリの配信）と WebSocket（「AI連携」ボタンからの接続）。
// 受け付ける接続元（Origin）は file:// で開いたアプリ（"null"）と、このサーバーが配ったアプリ（http://127.0.0.1|localhost:ポート）だけ。
// "null" はほかのサイトが隔離した枠（sandbox の iframe）からも名乗れるので、それだけでは信用しない。起動のたびに作る接続コードを
// 最初のあいさつ（hello）で示した画面だけを「開いている画面」として扱う。
'use strict';
const http = require('http');
const fs = require('fs');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { appPath } = require('./app');

// 接続コード: 見まちがえやすい文字（0 O 1 I など）を除いた 32 文字から 8 文字
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newCode() { return [...crypto.randomBytes(8)].map(b => ALPHABET[b % 32]).join(''); }
const MAX_WRONG = 10, WRONG_WINDOW = 60000;   // 1 分に 10 回まちがえたら、その間は受け付けない（総当たりを防ぐ）

class LiveHub {
  constructor({ port, log }) {
    this.port = port; this.log = log || (() => {});
    this.windows = new Map();   // windowId → {ws, hello, pending:Map, seq}
    this.status = 'stopped'; this.error = null;
    this._code = newCode(); this.wrong = [];
  }

  // 接続コードは URL の # の後ろに置く（サーバーへの要求や記録に残らない）
  url() { return 'http://127.0.0.1:' + this.port + '/' + (this.port === 8766 ? '' : '?mdmPort=' + this.port) + '#ai=' + this._code; }
  code() { return this._code.slice(0, 4) + '-' + this._code.slice(4); }

  codeError(given) {
    const now = Date.now();
    this.wrong = this.wrong.filter(t => now - t < WRONG_WINDOW);
    if (this.wrong.length >= MAX_WRONG) return '接続コードの間違いが続いたため、1 分ほど受け付けを止めています';
    const a = Buffer.from(this._code), b = Buffer.from(typeof given === 'string' ? given : '');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return null;
    this.wrong.push(now);
    return '接続コードが違います。Claude に今の接続コードを確かめてください';
  }

  originOk(origin) {
    if (origin === 'null') return true;   // file:// で開いたアプリ
    return origin === 'http://127.0.0.1:' + this.port || origin === 'http://localhost:' + this.port;
  }

  start() {
    return new Promise(resolve => {
      const server = http.createServer((req, res) => {
        const head = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'", 'Referrer-Policy': 'no-referrer' };
        // 別の名前で 127.0.0.1 を指させて読み取る手口（DNS リバインディング）を断る
        if (!['127.0.0.1:' + this.port, 'localhost:' + this.port].includes(req.headers.host)) { res.writeHead(403, head); res.end(); return; }
        const u = (req.url || '/').split('?')[0];
        if (req.method === 'GET' && (u === '/' || u === '/index.html')) {
          try {
            const html = fs.readFileSync(appPath());
            res.writeHead(200, { ...head, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(html);
          } catch (e) { res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(String(e.message)); }
          return;
        }
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('not found');
      });
      const wss = new WebSocketServer({
        server, maxPayload: 64 * 1024 * 1024,
        verifyClient: (info) => {
          const ok = this.originOk(info.origin || info.req.headers.origin);
          if (!ok) this.log('接続を断りました（接続元 ' + (info.origin || 'なし') + '）');
          return ok;
        }
      });
      wss.on('error', () => {});   // v9.2.3: ポートが使用中の時の処理は、下の server.on('error') が行う（受け手がないと、サーバーごと終了する）
      wss.on('connection', ws => this.onConnection(ws));
      server.on('error', e => {
        this.status = 'unavailable';
        this.error = e.code === 'EADDRINUSE'
          ? 'ポート ' + this.port + ' はほかのプログラム（別の MCP サーバーなど）が使っています。開いている画面との連携はそちらで行われます'
          : e.message;
        this.log('開いている画面との連携を始められません: ' + this.error);
        resolve(false);
      });
      server.listen(this.port, '127.0.0.1', () => {
        this.status = 'listening'; this.server = server; this.wss = wss;
        this.log('開いている画面との連携を待っています: 127.0.0.1:' + this.port);
        resolve(true);
      });
    });
  }

  onConnection(ws) {
    let id = null;
    const t = setTimeout(() => { if (!id) ws.close(); }, 5000);
    ws.on('message', data => {
      let m; try { m = JSON.parse(String(data)); } catch (_) { return; }
      if (!m || typeof m !== 'object') return;
      if (!id) {
        if (m.type !== 'hello' || typeof m.windowId !== 'string' || !/^[\w-]{1,40}$/.test(m.windowId)) { ws.close(); return; }
        const ng = this.codeError(m.code);
        if (ng) { this.log('接続を断りました（' + ng + '）'); ws.send(JSON.stringify({ type: 'denied', error: ng })); ws.close(); return; }
        clearTimeout(t); delete m.code;
        id = m.windowId;
        const old = this.windows.get(id);
        if (old && old.ws !== ws) { try { old.ws.close(); } catch (_) {} }
        this.windows.set(id, { ws, hello: m, pending: new Map(), seq: 0, connectedAt: new Date().toISOString() });
        ws.send(JSON.stringify({ type: 'ready' }));
        this.log('画面がつながりました: ' + id + '（' + (m.diagramName || m.title || '') + '）');
        return;
      }
      if (m.type === 'pong') return;
      const w = this.windows.get(id);
      if (!w || m.id == null) return;
      const p = w.pending.get(m.id);
      if (p) { w.pending.delete(m.id); clearTimeout(p.timer); p.resolve(m); }
    });
    ws.on('close', () => {
      clearTimeout(t);
      if (!id) return;
      const w = this.windows.get(id);
      if (w && w.ws === ws) {
        w.pending.forEach(p => { clearTimeout(p.timer); p.resolve({ ok: false, error: '画面との接続が切れました（「AI連携」が OFF になったか、画面を閉じました）' }); });
        this.windows.delete(id);
        this.log('画面が切れました: ' + id);
      }
    });
  }

  list() {
    return [...this.windows.entries()].map(([id, w]) => ({ windowId: id, appVer: w.hello.appVer, title: w.hello.title, connectedAt: w.connectedAt }));
  }

  call(windowId, command, args, timeoutMs) {
    const w = this.windows.get(windowId);
    if (!w) return Promise.resolve({ ok: false, error: '画面が見つかりません: ' + windowId + '（「AI連携」が OFF になったかもしれません）' });
    const id = ++w.seq;
    return new Promise(resolve => {
      const timer = setTimeout(() => { w.pending.delete(id); resolve({ ok: false, error: '画面から返事がありません（' + Math.round((timeoutMs || 120000) / 1000) + ' 秒）' }); }, timeoutMs || 120000);
      w.pending.set(id, { resolve, timer });
      try { w.ws.send(JSON.stringify({ id, command, args: args || {} })); }
      catch (e) { clearTimeout(timer); w.pending.delete(id); resolve({ ok: false, error: '画面へ送れませんでした: ' + e.message }); }
    });
  }

  async stop() {
    for (const w of this.windows.values()) { try { w.ws.close(); } catch (_) {} }
    if (this.wss) this.wss.close();
    if (this.server) await new Promise(r => this.server.close(() => r()));
    this.status = 'stopped';
  }
}
module.exports = { LiveHub };
