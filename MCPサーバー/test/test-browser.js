// 試験で使うブラウザ（画面なしの Chrome）の起動・タブ・終了と、作業フォルダの削除。
//   ・終了に browser.close() を使わない: Windows では Chrome が終了の指示から 5 秒以上残り、続けて puppeteer が実行する taskkill /T が
//     パソコンの負荷によって数秒〜60 秒かかる（その間 Node も止まる）。プロセスを直接止め、残ったものは cleanUp がまとめて片付ける。
//   ・起動した Chrome が、最初のページの表示で 90 秒以上止まることがある（このパソコンで数回〜十数回に 1 回・アプリの中身とは無関係。
//     待っても直らず、起動し直すと直る）。launchReady が小さなページの表示で確かめ、止まっていれば起動し直す。
//   ・Windows では、試験全体を画面に表示しない別のデスクトップで実行する（hidden-desktop.js。この読み込みだけで働く）。
//   ・起動直後の Chrome は部品の更新を取りに行く。127.0.0.1 と localhost のほかは名前を引かせず、外と通信させない。
'use strict';
const path = require('path');
const fs = require('fs');
const { execFileSync, spawn } = require('child_process');
const { pathToFileURL } = require('url');
const { runOnHiddenDesktop } = require('./hidden-desktop');

if (require.main !== module) runOnHiddenDesktop();   // 後片付けだけの実行（--clean-up）を除く
const puppeteer = require('puppeteer');

const NAV_TIMEOUT = 90000;   // 負荷が高いとアプリの表示に 30 秒（puppeteer の既定）以上かかることがある
const READY_TIMEOUT = 8000;   // 小さなページの表示を待つ時間（ふだんは 1〜5 秒で表示される）
// --lang=ja: 日付の欄の入力の順序（年/月/日）を、パソコンの表示の言語に関係なく同じにする（GitHub のパソコンは英語）
const ARGS = ['--lang=ja', '--proxy-server=direct://', '--proxy-bypass-list=*', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost'];

// ページを表示できる状態のブラウザを返す。launch は起動する関数、tmp は確かめるための小さなページを置くフォルダ
async function launchReady(launch, tmp, note) {
  const ready = path.join(tmp, 'ready.html');
  fs.writeFileSync(ready, '<!DOCTYPE html><title>ready</title>');
  for (let i = 1; ; i++) {
    const browser = await launch();
    try {
      const page = (await browser.pages())[0];
      await page.goto(pathToFileURL(ready).href, { timeout: READY_TIMEOUT });
      await page.goto('about:blank', { timeout: READY_TIMEOUT });
      return browser;
    } catch (e) {
      killChrome(browser);
      if (i === 4) throw new Error('ブラウザがページを表示できません（4 回起動）: ' + e.message);
      note('  注意 ブラウザを起動し直しました（' + i + ' 回目の起動で表示が止まった）');
    }
  }
}

// opt は puppeteer.launch に渡す条件の追加・上書き
function launchChrome(tmp, opt = {}) {
  return launchReady(() => puppeteer.launch(Object.assign({
    channel: 'chrome', headless: true, args: ARGS, timeout: NAV_TIMEOUT,
    userDataDir: fs.mkdtempSync(path.join(tmp, 'chrome-')), env: Object.assign({}, process.env, { TEMP: tmp, TMP: tmp })
  }, opt)), tmp, console.log);
}

// target はブラウザか、保存領域（localStorage など）を分けた BrowserContext
async function openTab(target) {
  const page = await target.newPage();
  page.setDefaultNavigationTimeout(NAV_TIMEOUT);
  page.on('dialog', d => d.accept().catch(() => {}));
  return page;
}

function killChrome(browser) {
  const p = browser.process();
  if (p && p.exitCode === null && p.signalCode === null) p.kill('SIGKILL');
}

// 試験の終了。puppeteer は Node の終了時にも taskkill /T の完了を待つので、その処理を外してから終わる（ブラウザは killChrome で停止済み）
function exitNow(code) {
  process.stdout.write('', () => { process.removeAllListeners('exit'); process.exit(code); });
}

// 作業フォルダ（mkdtemp で作った一意の名前）の中にプロファイルを持つブラウザだけを止め、keep でなければフォルダを消す。
//   止めたブラウザが実際に消えるまで十数秒かかることがあるので、別のプロセスに任せて試験はすぐ終わる（最長 2 分くり返す）。
function cleanUp(tmp, { keep = false } = {}) {
  spawn(process.execPath, [__filename, '--clean-up', tmp, keep ? 'keep' : 'remove'], { detached: true, stdio: 'ignore', windowsHide: true, cwd: __dirname }).unref();
}

function stopBrowsersOf(tmp) {
  const key = path.basename(tmp);
  const win = "Get-CimInstance Win32_Process | Where-Object { $_.Name -like 'chrome*' -and $_.CommandLine -like '*" + key + "*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }";
  try {
    if (process.platform === 'win32') execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', win], { stdio: 'ignore', timeout: 60000, windowsHide: true });
    else execFileSync('pkill', ['-9', '-f', 'chrome.*' + key], { stdio: 'ignore' });
  } catch (_) {}   // 残っているブラウザが無いときも 0 以外で終わる
}

async function cleanUpNow(tmp, keep) {
  for (const end = Date.now() + 120000; Date.now() < end;) {
    stopBrowsersOf(tmp);
    if (keep) return;
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}   // まだファイルをつかんでいる
    if (!fs.existsSync(tmp)) return;
    await new Promise(r => setTimeout(r, 2000));
  }
}

if (require.main === module && process.argv[2] === '--clean-up') cleanUpNow(process.argv[3], process.argv[4] === 'keep');
module.exports = { ARGS, NAV_TIMEOUT, launchReady, launchChrome, openTab, killChrome, cleanUp, exitNow };
