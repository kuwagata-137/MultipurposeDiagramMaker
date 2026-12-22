// MCP サーバーの自動テスト（MCP の公式クライアントで stdio 経由に実行）。
//   実行: リポジトリのルートで node MCPサーバー/test/selftest.js            … 全部（4 つの部分を子プロセスで 3 つまで同時に実行し、結果を合計する）
//         node MCPサーバー/test/selftest.js --part=files                    … 一部だけ（types / files / compat / live。, で区切って複数）
//   部分: types＝ツールの一覧と 6 図種／files＝4 図種・書き出し・書式・保存と読み込み・テキスト作図・誤りの扱い／
//         compat＝旧版の保存ファイル・網羅表（画面のボタンの関数が命令か除外表にある）／live＝開いている画面（「AI連携」ボタン・Origin の検査）
//   部分ごとにサーバー・ポート・作業フォルダを分ける。ブラウザは 1 つの部分で同時に 1 つだけ起動する（全体で 3 つまで）。
//   試験中にアプリ本体が編集されても部分ごとに中身が変わらないよう、開始時の写しを試験する。
//   不合格・部分の異常終了が 1 つでもあれば終了コード 1。作業フォルダは、全部合格なら消し、そうでなければ残す。
'use strict';
const path = require('path');
const fs = require('fs');
const os = require('os');
const { fork } = require('child_process');
const { appPath, REPO } = require('../lib/app');
const { launchChrome, killChrome, cleanUp, exitNow } = require('./test-browser');

const PARTS = { compat: 18768, files: 18767, types: 18766, live: 18769 };   // 部分の名前 → ポート。長い部分から順に始める
const MAX_PARALLEL = 3;
const PART_TIMEOUT = 300000;

// ── 部分の実行（子プロセス側）──
async function runPart(name, tmp) {
  const { connectMcp } = require('./selftest-parts/mcp-session');
  const port = PARTS[name], browsers = [];
  let pass = 0, fail = 0, error = null, mcp = null;
  const check = (title, cond, detail) => {
    if (cond) { pass++; console.log('  ok  ' + title); return; }
    fail++;
    console.log('  NG  ' + title + (detail !== undefined ? '  → ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 400) : ''));
  };
  const launch = async () => { const b = await launchChrome(tmp); browsers.push(b); return b; };
  try {
    mcp = await connectMcp({ port, tmp });
    await require('./selftest-parts/' + name)({ ...mcp, check, launchChrome: launch, port, tmp });
  } catch (e) { error = String(e && e.stack || e); }
  browsers.forEach(killChrome);
  if (mcp) await mcp.close().catch(() => {});
  process.send({ pass, fail, error, serverLog: mcp ? mcp.log().slice(-3000) : '' }, () => exitNow(0));
}

// ── 部分の起動と合計（親プロセス側）──
function startPart(name, tmp, app) {
  const t0 = Date.now(), dir = path.join(tmp, name);
  fs.mkdirSync(dir);
  return new Promise(resolve => {
    const child = fork(__filename, ['--child=' + name, '--tmp=' + dir], { cwd: REPO, silent: true, env: Object.assign({}, process.env, { MDM_APP_PATH: app }) });
    let out = '', err = '', result = null, timedOut = false;
    child.stdout.on('data', d => out += d);
    child.stderr.on('data', d => err += d);
    child.on('message', m => { result = m; });
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, PART_TIMEOUT);
    const finish = code => {
      clearTimeout(timer);
      const r = result || { pass: 0, fail: 0, serverLog: '', error: timedOut ? (PART_TIMEOUT / 1000) + ' 秒以内に終わりませんでした' : '結果を返さずに終了しました（終了コード ' + code + '）' };
      resolve({ name, out, err, sec: (Date.now() - t0) / 1000, ...r });
    };
    child.on('close', finish);
    child.on('exit', code => setTimeout(finish, 1000, code));   // 残ったブラウザが出力をつかんでいると close が来ない
  });
}

function printPart(r) {
  console.log('\n━━ ' + r.name + '（' + r.sec.toFixed(1) + ' 秒）━━\n' + r.out.trimEnd());
  if (r.error) console.log('  異常終了: ' + r.error);
  if (r.fail || r.error) console.log('--- サーバーの記録 ---\n' + r.serverLog + '\n--- 標準エラー ---\n' + r.err.slice(-3000));
}

async function main(names) {
  const unknown = names.filter(n => !PARTS[n]);
  if (unknown.length) throw new Error('知らない部分です: ' + unknown.join(', ') + '（' + Object.keys(PARTS).join(' / ') + '）');
  const t0 = Date.now(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mdm-selftest-'));
  const app = path.join(tmp, path.basename(appPath()));
  fs.copyFileSync(appPath(), app);
  console.log('アプリ本体: ' + appPath() + '\n実行中: ' + names.join('・'));
  const results = [], queue = names.slice();
  const worker = async () => { while (queue.length) { const r = await startPart(queue.shift(), tmp, app); printPart(r); results.push(r); } };
  await Promise.all(Array.from({ length: MAX_PARALLEL }, worker));
  const sum = k => results.reduce((a, r) => a + r[k], 0);
  const broken = results.filter(r => r.error).map(r => r.name), ng = sum('fail') > 0 || broken.length > 0;
  cleanUp(tmp, { keep: ng });
  console.log('\n合格 ' + sum('pass') + ' / 不合格 ' + sum('fail') + (broken.length ? ' / 異常終了 ' + broken.join('・') : '')
    + '（' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒' + (ng ? '・作業フォルダ ' + tmp : '') + '）');
  exitNow(ng ? 1 : 0);
}

const arg = k => { const a = process.argv.find(x => x.startsWith('--' + k + '=')); return a && a.slice(k.length + 3); };
if (arg('child')) runPart(arg('child'), arg('tmp'));
else main(arg('part') ? arg('part').split(',') : Object.keys(PARTS)).catch(e => { console.error(e); process.exit(1); });
