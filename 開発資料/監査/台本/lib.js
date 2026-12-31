// 監査 B（作業工数）の台本の共通部品。実マウス・実キーの操作を 1 回ずつ記録して数える。
'use strict';
const path = require('path'), fs = require('fs');
const { pathToFileURL } = require('url');
const R = path.resolve(__dirname, '..', '..', '..');
const { launchChrome, killChrome, cleanUp, exitNow } = require(path.join(R, 'MCPサーバー/test/test-browser'));
const { appPath } = require(path.join(R, 'MCPサーバー/lib/app'));
const TMP = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mdm-auditB-'));
const OUT = path.join(R, 'screenshots', 'audit_ops');   // 記録と画像の置き場所（.gitignore の対象）
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
const SHOTS = path.join(OUT, 'shots');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function open(opt = {}) {
  const browser = await launchChrome(TMP, { protocolTimeout: 180000 });
  const p = await (await browser.createBrowserContext()).newPage();
  const errs = [];
  await (await p.createCDPSession()).send('Emulation.setFocusEmulationEnabled', { enabled: true });
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept().catch(() => {}));
  await p.setViewport({ width: opt.w || 1440, height: opt.h || 860 });
  // 保存画面・ファイルを開く画面・印刷のウィンドウ・ダウンロードは本物を開けないので、呼び出しを記録する（__calls）
  await p.evaluateOnNewDocument(of => {
    window.__calls = []; const abort = () => new DOMException('取りやめ', 'AbortError');
    window.showSaveFilePicker = async o => { __calls.push({ k: 'savePicker', name: o && o.suggestedName, t: Date.now() }); throw abort(); };
    window.showOpenFilePicker = async () => { __calls.push({ k: 'openPicker', t: Date.now() }); if (!of) throw abort();
      return [{ kind: 'file', name: of.name, getFile: async () => new File([of.html], of.name, { type: 'text/html' }), queryPermission: async () => 'prompt', requestPermission: async () => 'denied', isSameEntry: async () => false }]; };
    window.open = function () { const c = { k: 'window.open', t: Date.now(), len: 0, print: 0 }; __calls.push(c); return { document: { open() {}, write(s) { c.len += String(s).length; c.html = String(s); c.t2 = Date.now(); }, close() {} }, focus() {}, print() { c.print++; }, close() {}, addEventListener() {} }; };
    HTMLAnchorElement.prototype.click = function () { if (this.download) { __calls.push({ k: 'download', name: this.download, t: Date.now() }); return; } };
  }, opt.openFile || null);
  const t0 = Date.now();
  await p.goto(pathToFileURL(opt.file || appPath()).href, { waitUntil: 'load', timeout: 120000 }); await p.waitForFunction(() => window.MDM, { timeout: 120000 });
  const loadMs = Date.now() - t0;
  const ops = [], waits = [];
  const J = (f, ...a) => p.evaluate(f, ...a);
  const rec = (kind, label) => { ops.push({ n: ops.length + 1, kind, label }); };
  const A = {
    p, J, ops, waits, errs, loadMs, sleep, TMP,
    mid: sel => J(s => { const e = typeof s === 'string' ? document.querySelector(s) : null; if (!e) return null; const r = e.getBoundingClientRect(); if (!r.width) return null; return [r.x + r.width / 2, r.y + r.height / 2]; }, sel),
    // 画面に見えている文字のボタンなどの中心
    textMid: (text, scope) => J((t, scope) => { const els = [...document.querySelectorAll((scope || 'body') + ' *')].filter(e => e.offsetParent !== null && e.getBoundingClientRect().width && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim() === t) ); const e = els.pop(); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, text, scope),
    async pos(target) { if (Array.isArray(target)) return target; let c = null; for (let i = 0; i < 30 && !c; i++) { c = await A.mid(target); if (!c) await sleep(50); } if (!c) throw new Error('見つかりません: ' + target); if (c[0] < 0 || c[1] < 0 || c[0] > (opt.w || 1440) || c[1] > (opt.h || 860)) throw new Error('画面の外: ' + target + ' ' + c); return c; },
    async click(target, label, o) { const c = await A.pos(target); await p.mouse.move(c[0], c[1]); await sleep(40); await p.mouse.click(c[0], c[1], o); rec(o && o.button === 'right' ? '右クリック' : 'クリック', label); await sleep((o && o.wait) || 150); },
    async text(text, label, scope) { const c = await A.textMid(text, scope); if (!c) throw new Error('文字が見つかりません: ' + text); await A.click(c, label || '［' + text + '］'); },
    async dbl(target, label) { const c = await A.pos(target); await p.mouse.move(c[0], c[1]); await p.mouse.click(c[0], c[1], { count: 2 }); rec('ダブルクリック', label); await sleep(250); },
    async drag(from, to, label, o = {}) { const a = await A.pos(from), b = await A.pos(to); await p.mouse.move(a[0], a[1]); await p.mouse.down(); await p.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: o.steps || 6 }); await p.mouse.move(b[0], b[1], { steps: o.steps || 6 }); await sleep(o.hold || 80); await p.mouse.up(); rec('ドラッグ', label); await sleep(200); },
    async hover(target) { const c = await A.pos(target); await p.mouse.move(c[0], c[1], { steps: 3 }); await sleep(120); },   // 数えない（マウスの移動）
    async type(text, label) { await p.keyboard.type(text); rec('入力', label + '「' + text.replace(/\n/g, '⏎').slice(0, 30) + '」'); await sleep(60); },
    async paste(text, label) { await J(t => { const e = document.activeElement; const dt = new DataTransfer(); dt.setData('text/plain', t); const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }); const go = e.dispatchEvent(ev); if (go && (e.tagName === 'TEXTAREA' || e.tagName === 'INPUT')) { e.setRangeText(t, e.selectionStart, e.selectionEnd, 'end'); e.dispatchEvent(new Event('input', { bubbles: true })); } }, text); rec('ショートカット', 'Ctrl+V ' + label); await sleep(150); },
    async key(k, label, ...mods) { for (const m of mods) await p.keyboard.down(m); await p.keyboard.press(k); for (const m of mods.slice().reverse()) await p.keyboard.up(m); rec(mods.length ? 'ショートカット' : 'キー', (mods.length ? mods.join('+') + '+' : '') + k + (label ? ' ' + label : '')); await sleep(120); },
    async scroll(at, dy, label, dx = 0) { const c = await A.pos(at); await p.mouse.move(c[0], c[1]); await p.mouse.wheel({ deltaY: dy, deltaX: dx }); rec('スクロール', label); await sleep(250); },
    note(kind, text) { waits.push({ at: ops.length, kind, text }); },   // kind: 迷った・待った・やり直した
    async timed(label, f) { const t = Date.now(); const r = await f(); const ms = Date.now() - t; if (ms >= 3000) waits.push({ at: ops.length, kind: '待った', text: label + ' ' + (ms / 1000).toFixed(1) + ' 秒' }); return [r, ms]; },
    async shot(name) { await p.screenshot({ path: path.join(SHOTS, name + '.png') }); },
    summary() { const c = {}; ops.forEach(o => { c[o.kind] = (c[o.kind] || 0) + 1; }); return { total: ops.length, by: c }; },
    write(name, extra) { fs.writeFileSync(path.join(OUT, name + '.log.json'), JSON.stringify(Object.assign({ summary: A.summary(), notes: waits, errs, ops }, extra || {}), null, 1)); const s = A.summary(); console.log(name + ': 操作数 ' + s.total + ' ' + JSON.stringify(s.by) + (errs.length ? ' 画面のエラー ' + JSON.stringify(errs) : '')); },
    async close(code = 0) { killChrome(browser); cleanUp(TMP); exitNow(code); }
  };
  return A;
}
const main = f => (async () => { let A; try { A = await open(Object.assign({}, f.opt || {}, process.env.W ? { w: +process.env.W, h: +process.env.H } : {})); await f(A); await A.close(0); } catch (e) { console.error(e.stack || e); if (A) { try { await A.shot('error_' + path.basename(process.argv[1], '.js')); } catch (_) {} await A.close(1); } else { cleanUp(TMP); exitNow(1); } } })();
module.exports = { open, main, sleep, R, SHOTS, appPath };
