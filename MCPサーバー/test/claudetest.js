// 「Claudeに指示する」の自動テスト。本物の Claude には送らず、決まった答えを返す代役で確かめる。
//   実行: リポジトリのルートで node MCPサーバー/test/claudetest.js（画面の画像も残すなら SHOT=<フォルダ> を付ける）
//   API（SSE の受信・見出し・誤り）と、Claude の中（window.claude の sample）の両方・添付資料・反映と元に戻す・保存に残らないこと。
'use strict';
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');
const puppeteer = require('puppeteer');
const ExcelJS = require('../../開発資料/exceljs.bare.min.js');
const { appPath } = require('../lib/app');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mdm-claudetest-'));
const SHOT = process.env.SHOT || '';
const KEY = 'sk-ant-test-0000000000';   // 形だけの値（送り先は代役）
let pass = 0, failN = 0;
const check = (name, cond, detail) => {
  if (cond) { pass++; console.log('  ok  ' + name); }
  else { failN++; console.log('  NG  ' + name + (detail !== undefined ? '  → ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 500) : '')); }
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sse = (text, stop) => {
  const ev = o => 'event: ' + o.type + '\ndata: ' + JSON.stringify(o) + '\n\n';
  let s = ev({ type: 'message_start', message: { usage: { input_tokens: 1200, cache_read_input_tokens: 300 } } }) + ev({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  for (let i = 0; i < text.length; i += 40) s += ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(i, i + 40) } });
  return s + ev({ type: 'content_block_stop', index: 0 }) + ev({ type: 'message_delta', delta: { stop_reason: stop || 'end_turn' }, usage: { output_tokens: 99 } }) + ev({ type: 'message_stop' });
};

(async () => {
  const browser = await puppeteer.launch({ headless: true, args: ['--proxy-server=direct://', '--proxy-bypass-list=*', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost , EXCLUDE cdnjs.cloudflare.com', '--allow-file-access-from-files'] });
  const newPage = async (before) => {
    const page = await (await browser.createBrowserContext()).newPage();
    await page.setViewport({ width: 1440, height: 900 });
    page.errs = []; page.on('pageerror', e => page.errs.push(e.message)); page.on('dialog', d => d.accept());
    page.reqs = []; page.replies = [];
    await page.setRequestInterception(true);
    page.on('request', r => {
      const u = r.url();
      if (/^(file|data|blob):/.test(u)) return r.continue();
      if (u.startsWith('https://cdnjs.cloudflare.com/')) return r.continue();
      if (u.startsWith('https://api.anthropic.com/')) {
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
        if (r.method() === 'OPTIONS') return r.respond({ status: 200, headers: Object.assign({}, cors, { 'access-control-allow-headers': r.headers()['access-control-request-headers'] || '*' }) });
        page.reqs.push({ headers: r.headers(), body: JSON.parse(r.postData()) });
        const a = page.replies.shift() || { status: 500, json: { error: { type: 'api_error', message: 'no reply' } } };
        const go = () => r.respond(a.json ? { status: a.status, headers: cors, contentType: 'application/json', body: JSON.stringify(a.json) } : { status: 200, headers: cors, contentType: 'text/event-stream', body: sse(a.text, a.stop) }).catch(() => {});
        return a.wait ? setTimeout(go, a.wait) : go();
      }
      page.reqs.push({ url: u }); r.abort();
    });
    if (before) await page.evaluateOnNewDocument(before);
    await page.goto(pathToFileURL(appPath()).href, { waitUntil: 'load', timeout: 90000 });
    await page.waitForFunction(() => window.MDM);
    return page;
  };
  const shot = async (page, name) => { if (SHOT) await page.screenshot({ path: path.join(SHOT, name + '.png') }); };
  const idle = page => page.waitForFunction(() => !cl.busy, { timeout: 60000 });
  const last = page => page.evaluate(() => { const t = cl.turns[cl.turns.length - 1] || {}; return { state: t.state, err: t.err, reply: t.reply, warns: t.warns, diff: t.res && t.res.diff, n: S.nodes.length, e: S.edges.length, dt: S.diagramType, hi: S.hi, inp: document.getElementById('cl-input').value, atts: cl.atts.length }; });
  const ask = async (page, text, reply, how) => {
    if (reply) page.replies.push(...[].concat(reply));
    await page.click('#cl-input', { count: 3 }); await page.keyboard.press('Backspace'); await page.type('#cl-input', text);
    if (how === 'button') await page.click('#cl-send'); else { await page.keyboard.down('Control'); await page.keyboard.press('Enter'); await page.keyboard.up('Control'); }
    await sleep(60); await idle(page); return last(page);
  };
  const R = (reply, commands) => ({ text: JSON.stringify({ reply, commands }) });
  const ops = (...o) => ({ command: 'ops.apply', args: { ops: o } });

  console.log('■ 欄を開く・API キー');
  let p = await newPage();
  check('図の種類を選ぶ画面に「Claudeに指示して作る」がある', await p.$eval('#btn-nm-claude', e => e.offsetParent !== null));
  await shot(p, 'c01_new');
  await p.evaluate(() => doSelectDiagramType('swimlane'));
  check('欄は閉じた状態で始まる', await p.$eval('#claude-panel', e => e.style.display === 'none' && !e.childNodes.length));
  await p.click('#btn-claude');
  const labels = await p.$$eval('#claude-panel button', b => b.filter(x => x.offsetParent).map(x => x.textContent));
  check('入力欄・添付欄・「添付資料を選択」・「Claudeに指示」が出る', labels.some(x => x.includes('添付資料を選択')) && labels.includes('Claudeに指示') && await p.$eval('#cl-input', e => e.offsetParent !== null) && await p.$eval('#cl-drop', e => e.offsetParent !== null), labels);
  await shot(p, 'c02_panel');
  await p.type('#cl-input', 'x'); await p.click('#cl-send'); await sleep(100);
  check('キーが無ければ通信せず、キーの欄へ案内', p.reqs.length === 0 && await p.evaluate(() => document.activeElement.id === 'cl-key-input' && !cl.busy));
  await p.type('#cl-key-input', 'abc'); await p.keyboard.press('Enter');
  check('形の違うキーは受け付けない', await p.evaluate(() => clKey() === ''));
  await p.click('#cl-key-input', { count: 3 }); await p.type('#cl-key-input', KEY); await p.keyboard.press('Enter');
  check('キーを設定できる・file:// では localStorage に残さない', await p.evaluate(k => clKey() === k && localStorage.getItem('mdm-claude-key') === null && document.getElementById('cl-key').style.display === 'none', KEY));

  console.log('■ 指示 → 反映 → 元に戻す → やり直す → 修正指示');
  const h0 = await p.evaluate(() => S.hi);
  let r = await ask(p, '営業と倉庫の流れを作って', R('受注から出荷までを置きました。', [
    { command: 'ops.apply', args: { ops: [{ op: 'node.add', ref: 'a', type: 'rect', text: '受注を受ける', lane: 0 }, { op: 'node.add', ref: 'b', type: 'diamond', text: '在庫あり?', lane: 1 }] } },
    { command: 'ops.apply', args: { ops: [{ op: 'node.add', ref: 'c', type: 'rect', text: '出荷する', lane: 2 }, { op: 'edge.add', from: '@a', to: '@b' }, { op: 'edge.add', from: '@b', to: '@c', label: 'はい' }] } },
    { command: 'layout.auto', args: {} }]));
  check('Ctrl+Enter で送り、図に反映される（命令をまたぐ ref も使える）', r.state === 'done' && r.n === 3 && r.e === 2, r);
  check('反映内容に追加したシェイプと線が出る', r.diff.filter(d => d.k === 'add').length === 5 && r.diff.some(d => d.t.includes('受注を受ける')), r.diff);
  check('1 回の指示＝Ctrl+Z 1 回', r.hi === h0 + 1);
  const q = p.reqs[0];
  check('送り先の見出し（キー・版・ブラウザから）', q.headers['x-api-key'] === KEY && q.headers['anthropic-version'] === '2026-10-21' && q.headers['anthropic-dangerous-direct-browser-access'] === 'true', q.headers);
  check('モデルは Opus 5.6・ストリーミング・廃止の引数なし', q.body.model === 'claude-opus-5-6' && q.body.stream === true && !('temperature' in q.body) && !('thinking' in q.body), Object.keys(q.body));
  check('今の図と指示を渡す・命令の一覧に読み込みと取り消しを含めない', /【今の図】/.test(JSON.stringify(q.body.messages)) && /- ops\.apply:/.test(q.body.system[0].text) && !/- (doc\.load|edit\.undo|export\.png):/.test(q.body.system[0].text));
  check('説明文の大きさが 60KB 以下', Buffer.byteLength(q.body.system[0].text) < 60000, Buffer.byteLength(q.body.system[0].text));
  await sleep(2400); await shot(p, 'c03_done');
  const clickAct = async t => { const b = await p.evaluateHandle(t => [...document.querySelectorAll('.cl-acts button')].find(x => x.textContent.includes(t)), t); await b.click(); await sleep(50); };
  const fp = await p.evaluate(() => docFingerprint());
  await clickAct('元に戻す'); r = await last(p);
  check('「元に戻す」で指示の前に戻る', r.n === 0 && r.state === 'undone', r);
  await clickAct('やり直す');
  check('「やり直す」で同じ図に戻る', await p.evaluate(f => docFingerprint() === f, fp));
  r = await ask(p, '出荷の前に検品を入れて', R('検品を足しました。', [ops({ op: 'node.add', ref: 'k', type: 'rect', text: '検品する', lane: 2 })]), 'button');
  const m2 = p.reqs[1].body.messages;
  check('修正指示は前の指示と答えに続けて送る（図は最新だけ）', m2.length === 3 && m2[1].role === 'assistant' && /受注から出荷/.test(JSON.stringify(m2[1])) && !/【今の図】/.test(JSON.stringify(m2[0])) && /受注を受ける/.test(JSON.stringify(m2[2])), m2.map(x => x.role));
  check('「元に戻す」は最後の指示だけに出る', await p.$$eval('.cl-acts button', b => b.map(x => x.textContent)).then(a => a.length === 1 && a[0].includes('元に戻す')));
  await p.evaluate(() => { S.nodes[0].text = '手で直した'; render(); snap(); });
  await clickAct('元に戻す');
  check('あとで手で直した図は、確かめてから戻す', await p.evaluate(() => S.nodes.length === 4 && /手で直した所も/.test(document.getElementById('cl-log').textContent)));
  await shot(p, 'c04_confirm');
  await clickAct('元に戻す'); r = await last(p);
  check('確かめたあとは戻る', r.n === 3 && r.state === 'undone');
  await p.evaluate(() => undo()); check('Ctrl+Z で戻す前の図にも行ける', await p.evaluate(() => S.nodes.length === 4)); await p.evaluate(() => redo());

  console.log('■ 失敗したとき');
  const f0 = await p.evaluate(() => docFingerprint()), hi0 = await p.evaluate(() => S.hi);
  r = await ask(p, '壊す', [R('', [ops({ op: 'node.add', type: 'rect', text: '途中' }), { command: 'edit.setColor', args: { ids: ['無い'], fill: '#ff0000' } }]), R('', [{ command: 'doc.load', args: { state: {} } }])]);
  check('途中で失敗した命令は全部取り消し・履歴も増えない', r.state === 'ng' && await p.evaluate((f, h) => docFingerprint() === f && S.hi === h, f0, hi0), r);
  check('誤りを伝えて直させるのは 1 回だけ', p.reqs.length === 4 && /全部取り消しました。誤り: .*見つかりません/.test(JSON.stringify(p.reqs[3].body.messages)), p.reqs.length);
  check('書いた指示は入力欄に残る', r.inp === '壊す');
  await shot(p, 'c05_fail');
  r = await ask(p, '直る', [R('', [ops({ op: 'node.add', type: '無い種類' })]), R('直しました', [ops({ op: 'node.add', type: 'doc', text: '伝票' })])]);
  check('2 回目で直れば反映される', r.state === 'done' && r.n === 4, r);
  r = await ask(p, '質問', R('3 つの工程があります。', []));
  check('図を変えない答えも表示する', r.state === 'answer' && r.reply.includes('3 つ'), r);
  r = await ask(p, '途切れ', { text: '{"reply":"', stop: 'max_tokens' });
  check('途中で切れた答えは反映しない', r.state === 'ng' && /途中で切れ/.test(r.err));
  for (const [st, type, msg, re] of [[401, 'authentication_error', 'invalid x-api-key', /キーが正しくありません/], [429, 'rate_limit_error', 'x', /上限/], [400, 'invalid_request_error', 'Your credit balance is too low', /残高/], [503, 'overloaded_error', 'x', /混み合/]]) {
    r = await ask(p, 'e' + st, { status: st, json: { type: 'error', error: { type, message: msg } } }); check('HTTP ' + st + ' の案内', r.state === 'ng' && re.test(r.err), r.err);
  }
  p.replies.push(Object.assign(R('遅い', [ops({ op: 'node.add', type: 'rect' })]), { wait: 1500 }));
  await p.click('#cl-input', { count: 3 }); await p.type('#cl-input', '中止する'); await p.click('#cl-send'); await sleep(300);
  check('送信中はボタンが「中止」になる', await p.$eval('#cl-send', e => e.textContent === '中止')); await shot(p, 'c06_run');
  const nb = await p.evaluate(() => S.nodes.length); await p.click('#cl-send'); await idle(p); await sleep(1600);
  check('中止すると図は変わらない', (await last(p)).state === 'ng' && await p.evaluate(n => S.nodes.length === n, nb));
  check('Haiku では使えない指定を送らない', await (async () => { await p.evaluate(() => localStorage.setItem('mdm-claude-model', 'claude-haiku-5-5')); await ask(p, 'h', R('ok', [])); const b = p.reqs[p.reqs.length - 1].body; await p.evaluate(() => localStorage.removeItem('mdm-claude-model')); return b.model === 'claude-haiku-5-5' && !b.fallbacks; })());

  console.log('■ 図を丸ごと作る・別の図種');
  r = await ask(p, '工程表にして', R('工程表にしました', [{ command: 'doc.new', args: { type: 'gantt', name: '移転計画' } }, ops({ op: 'node.add', type: 'gantt_task', text: '荷造り', props: { startDate: '2026-12-14', endDate: '2026-12-16' } })]));
  check('新しい図種に置き換わる（未保存でも止めない＝欄から戻せる）', r.state === 'done' && r.dt === 'gantt' && /新しい図/.test(r.diff[0].t), r);
  await shot(p, 'c07_gantt');
  await clickAct('元に戻す'); check('「元に戻す」で前の図種ごと戻る', await p.evaluate(() => S.diagramType === 'swimlane' && S.nodes.length === 4));

  console.log('■ 保存に残らない');
  const html = await p.evaluate(() => buildSaveHtml('t').html);
  check('保存 HTML にキーも会話も入らない', !html.includes(KEY) && !html.includes('出荷の前に検品を入れて'));
  check('保存 HTML では欄が閉じている', /<div id="claude-panel" style="display: ?none;?"><\/div>/.test(html) && !/id="dock" style="(?!display: ?none)/.test(html), (html.match(/<div id="claude-panel"[^>]*>.{0,60}/) || [])[0]);
  check('保存のあとも欄の会話は残る', await p.evaluate(() => document.querySelectorAll('.cl-ask').length > 3 && document.getElementById('claude-panel').style.display === ''));
  check('API 以外へは通信していない', p.reqs.every(x => x.body), p.reqs.filter(x => !x.body));
  check('ページの誤りなし', !p.errs.length, p.errs);

  console.log('■ 添付資料');
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('手順'); ws.addRow(['番号', '工程', '担当']); ws.addRow([1, '見積を作る', '営業']); ws.addRow([2, { formula: '1+1', result: '承認する' }, '課長']);
  const fx = path.join(TMP, '手順.xlsx'); fs.writeFileSync(fx, Buffer.from(await wb.xlsx.writeBuffer()));
  const { Document, Packer, Paragraph, Table, TableRow, TableCell } = require('docx');
  const fd = path.join(TMP, '手順書.docx'); fs.writeFileSync(fd, await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph('1. 申請書を受け取る'), new Table({ rows: [new TableRow({ children: [new TableCell({ children: [new Paragraph('担当')] }), new TableCell({ children: [new Paragraph('総務部')] })] })] })] }] })));
  const pg = await browser.newPage(); await pg.setContent('<h1>作業手順</h1><p>倉庫で検品する</p>'); const fp1 = path.join(TMP, '手順.pdf'); await pg.pdf({ path: fp1 });
  const fi = path.join(TMP, '図.png'); await pg.screenshot({ path: fi }); await pg.close();
  const fs1 = path.join(TMP, 'sjis.csv'); fs.writeFileSync(fs1, Buffer.from([0x93, 0xfa, 0x95, 0x74, 0x2c, 0x31]));   // 「日付,1」の Shift_JIS
  const fz = path.join(TMP, '謎.bin'); fs.writeFileSync(fz, 'x');
  const fh = path.join(TMP, '前の図.html'); fs.writeFileSync(fh, html);
  const attach = async (page, files) => { const n = files.length + await page.evaluate(() => cl.atts.length); await (await page.$('#cl-file')).uploadFile(...files); await page.waitForFunction(n => cl.atts.length === n && cl.atts.every(a => a.state !== 'reading'), { timeout: 20000 }, n); };
  await p.evaluate(() => { cl.atts = []; clRender(); });
  await attach(p, [fx, fd, fp1, fi, fs1, fz, fh]);
  const at = await p.evaluate(() => cl.atts.map(a => ({ n: a.name, s: a.state, k: a.kind, t: (a.text || '').slice(0, 400), e: a.err })));
  check('Excel: シート名・値・数式の結果', /手順/.test(at[0].t) && /見積を作る/.test(at[0].t) && /承認する/.test(at[0].t), at[0]);
  check('Word: 段落と表', /申請書を受け取る/.test(at[1].t) && /担当 \| 総務部/.test(at[1].t), at[1]);
  check('Shift_JIS の CSV', at[4].t === '日付,1', at[4]);
  check('読めない種類は理由を出し、送らない', at[5].s === 'ng' && /種類/.test(at[5].e), at[5]);
  check('このアプリで保存した図は中の図だけ', /このアプリで保存した図の中身/.test(at[6].t) && /手で直した|受注/.test(at[6].t), at[6]);
  await shot(p, 'c08_attach');
  r = await ask(p, '資料から作って', R('資料を見ました', []));
  const c = p.reqs[p.reqs.length - 1].body.messages.slice(-1)[0].content;
  check('API: PDF は document・画像は image・文字は text で渡す', c.some(x => x.type === 'document' && x.source.media_type === 'application/pdf') && c.some(x => x.type === 'image') && c.some(x => x.type === 'text' && /見積を作る/.test(x.text)), c.map(x => x.type));
  check('cache_control は合わせて 4 つまで', JSON.stringify(p.reqs[p.reqs.length - 1].body).split('"cache_control"').length - 1 <= 4);
  r = await ask(p, 'もう一度', R('はい', []));
  check('次の指示でも前の資料を渡す', JSON.stringify(p.reqs[p.reqs.length - 1].body.messages).includes('見積を作る'));

  console.log('■ Claude の中（sample）');
  const p2 = await newPage(() => {
    window.__in = []; window.__out = [];
    const f = async (input, o) => { window.__in.push({ input, images: (o.images || []).length, cache: o.cache }); const x = window.__out.shift(); await new Promise(r => setTimeout(r, 30)); if (x.err) throw x.err; o.onText({ text: x.text, delta: x.text }); return { text: x.text, truncated: false }; };
    f.limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: 4, maxInputBytes: 2e7, mediaTypes: ['image/jpeg'] } });
    window.claude = { use: async n => n === 'sample' ? f : null };
  });
  await p2.click('#btn-nm-claude'); await sleep(50);
  check('種類を選ばずに始められる', await p2.evaluate(() => cl.open && S.diagramType === 'swimlane' && document.getElementById('new-modal').style.display === 'none'));
  check('API キーの欄は出ない', await p2.evaluate(() => document.getElementById('cl-key').style.display === 'none' && document.getElementById('cl-keybtn').style.display === 'none'));
  await attach(p2, [fp1, fi]);
  const ask2 = async (t, x) => { await p2.evaluate(x => window.__out.push(x), x); await p2.click('#cl-input', { count: 3 }); await p2.type('#cl-input', t); await p2.click('#cl-send'); await sleep(50); await idle(p2); return last(p2); };
  r = await ask2('フローチャートにして', R('作りました', [{ command: 'doc.new', args: { type: 'flowchart' } }, ops({ op: 'node.add', ref: 'a', type: 'terminal', text: '開始' }, { op: 'node.add', ref: 'b', type: 'rect', text: '検品' }, { op: 'edge.add', from: '@a', to: '@b' })]));
  const i1 = await p2.evaluate(() => window.__in[0]);
  check('sample: 図に反映', r.state === 'done' && r.dt === 'flowchart' && r.n === 2, r);
  check('sample: 最初と最後が user・文字だけ・PDF は文字と画像で渡す', i1.input[0].role === 'user' && i1.input[i1.input.length - 1].role === 'user' && i1.input.every(m => typeof m.content === 'string') && i1.images === 2 && /検品する/.test(i1.input[1].content) && i1.cache === false, [i1.images, i1.input[1] && i1.input[1].content.slice(0, 300)]);
  r = await ask2('x', { err: { code: 'rate_limited', reason: 'usage_limit', message: '' } }); check('sample: 利用上限の案内', /利用上限/.test(r.err), r.err);
  await p2.evaluate(() => { for (let i = 0; i < 1; i++) cl.atts.push({ name: '長い.txt', state: 'ok', kind: 'text', text: 'あ'.repeat(200000) }); });
  r = await ask2('長い', R('読みました', [])); const i3 = await p2.evaluate(() => { const x = window.__in[window.__in.length - 1]; return new TextEncoder().encode(x.input.map(m => m.content).join('')).length; });
  check('sample: 長い資料は上限（256KB）に収め、渡した割合を知らせる', i3 < 262144 && r.warns.some(w => /先頭の約/.test(w)), [i3, r.warns, r.err]);
  check('sample: ページの誤りなし・外への通信は cdnjs だけ', !p2.errs.length && !p2.reqs.length, [p2.errs, p2.reqs]);

  console.log('■ 細工した図');
  const bad = await p2.evaluate(() => { window.__x = 0; const st = JSON.parse(clSnap().st); st.diagramType = 'swimlane'; st.lanes = [{ id: "l1'\"><img src=x onerror=__x=1>", name: 'A', w: 220, bg: '#fff', hd: 'red"><img src=x onerror=__x=1>' }]; st.nodes = []; st.edges = []; importState(st, true); return new Promise(r => setTimeout(() => r([window.__x, document.querySelectorAll('#lane-list img').length, S.lanes[0].hd]), 200)); });
  check('id・色に書かれた HTML は動かない', bad[0] === 0 && bad[1] === 0, bad);

  await browser.close(); fs.rmSync(TMP, { recursive: true, force: true });
  console.log('\n合格 ' + pass + ' / 不合格 ' + failN); process.exit(failN ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
