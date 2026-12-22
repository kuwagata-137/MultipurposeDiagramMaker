// 試験で起動する MCP サーバーに先に読み込ませ（NODE_OPTIONS の --require）、サーバーが起動するブラウザの条件だけを試験用にそろえる。
//   ・127.0.0.1 と localhost のほかは名前を引かせない（理由は ../test-browser.js の冒頭）
//   ・表示が止まったブラウザは起動し直す（同じく冒頭の説明）
//   ・アプリを開く待ち時間を延ばす（パソコンの負荷が高いと、既定の 30 秒を過ぎることがある）
'use strict';
const Module = require('module');
const os = require('os');
const puppeteer = require('puppeteer');
const { ARGS, NAV_TIMEOUT, launchReady } = require('../test-browser');

async function launchForTest(opt) {
  const full = Object.assign({ timeout: NAV_TIMEOUT }, opt, { args: [...new Set([...((opt && opt.args) || []), ...ARGS])] });
  const browser = await launchReady(() => puppeteer.launch(full), os.tmpdir(), console.error);   // 標準出力は MCP の通信に使う
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async (...a) => { const page = await newPage(...a); page.setDefaultNavigationTimeout(NAV_TIMEOUT); return page; };
  return browser;
}

// puppeteer の公開関数は書き換えられないので、require('puppeteer') の返す値を差し替える
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === 'puppeteer' ? { ...puppeteer, launch: launchForTest } : load.call(this, request, ...rest);
};
