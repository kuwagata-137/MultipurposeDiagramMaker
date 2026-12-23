// ブラウザを使う試験と撮影を、画面に表示しない別のデスクトップで実行する（Windows 専用。ほかの OS では何もしない）。
//   画面なし（headless）の Chrome も、Windows では日本語入力の状態を示す小さな窓を表示状態で作る。使用中の画面と同じデスクトップで
//   起動すると、使用中のアプリのキーボード入力に影響するおそれがあるため、入力先が分かれている別のデスクトップの中だけで起動する。
'use strict';
const path = require('path');
const { spawnSync } = require('child_process');

const quote = s => '"' + String(s).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1') + '"';

// まだ別のデスクトップの中でなければ、同じ引数で今のスクリプトを実行し直して、その結果で終わる
function runOnHiddenDesktop() {
  if (process.platform !== 'win32' || process.env.MDM_HIDDEN_DESKTOP === '1') return;
  const line = [...process.execArgv, path.resolve(process.argv[1]), ...process.argv.slice(2)].map(quote).join(' ');
  const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'hidden-desktop.ps1'), '-Exe', process.execPath], {
    stdio: 'inherit', windowsHide: true, env: Object.assign({}, process.env, { MDM_HIDDEN_DESKTOP: '1', MDM_HIDDEN_LINE: line })
  });
  if (r.status !== null) process.exit(r.status);
  console.error('表示しないデスクトップで実行できません: ' + (r.error ? r.error.message : r.signal));   // 使用中の画面では実行しない
  process.exit(1);
}

module.exports = { runOnHiddenDesktop };
