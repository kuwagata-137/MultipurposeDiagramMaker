// MCP サーバーの自動テスト（MCP の公式クライアントで stdio 経由に実行）。
//   実行: リポジトリのルートで node MCPサーバー/test/selftest.js
//   画面なし（全 10 図種・書き出し・保存と読み込み・誤りの扱い）と、開いている画面（「AI連携」ボタン・Origin の検査・
//   OFF の間は通信しない）、網羅表（画面のボタンの関数が命令か除外表にある）を確かめる。
'use strict';
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
const puppeteer = require('puppeteer');
const WebSocket = require('ws');
const { appPath, REPO } = require('../lib/app');

const PORT = 18766;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mdm-selftest-'));
let pass = 0, failN = 0;
const check = (name, cond, detail) => {
  if (cond) { pass++; console.log('  ok  ' + name); }
  else { failN++; console.log('  NG  ' + name + (detail !== undefined ? '  → ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 400) : '')); }
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const transport = new StdioClientTransport({
    command: process.execPath, args: [path.join(REPO, 'MCPサーバー', 'server.js')], cwd: REPO,
    env: Object.assign({}, process.env, { MDM_LIVE_PORT: String(PORT), MDM_ALLOWED_DIRS: TMP }), stderr: 'pipe'
  });
  const serverLog = [];
  transport.stderr && transport.stderr.on('data', d => serverLog.push(String(d)));
  const client = new Client({ name: 'mdm-selftest', version: '1.0.0' });
  await client.connect(transport);
  const call = async (name, args) => client.callTool({ name, arguments: args || {} });
  const J = r => { try { return JSON.parse(r.content[0].text); } catch (_) { return r.content && r.content[0] && r.content[0].text; } };
  const run = async (session, command, args) => { const r = await call('mdm_run', { session, command, args: args || {} }); return r.isError ? { error: r.content[0].text } : J(r).result; };

  console.log('■ ツール');
  const tools = (await client.listTools()).tools.map(t => t.name).sort();
  const want = ['mdm_apply', 'mdm_close', 'mdm_export', 'mdm_get_document', 'mdm_list_commands', 'mdm_new', 'mdm_open', 'mdm_run', 'mdm_save', 'mdm_screenshot', 'mdm_sessions'];
  check('ツールが 11 個', JSON.stringify(tools) === JSON.stringify(want), tools);
  const cmds = J(await call('mdm_list_commands', {}));
  check('命令の一覧が返る（40 以上）', Array.isArray(cmds) && cmds.length >= 40, cmds && cmds.length);
  check('命令に入力スキーマがある', cmds.every(c => c.inputSchema && c.inputSchema.type === 'object'));

  console.log('■ 全 10 図種: 作る → 置く → 取得 → Ctrl+Z 1 回');
  const types = ['swimlane', 'flowchart', 'bpmn', 'statechart', 'er', 'orgchart', 'sequence', 'gantt', 'mindmap', 'uml'];
  const sess = {};
  for (const t of types) {
    const r = await call('mdm_new', { type: t, name: 'テスト ' + t, lanes: ['営業', '経理', '倉庫'] });
    const nw = J(r);
    check(t + ': mdm_new', !r.isError && nw.session, nw);
    const s = sess[t] = nw.session;
    const shapes = await run(s, 'catalog.shapes');
    const n0 = J(await call('mdm_get_document', { session: s, compact: true })).nodes.length;
    const ops = [];
    let k = 0;
    for (const sh of shapes) {
      const ref = 'n' + (k++);
      if (sh.type === 'mind_root') continue;
      if (t === 'gantt' && sh.type === 'gantt_summary') { ops.push({ op: 'node.add', type: sh.type, text: 'フェーズ', members: ['@n0'] }); continue; }
      if (t === 'sequence' && sh.type === 'activation') { ops.push({ op: 'node.add', ref, type: sh.type, lifeline: '@n0' }); continue; }
      if (t === 'mindmap') { ops.push({ op: 'node.add', ref, type: sh.type, text: sh.label, parent: k > 1 ? '@n0' : undefined }); continue; }
      ops.push({ op: 'node.add', ref, type: sh.type, text: sh.label, lane: ['swimlane', 'bpmn'].includes(t) ? (k % 3) : undefined });
    }
    ops.forEach(o => Object.keys(o).forEach(key => o[key] === undefined && delete o[key]));
    const plain = shapes.filter(x => !/group|org_group|crosslane|doc|supplement|parallelogram|activation|gantt_summary|mind_root|lifeline/.test(x.type)).map((x, i) => i);
    if (t !== 'mindmap' && t !== 'gantt') {
      const firstTwo = shapes.map((x, i) => ({ x, i })).filter(o => !/group|org_group|doc|supplement|activation|gantt_summary|mind_root/.test(o.x.type)).slice(0, 2);
      if (firstTwo.length === 2) ops.push({ op: 'edge.add', from: '@n' + firstTwo[0].i, to: '@n' + firstTwo[1].i, label: 'つなぐ' });
    }
    const ap = await call('mdm_apply', { session: s, ops });
    check(t + ': mdm_apply（' + ops.length + ' 件）', !ap.isError, ap.content[0].text);
    const doc = J(await call('mdm_get_document', { session: s }));
    const added = doc.nodes.length - n0;
    check(t + ': 置いたシェイプが図にある', added >= ops.filter(o => o.op === 'node.add').length, { added, n0, ops: ops.length });
    check(t + ': 未保存になる', doc.dirty === true);
    const u = await run(s, 'edit.undo');
    const doc2 = J(await call('mdm_get_document', { session: s, compact: true }));
    check(t + ': Ctrl+Z 1 回で置く前に戻る', u && u.undone && doc2.nodes.length === n0, { u, n: doc2.nodes.length, n0 });
    await run(s, 'edit.redo');
    const lay = await run(s, 'layout.auto');
    check(t + ': 整列', lay === null || (lay && !lay.error), lay);
    void plain;
  }

  console.log('■ 書き出し');
  const sw = sess.swimlane;
  const png = await call('mdm_export', { session: sw, format: 'png', path: path.join(TMP, 'swim') });
  const pj = J(png);
  check('PNG: ファイルと画像', !png.isError && fs.readFileSync(pj.path).slice(1, 4).toString() === 'PNG' && png.content[1] && png.content[1].type === 'image', png.content[0].text);
  const svg = await call('mdm_export', { session: sw, format: 'svg' });
  check('SVG: 文字列', !svg.isError && /^<\?xml/.test(svg.content[0].text) && /<svg/.test(svg.content[0].text));
  const pdf = await call('mdm_export', { session: sw, format: 'pdf', path: path.join(TMP, 'swim.pdf') });
  const pdj = J(pdf);
  check('PDF: ファイルとページ数', !pdf.isError && pdj.pages >= 1 && fs.readFileSync(pdj.path).slice(0, 4).toString() === '%PDF', pdf.content[0].text);
  await run(sw, 'doc.set', { printPaper: 'A3', printOrient: 'landscape', printFitTall: 1, printFitWide: 1 });
  const pdf2 = J(await call('mdm_export', { session: sw, format: 'pdf', path: path.join(TMP, 'swim_a3.pdf') }));
  check('PDF: ページ数の指定（縦1×横1）', pdf2.pages === 1 && pdf2.paper && pdf2.paper.name === 'A3', pdf2);
  const xlsx = await call('mdm_export', { session: sess.gantt, format: 'xlsx', path: path.join(TMP, 'gantt.xlsx') });
  check('Excel（ガント）', !xlsx.isError && fs.readFileSync(J(xlsx).path).slice(0, 2).toString() === 'PK', xlsx.content[0].text);
  const xlsxNg = await call('mdm_export', { session: sw, format: 'xlsx', path: path.join(TMP, 'x.xlsx') });
  check('Excel はガント以外では誤り', xlsxNg.isError);
  for (const f of ['md', 'opml', 'mm']) {
    const r = await call('mdm_export', { session: sess.mindmap, format: f });
    check('マインドマップ ' + f, !r.isError && r.content[0].text.length > 10 && (f !== 'md' || /^- /.test(r.content[0].text)), r.content[0].text.slice(0, 80));
  }
  console.log('■ v8.33・v8.34 で増えた操作');
  {
    const d = J(await call('mdm_get_document', { session: sw }));
    const nid = d.nodes.find(n => n.type === 'rect').id, eid = d.edges[0].id;
    await run(sw, 'edit.setFormat', { ids: [nid], fill: '#FFEEDD', fillAlpha: 40, stroke: '#112233', weight: 3, font: '#C00000', gradient: { dir: 'r', color: '#FFFFFF' } });
    await run(sw, 'edit.setFormat', { ids: [eid], stroke: '#00AA00', weight: 2.25 });
    const d2 = J(await call('mdm_get_document', { session: sw }));
    const n = d2.nodes.find(x => x.id === nid), e = d2.edges.find(x => x.id === eid);
    check('書式: 塗り・枠線・太さ・文字の色・グラデーション', n.color === '#FFEEDD' && n.stroke === '#112233' && n.sw === 3 && n.textColor === '#C00000' && n.grad && n.grad.dir === 'r', n);
    check('書式: 接続線の色と太さ', e.color === '#00AA00' && e.sw === 2.25, e);
    await run(sw, 'edit.undo');
    const d3 = J(await call('mdm_get_document', { session: sw }));
    check('書式: Ctrl+Z 1 回で 1 命令ぶん戻る', d3.edges.find(x => x.id === eid).color == null && d3.nodes.find(x => x.id === nid).textColor === '#C00000');
    const bad = await call('mdm_run', { session: sw, command: 'edit.setFormat', args: { ids: [nid], fill: 'url(#x)' } });
    check('書式: 色でない値は誤り', bad.isError);
    const ds = await run(sw, 'doc.set', { printDate: false, printNamePt: 16, printDatePt: 10 });
    check('印刷のタイトル欄: 日付と文字サイズ', ds.print.date === false && ds.print.namePt === 16 && ds.print.datePt === 10, ds.print);
    const g = sess.gantt, gd = J(await call('mdm_get_document', { session: g }));
    const task = gd.nodes.find(x => x.type === 'gantt_task');
    const r = await run(g, 'gantt.addRow');
    await run(g, 'gantt.setCell', { task: task.id, row: r.id, value: '3 行目の本文', label: '工区' });
    await run(g, 'gantt.set', { nameLabel: '工事名' });
    const gd2 = J(await call('mdm_get_document', { session: g }));
    check('ガント: 情報欄の行を足して書く・タスク名の項目名', gd2.gantt.infoRows.includes(r.id) && gd2.gantt.nameLabel === '工事名' && JSON.stringify(gd2.nodes.find(x => x.id === task.id).cells || {}).includes('3 行目の本文'), gd2.gantt.infoRows);
    const del = await run(g, 'gantt.deleteRow', { row: r.id });
    check('ガント: 行を消す', del && !del.rows.includes(r.id), del);
  }
  const shot = await call('mdm_screenshot', { session: sess.flowchart });
  check('mdm_screenshot は画像', !shot.isError && shot.content[0].type === 'image' && shot.content[0].data.length > 1000);

  console.log('■ 保存と読み込み');
  const save = J(await call('mdm_save', { session: sw, path: path.join(TMP, 'swim_saved') }));
  check('保存（.html が付く）', save.path && save.path.endsWith('.html') && fs.statSync(save.path).size > 100000, save);
  const before = J(await call('mdm_get_document', { session: sw }));
  check('保存すると未保存でなくなる', before.dirty === false);
  const op = J(await call('mdm_open', { path: save.path }));
  const after = J(await call('mdm_get_document', { session: op.session }));
  const pick = d => JSON.stringify({ t: d.diagramType, o: d.orientation, n: d.name, l: d.lanes.map(x => [x.name, x.w]), nodes: d.nodes.map(x => [x.id, x.type, x.text, Math.round(x.x), Math.round(x.y)]), e: d.edges.map(x => [x.from, x.to, x.label]) });
  check('開き直すと同じ中身', pick(before) === pick(after), [pick(before).slice(0, 200), pick(after).slice(0, 200)]);
  const sv2 = J(await call('mdm_save', { session: op.session }));
  check('path を省くと開いたファイルへ上書き', sv2.path === save.path, sv2);
  // v8.34 で保存したファイル（v8 期の最後のアプリ。v8.34 を取り込んだ main のコミット 0bf1ac3）を開ける
  let oldOk = false, oldDetail = '';
  try {
    const oldHtml = execFileSync('git', ['show', '0bf1ac3:アプリケーション本体/MultipurposeDiagramMaker_v8.34.html'], { cwd: REPO, maxBuffer: 64 * 1024 * 1024 }).toString('utf8');
    const oldApp = path.join(TMP, 'old_app_v834.html'); fs.writeFileSync(oldApp, oldHtml);
    const b = await puppeteer.launch({ channel: 'chrome', headless: true, args: ['--proxy-server=direct://', '--proxy-bypass-list=*'] });
    const p = await b.newPage(); p.on('dialog', d => d.accept());
    await p.goto(pathToFileURL(oldApp).href);
    const saved = await p.evaluate(() => {
      doSelectDiagramType('swimlane');
      addNode('rect', 100, 140); addNode('diamond', 340, 260);
      S.nodes[0].text = '旧版の工程'; S.nodes[1].text = '旧版の判断';
      addEdge(S.nodes[0].id, S.nodes[1].id);
      return buildSaveHtml('旧版の図').html;
    });
    await b.close();
    const oldFile = path.join(TMP, 'saved_by_v834.html'); fs.writeFileSync(oldFile, saved);
    const o = J(await call('mdm_open', { path: oldFile }));
    const d = J(await call('mdm_get_document', { session: o.session }));
    oldOk = d.nodes.some(n => n.text === '旧版の工程') && d.nodes.some(n => n.text === '旧版の判断') && d.edges.length === 1 && d.appVer === '9.0.0';
    oldDetail = JSON.stringify(d.nodes.map(n => n.text));
  } catch (e) { oldDetail = e.message; }
  check('v8.34 で保存したファイルを開ける', oldOk, oldDetail);

  console.log('■ テキスト作図');
  const t2 = await run(sess.flowchart, 'import.text', { format: 'mermaid-flowchart', text: 'flowchart LR\nA[受付]-->B{在庫あり？}\nB-->|はい|C[出荷]\nB-->|いいえ|D[発注]' });
  check('Mermaid から作図', t2 && t2.nodeCount === 4 && t2.edgeCount === 3, t2);
  const t2d = J(await call('mdm_get_document', { session: sess.flowchart, compact: true }));
  check('作図後の向き＝横', t2d.orientation === 'horizontal');

  console.log('■ 誤りの扱い');
  const e1 = await call('mdm_new', { type: 'nope' });
  check('知らない図種は誤り', e1.isError);
  const e2 = await call('mdm_apply', { session: sw, ops: [{ op: 'node.update', id: 'zzz', text: 'x' }] });
  check('無い id は誤り', e2.isError && /見つかりません/.test(e2.content[0].text), e2.content[0].text);
  const e3 = await call('mdm_apply', { session: sw, ops: [{ op: 'node.add', type: 'rect', props: { foo: 1 } }] });
  check('知らないプロパティは誤り', e3.isError && /foo/.test(e3.content[0].text), e3.content[0].text);
  const nb = J(await call('mdm_get_document', { session: sw, compact: true })).nodes.length;
  const e4 = await call('mdm_apply', { session: sw, ops: [{ op: 'node.add', type: 'rect', text: 'a' }, { op: 'edge.add', from: '@zz', to: '@a' }] });
  const na = J(await call('mdm_get_document', { session: sw, compact: true })).nodes.length;
  check('途中で失敗したら全部取り消し', e4.isError && na === nb, { nb, na });
  const outside = process.platform === 'win32' ? 'C:\\Windows\\mdm-test.html' : '/etc/mdm-test.html';
  const e5 = await call('mdm_save', { session: sw, path: outside });
  check('許可外の場所へは保存しない', e5.isError && /読み書きできません/.test(e5.content[0].text), e5.content[0].text);
  const e6 = await call('mdm_open', { path: path.join(REPO, '..', 'nothing.html') });
  check('許可外の場所は開かない', e6.isError);
  const e7 = await call('mdm_run', { session: sw, command: 'no.such' });
  check('知らない命令は誤り', e7.isError);
  const e8 = await call('mdm_run', { session: sw, command: 'doc.set', args: { bogus: 1 } });
  check('知らない引数は誤り', e8.isError && /bogus/.test(e8.content[0].text));

  console.log('■ 網羅表（画面のボタンの関数 → 命令か除外表）');
  {
    const b = await puppeteer.launch({ channel: 'chrome', headless: true, args: ['--proxy-server=direct://', '--proxy-bypass-list=*'] });
    const p = await b.newPage(); p.on('dialog', d => d.accept());
    await p.setViewport({ width: 1440, height: 900 });
    await p.goto(pathToFileURL(appPath()).href);
    const res = await p.evaluate(async (types) => {
      const seen = new Set();
      const scan = () => document.querySelectorAll('*').forEach(el => {
        for (const at of el.getAttributeNames()) {
          if (!/^on/.test(at)) continue;
          const code = el.getAttribute(at) || '';
          (code.match(/[A-Za-z_$][\w$]*(?=\s*\()/g) || []).forEach(nm => { if (typeof window[nm] === 'function' && !/^(event|Math|String|Number|parseInt|parseFloat|setTimeout)$/.test(nm)) seen.add(nm); });
        }
      });
      for (const t of types) {
        await MDM.run('doc.new', { type: t, lanes: ['a', 'b'] });
        await MDM.run('ops.apply', { ops: [{ op: 'node.add', type: (await MDM.run('catalog.shapes')).result[0].type }] });
        scan();
      }
      const cov = MDM.coverage, names = new Set(MDM.list().map(c => c.name));
      const missing = [...seen].filter(n => !cov.commands[n] && !cov.excluded[n]);
      const badMap = Object.entries(cov.commands).filter(([, c]) => !names.has(c));
      return { seen: seen.size, missing, badMap };
    }, types);
    await b.close();
    check('画面のボタンの関数がすべて命令か除外表にある（' + res.seen + ' 個）', res.missing.length === 0, res.missing);
    check('網羅表の命令名がすべて実在する', res.badMap.length === 0, res.badMap);
  }

  console.log('■ 開いている画面（AI連携）');
  {
    const sessions0 = J(await call('mdm_sessions', {}));
    check('待ち受けている', sessions0.live && sessions0.live.status === 'listening', sessions0.live);
    const b = await puppeteer.launch({ channel: 'chrome', headless: true, args: ['--proxy-server=direct://', '--proxy-bypass-list=*'] });
    // (a) file:// で開いて OFF のままなら通信しない
    const pf = await b.newPage(); pf.on('dialog', d => d.accept());
    const cdp = await pf.target().createCDPSession(); await cdp.send('Network.enable');
    let wsCount = 0, netCount = 0;
    cdp.on('Network.webSocketCreated', () => wsCount++);
    pf.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) netCount++; });
    await pf.goto(pathToFileURL(appPath()).href + '?mdmPort=' + PORT);
    await sleep(1200);
    check('AI連携 OFF の間は通信しない', wsCount === 0 && netCount === 0, { wsCount, netCount });
    await pf.click('.dtype-card'); await sleep(300);   // 起動直後の「新規作成」で図種を選んでから（ダイアログがボタンを覆っている）
    await pf.click('#btn-ai-link');
    await pf.type('#ai-code-input', 'AAAA-AAAA'); await pf.keyboard.press('Enter'); await sleep(800);
    check('違う接続コードではつながらず、入力し直せる', wsCount === 1 && await pf.evaluate(() => !!document.getElementById('ai-code-modal') && !document.getElementById('btn-ai-link').classList.contains('on')));
    await pf.type('#ai-code-input', sessions0.live.code.toLowerCase()); await pf.keyboard.press('Enter');
    await sleep(1200);
    check('file:// の画面がつながる（Origin null・接続コード）', wsCount === 2 && await pf.$eval('#btn-ai-link', el => el.classList.contains('on')));
    // (b) サーバーが配るアプリを、接続コードつきの URL で開く
    const pl = await b.newPage(); pl.on('dialog', d => d.accept());
    await pl.setViewport({ width: 1440, height: 900 });
    await pl.goto(sessions0.live.url);
    await sleep(1500);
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
    await sleep(300);
    const afterZ = await pl.evaluate(() => S.nodes.length);
    check('画面で Ctrl+Z 1 回で AI の操作が戻る', afterZ === 0, afterZ);
    await pl.keyboard.down('Control'); await pl.keyboard.press('y'); await pl.keyboard.up('Control');
    const dirty = await pl.evaluate(() => isDirty());
    const ng = await call('mdm_new', { session: L, type: 'flowchart' });
    check('未保存の画面は force 無しで置き換えない', dirty && ng.isError && /force/.test(ng.content[0].text), ng.content[0].text);
    const ok2 = await call('mdm_new', { session: L, type: 'flowchart', force: true });
    check('force:true なら置き換える', !ok2.isError);
    const sv = J(await call('mdm_run', { session: L, command: 'doc.saveHtml', args: {} })).result;
    const m = /<button class="([^"]*)" id="btn-ai-link"/.exec(sv.html);
    check('保存 HTML に「接続中」が残らない', m && !/\bon\b|pending/.test(m[1]) && !/>接続中</.test(sv.html), m && m[1]);
    check('画面のボタンは点いたまま', await pl.$eval('#btn-ai-link', el => el.classList.contains('on')));
    // (c) ほかのサイトからの接続は断る
    const evil = await new Promise(res => {
      const ws = new WebSocket('ws://127.0.0.1:' + PORT, { origin: 'http://evil.example' });
      ws.on('open', () => { ws.close(); res('open'); }); ws.on('error', () => res('rejected')); ws.on('unexpected-response', () => res('rejected'));
    });
    check('ほかのサイトからの接続は断る', evil === 'rejected', evil);
    // (d) OFF にすると一覧から消える
    await pl.click('#btn-ai-link'); await sleep(500);
    const ss2 = J(await call('mdm_sessions', {}));
    check('OFF で一覧から消える', ss2.documents.filter(d => d.kind === 'live').length === 1);
    await pl.screenshot({ path: path.join(TMP, 'live_toolbar.png'), clip: { x: 900, y: 30, width: 540, height: 110 } }).catch(() => {});
    await b.close();
  }

  console.log('■ 後片付け');
  for (const id of Object.values(sess)) await call('mdm_close', { session: id });
  await client.close();
  console.log('\n合格 ' + pass + ' / 不合格 ' + failN + '（作業フォルダ ' + TMP + '）');
  if (failN) { console.log('--- サーバーの記録 ---\n' + serverLog.join('').slice(-3000)); process.exit(1); }
}
main().catch(e => { console.error(e); process.exit(1); });
