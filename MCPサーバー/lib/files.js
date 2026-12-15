// 読み書きしてよい場所の検査。既定は MCP サーバーを起動したフォルダ（Claude Code ならリポジトリ）の中だけ。
// 環境変数 MDM_ALLOWED_DIRS（区切りは Windows で ; ・それ以外で :）で場所を足せる。
'use strict';
const fs = require('fs');
const path = require('path');
const { appPath } = require('./app');

function real(p) {
  try { return fs.realpathSync.native(p); } catch (_) { return path.resolve(p); }
}
function allowedDirs() {
  const list = [process.cwd()];
  (process.env.MDM_ALLOWED_DIRS || '').split(path.delimiter).map(s => s.trim()).filter(Boolean).forEach(d => list.push(path.resolve(d)));
  return [...new Set(list.map(real))];
}
function inside(dir, p) {
  const rel = path.relative(dir, p);
  if (rel === '') return true;
  if (path.isAbsolute(rel)) return false;
  return !rel.split(path.sep).includes('..');
}
// 存在しない部分は、いちばん近い存在する親で実パスを取ってからつなぐ（シンボリックリンクで外へ出られないように）
function realish(p) {
  let cur = p; const rest = [];
  while (!fs.existsSync(cur)) {
    const parent = path.dirname(cur);
    if (parent === cur) break;
    rest.unshift(path.basename(cur)); cur = parent;
  }
  return path.join(real(cur), ...rest);
}
function check(p) {
  if (typeof p !== 'string' || !p.trim()) throw new Error('ファイルの場所（path）を指定してください');
  const abs = realish(path.resolve(process.cwd(), p));
  const dirs = allowedDirs();
  const cmp = process.platform === 'win32' ? (a, b) => inside(a.toLowerCase(), b.toLowerCase()) : inside;
  if (!dirs.some(d => cmp(d, abs))) {
    throw new Error('この場所は読み書きできません: ' + abs + '（使える場所: ' + dirs.join(' / ') + '。足すときは環境変数 MDM_ALLOWED_DIRS）');
  }
  return abs;
}
function readText(p) {
  const abs = check(p);
  if (!fs.existsSync(abs)) throw new Error('ファイルが見つかりません: ' + abs);
  return { path: abs, text: fs.readFileSync(abs, 'utf8') };
}
// AI への指示書・設定・アプリ本体は、上書きを頼まれても書かない（図の書き出しで壊したり、AI への指示を書き換えたりしないように）
const PROTECTED = new Set(['claude.md', 'claude.local.md', 'agents.md', 'gemini.md', 'skill.md', 'memory.md']);
const written = new Set();   // このサーバーが書いたファイル＝続けて保存するときは確かめなくてよい
function guard(abs, opt) {
  const root = allowedDirs().filter(d => inside(d.toLowerCase(), abs.toLowerCase())).sort((a, b) => a.length - b.length)[0];
  const parts = path.relative(root, abs).split(path.sep);
  if (PROTECTED.has(path.basename(abs).toLowerCase())) throw new Error('AI への指示書には書き込めません: ' + abs);
  if (parts.some(s => s.startsWith('.') || s.toLowerCase() === 'node_modules')) throw new Error('設定用のフォルダ・ファイル（名前が . で始まるものなど）には書き込めません: ' + abs);
  if (process.platform === 'win32' && parts.some(s => s.includes(':'))) throw new Error('この名前では書き込めません: ' + abs);
  let app = null; try { app = real(appPath()); } catch (_) {}
  if (app && app.toLowerCase() === abs.toLowerCase()) throw new Error('アプリ本体は上書きできません: ' + abs);
  if (fs.existsSync(abs) && !written.has(abs) && !opt.overwrite && opt.own !== abs) {
    throw new Error('同じ名前のファイルがあります: ' + abs + '（別の名前にするか、上書きしてよいかユーザーに確かめてから overwrite:true を付けてください）');
  }
}
// opt.own＝この文書を開いた・保存したファイル（そのまま上書きしてよい）／opt.overwrite＝ユーザーが上書きを認めた
function writeFile(p, data, ext, opt = {}) {
  let abs = check(p);
  if (ext && path.extname(abs).toLowerCase() !== ext) abs += ext;
  abs = check(abs);
  guard(abs, opt);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, data);
  written.add(abs);
  return { path: abs, bytes: Buffer.isBuffer(data) ? data.length : Buffer.byteLength(data) };
}
module.exports = { allowedDirs, check, readText, writeFile };
