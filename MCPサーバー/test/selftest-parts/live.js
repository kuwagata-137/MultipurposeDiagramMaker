// 開いている画面（「AI連携」ボタン・接続コード・Origin の検査・OFF の間は通信しない）。
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');
const WebSocket = require('ws');
const { appPath } = require('../../lib/app');
const { openTab } = require('../test-browser');

const sleep = ms => new Promise(r => setTimeout(r, ms));
// 条件が成り立つまで待つ（最長 15 秒）。成り立たなくても止めず、続く check で不合格にする
// v9.1.0 から「AI連携」ボタンは左の「ファイル」の欄の中にある（v9.0.0 はメニューバーにあり、欄は無い）
const showAiButton = page => page.evaluate(() => { if (typeof uiPane === 'function') uiPane('file', true); });
async function until(cond) { for (let i = 0; i < 150 && !(await cond()); i++) await sleep(100); }

module.exports = async function live({ check, call, J, launchChrome, port: PORT, tmp: TMP }) {
  console.log('■ 開いている画面（AI連携）');
  {
    const sessions0 = J(await call('mdm_sessions', {}));
    check('待ち受けている', sessions0.live && sessions0.live.status === 'listening', sessions0.live);
    const b = await launchChrome();
    // (a) file:// で開いて OFF のままなら通信しない
    const pf = await openTab(b);
    const cdp = await pf.target().createCDPSession(); await cdp.send('Network.enable');
    let wsCount = 0, netCount = 0;
    cdp.on('Network.webSocketCreated', () => wsCount++);
    pf.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) netCount++; });
    await pf.goto(pathToFileURL(appPath()).href + '?mdmPort=' + PORT);
    await sleep(1200);
    check('AI連携 OFF の間は通信しない', wsCount === 0 && netCount === 0, { wsCount, netCount });
    await pf.click('.dtype-card'); await sleep(300);   // 起動直後の「新規作成」で図種を選んでから（ダイアログがボタンを覆っている）
    await showAiButton(pf); await pf.click('#btn-ai-link');
    await pf.type('#ai-code-input', 'AAAA-AAAA'); await pf.keyboard.press('Enter');
    await until(() => pf.evaluate(() => !!document.getElementById('ai-code-modal')));
    check('違う接続コードではつながらず、入力し直せる', wsCount === 1 && await pf.evaluate(() => !!document.getElementById('ai-code-modal') && !document.getElementById('btn-ai-link').classList.contains('on')),
      { wsCount, page: await pf.evaluate(() => ({ button: document.getElementById('btn-ai-link').className, socket: _mdmWs && _mdmWs.readyState, toast: (document.getElementById('toast') || {}).textContent })) });
    await pf.type('#ai-code-input', sessions0.live.code.toLowerCase()); await pf.keyboard.press('Enter');
    await until(() => pf.$eval('#btn-ai-link', el => el.classList.contains('on')));
    check('file:// の画面がつながる（Origin null・接続コード）', wsCount === 2 && await pf.$eval('#btn-ai-link', el => el.classList.contains('on')));
    // (b) サーバーが配るアプリを、接続コードつきの URL で開く
    const pl = await openTab(b);
    await pl.setViewport({ width: 1440, height: 900 });
    await pl.goto(sessions0.live.url);
    await until(() => pl.$eval('#btn-ai-link', el => el.classList.contains('on')));
    const ss1 = J(await call('mdm_sessions', {}));
    const lives = ss1.documents.filter(d => d.kind === 'live');
    check('2 つの画面が一覧に出る', lives.length === 2, lives.map(x => x.session));
    // URL で開いた方（http）の windowId を画面から読む
    const wid = await pl.evaluate(() => _mdmWinId);
    const L = 'live:' + wid;
    const nw = await call('mdm_new', { session: L, type: 'swimlane', lanes: ['受付', '審査'], name: '画面の図' });
    check('画面で新しい図を作る', !nw.isError, nw.content[0].text);
    const ap = await call('mdm_apply', { session: L, ops: [{ op: 'node.add', ref: 'a', type: 'rect', text: '申込を受ける', lane: '受付' }, { op: 'node.add', ref: 'b', type: 'rect', text: '審査する', lane: '審査' }, { op: 'edge.add', from: '@a', to: '@b' }] });
    check('画面に置く（mdm_apply）', !ap.isError, ap.content[0].text);
    const dom = await pl.evaluate(() => ({ n: document.querySelectorAll('#g-nodes [data-nid]').length, hint: document.getElementById('hint').textContent }));
    check('画面の DOM に出る・ヒント「AI が編集」', dom.n >= 2 && /AI が編集/.test(dom.hint), dom);
    await pl.click('#canvas-wrap', { offset: { x: 5, y: 5 } }).catch(() => {});
    await pl.keyboard.down('Control'); await pl.keyboard.press('z'); await pl.keyboard.up('Control');
    await until(() => pl.evaluate(() => S.nodes.length === 0));
    const afterZ = await pl.evaluate(() => S.nodes.length);
    check('画面で Ctrl+Z 1 回で AI の操作が戻る', afterZ === 0, afterZ);
    await pl.keyboard.down('Control'); await pl.keyboard.press('y'); await pl.keyboard.up('Control');
    const dirty = await pl.evaluate(() => isDirty());
    const ng = await call('mdm_new', { session: L, type: 'flowchart' });
    check('未保存の画面は force 無しで置き換えない', dirty && ng.isError && /force/.test(ng.content[0].text), ng.content[0].text);
    const ok2 = await call('mdm_new', { session: L, type: 'flowchart', force: true });
    check('force:true なら置き換える', !ok2.isError);
    const sv = J(await call('mdm_run', { session: L, command: 'doc.saveHtml', args: {} })).result;
    const btn = (/<button\b[^>]*\bid="btn-ai-link"[^>]*>/.exec(sv.html) || [])[0], m = btn && /\bclass="([^"]*)"/.exec(btn);   // 属性の順は版によって違う
    check('保存 HTML に「接続中」が残らない', m && !/\bon\b|pending/.test(m[1]) && !/>接続中</.test(sv.html), m && m[1]);
    check('画面のボタンは点いたまま', await pl.$eval('#btn-ai-link', el => el.classList.contains('on')));
    // (c) ほかのサイトからの接続は断る
    const evil = await new Promise(res => {
      const ws = new WebSocket('ws://127.0.0.1:' + PORT, { origin: 'http://evil.example' });
      ws.on('open', () => { ws.close(); res('open'); }); ws.on('error', () => res('rejected')); ws.on('unexpected-response', () => res('rejected'));
    });
    check('ほかのサイトからの接続は断る', evil === 'rejected', evil);
    // (d) OFF にすると一覧から消える
    await showAiButton(pl); await pl.click('#btn-ai-link');
    let ss2; await until(async () => { ss2 = J(await call('mdm_sessions', {})); return ss2.documents.filter(d => d.kind === 'live').length === 1; });
    check('OFF で一覧から消える', ss2.documents.filter(d => d.kind === 'live').length === 1);
    await pl.screenshot({ path: path.join(TMP, 'live_toolbar.png'), clip: { x: 900, y: 30, width: 540, height: 110 } }).catch(() => {});
  }
};
