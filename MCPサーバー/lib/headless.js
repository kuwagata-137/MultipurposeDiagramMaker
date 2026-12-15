// 画面なしの文書: puppeteer の Chromium で最新のアプリを開き、ページの中の window.MDM を呼ぶ。文書ごとに 1 ページ。
'use strict';
const { pathToFileURL } = require('url');
const { appPath } = require('./app');

const ARGS = ['--proxy-server=direct://', '--proxy-bypass-list=*', '--no-first-run', '--no-default-browser-check'];

class Headless {
  constructor(log) { this.log = log || (() => {}); this._browser = null; this._launching = null; }

  async browser() {
    if (this._browser && this._browser.connected) return this._browser;
    if (this._launching) return this._launching;
    this._launching = (async () => {
      const puppeteer = require('puppeteer');
      // 起動の順: 環境変数 MDM_CHROME → puppeteer に同梱の Chromium → インストール済みの Chrome → Edge
      const tries = [];
      if (process.env.MDM_CHROME) tries.push({ executablePath: process.env.MDM_CHROME });
      tries.push({}, { channel: 'chrome' }, { channel: 'msedge' });
      let last;
      for (const t of tries) {
        try {
          const b = await puppeteer.launch(Object.assign({ headless: true, args: ARGS }, t));
          this.log('ブラウザを起動しました: ' + (t.executablePath || t.channel || 'puppeteer 同梱'));
          b.on('disconnected', () => { if (this._browser === b) this._browser = null; });
          return b;
        } catch (e) { last = e; }
      }
      throw new Error('ブラウザを起動できません（Chrome か Edge を入れるか、環境変数 MDM_CHROME に実行ファイルを指定してください）: ' + (last && last.message));
    })();
    try { this._browser = await this._launching; } finally { this._launching = null; }
    return this._browser;
  }

  // 裏で開くページは、アプリ本体とページの中のデータしか読まない＝開いた図に何が書かれていても外へ通信できない
  async offline(page, allow) {
    await page.setRequestInterception(true);
    page.on('request', r => { (/^(data|blob|about):/.test(r.url()) || r.url() === allow ? r.continue() : r.abort()).catch(() => {}); });
  }

  // 新しいページでアプリを開き、MDM が使えるようになるまで待つ
  async openPage() {
    const b = await this.browser();
    const page = await b.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    page.on('dialog', d => d.accept().catch(() => {}));   // 画面なしでは確認ダイアログに答える人がいない（MDM の命令は確認を出さない）
    page.on('pageerror', e => this.log('ページのエラー: ' + e.message));
    const url = pathToFileURL(appPath()).href;
    await this.offline(page, url);
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => window.MDM && typeof window.MDM.run === 'function', { timeout: 30000 });
    return page;
  }

  async run(page, command, args) {
    return page.evaluate((c, a) => window.MDM.run(c, a), command, args || {});
  }

  // 印刷用の HTML を PDF に（用紙は HTML の @page が優先・無ければ paper の寸法）
  async pdf(html, paper) {
    const b = await this.browser();
    const page = await b.newPage();
    try {
      await page.setJavaScriptEnabled(false);   // 印刷用の HTML は中身だけが要る（中の処理は動かさない）
      await this.offline(page, null);
      await page.setContent(html, { waitUntil: 'load', timeout: 60000 });
      await page.evaluate(() => Promise.all([...document.images].map(img => img.complete ? null : new Promise(r => { img.onload = img.onerror = r; }))));
      const opt = { printBackground: true, preferCSSPageSize: true };
      if (paper && paper.widthMm && paper.heightMm) { opt.width = paper.widthMm + 'mm'; opt.height = paper.heightMm + 'mm'; }
      return Buffer.from(await page.pdf(opt));
    } finally { await page.close().catch(() => {}); }
  }

  async close() {
    const b = this._browser; this._browser = null;
    if (b) await b.close().catch(() => {});
  }
}
module.exports = { Headless };
