// 業務手順書作成（v9.2.0）の画面の試験。uitest.js から読み込む。
'use strict';

module.exports = function registerManualGroups({ group, setup, link, click: clickAt, key, st, J, sleep }) {
  // 窓の中は縦に送れるため、押す前に見える位置へ動かす
  const click = async (p, sel) => { await J(p, s => { const e = document.querySelector(s); if (e && e.closest('.dlg-body')) e.scrollIntoView({ block: 'nearest' }); }, sel); await clickAt(p, sel); };
  const LANES = ['申請部署', '総務課', '経理課'];
  const put = (v, ref, type, text, lane, step, props) => Object.assign({ op: 'node.add', ref, type, text }, v ? { cx: 110 + 220 * lane, cy: 110 + 90 * step } : { cx: 110 + 170 * step, cy: 110 + 220 * lane }, props ? { props } : {});
  const FLOW = v => [put(v, 's', 'terminal', '開始', 0, 0), put(v, 'a', 'note', '申請書作成', 0, 1, { note: '品名と数量を記入する' }), put(v, 'b', 'sys_input', '申請登録', 1, 2), put(v, 'c', 'diamond', '10万円以上', 1, 3), put(v, 'k', 'rect', '部長承認', 1, 4), put(v, 'p', 'rect', '支払', 2, 5), put(v, 'e', 'terminal', '終了', 2, 6),
    Object.assign(put(v, 'd', 'doc', '購入申請書', 0, 1), v ? { cx: 190, cy: 240 } : { cx: 340, cy: 170 }),
    { op: 'node.add', ref: 'g', type: 'group_box', text: '審査', x: v ? 225 : 520, y: v ? 330 : 225, w: v ? 210 : 340, h: v ? 180 : 210 },
    link('s', 'a'), link('a', 'b'), link('b', 'c'), link('c', 'k', '10万円以上'), link('c', 'p', '10万円未満'), link('k', 'p'), link('p', 'e')];
  const start = async (p, v = true, ops, name = '備品購入業務フロー', type = 'swimlane') => {
    await setup(p, type, null, type === 'swimlane' ? LANES : undefined);
    await J(p, async (v, ops, name) => { if (isV() !== v) toggleOrientation(); const r = await MDM.run('ops.apply', { ops }); if (!r.ok) throw new Error(r.error); S.sel = []; render(); document.getElementById('diagram-name').value = name; onDiagramNameInput(name); }, v, ops || FLOW(v), name);
  };
  const open = async p => { if (await J(p, () => ui.pane !== 'file')) await click(p, '.nv[data-pane="file"]'); await click(p, '#grp-docs [onclick="openManual()"]'); await sleep(40); };
  const Q = '#manual-modal ';
  const rows = p => J(p, () => [...document.querySelectorAll('#manual-modal tbody tr')].map(r => [...r.children].map(c => c.innerText.replace(/\n+/g, '/').trim()).join('|')));
  const heads = p => J(p, () => [...document.querySelectorAll('#manual-modal th')].map(c => c.textContent).join());
  const foot = p => J(p, () => document.querySelector('#manual-modal .dlg-foot .pnote').textContent);
  const opened = (p, id = 'manual') => J(p, i => !!document.getElementById(i + '-modal'), id);
  const press = (p, label, id = 'manual') => click(p, '#' + id + '-modal .dlg-foot [data-b="' + label + '"]');
  const work = async (p, name, kind = 'work') => Q + '[data-k="' + await J(p, n => S.nodes.find(x => x.text === n).id, name) + ':' + kind + '"]';
  const box = k => Q + '[data-k="item-' + k + '"]';

  for (const [v, name] of [[true, '縦'], [false, '横']]) group('業務手順書作成（' + name + '）', async (p, ck) => {
    await start(p, v); const h0 = await J(p, () => S.hist[S.hi]); await open(p); const r = await rows(p);
    ck('図の工程から、番号・担当・作業内容・書類の表を作る', r.length === 5 && r[0] === '1|申請部署|申請書作成/申請書を作成する。品名と数量を記入する。|購入申請書' && r[4] === '5|経理課|支払/支払う。|－', r);
    ck('システムの名称がない工程は「要確認」と表示する', r[1] === '2|総務課|申請登録/申請を登録する。要確認：使用システムの名称|システム入力', r[1]);
    ck('判断の行は、接続線の文字と進み先の番号で書く', r[2] === '3|総務課|10万円以上の判断/10万円以上の場合は手順 4、10万円未満の場合は手順 5 へ進む。|－', r[2]);
    ck('工程名から文章を作れない工程は「要確認」と表示する', r[3] === '4|総務課|部長承認/要確認：作業内容|－' && /要確認 2 件/.test(await foot(p)) && await J(p, () => getComputedStyle(document.querySelector('#manual-modal mark')).backgroundColor) === 'rgb(253, 230, 138)', [r[3], await foot(p)]);
    ck('題名・日付・図を表示する', await J(p, () => document.querySelector('#manual-modal h1').textContent === '備品購入業務手順書' && document.querySelector('#manual-modal .dt').textContent === pdfTodayStr() && document.querySelector('#manual-modal .fig').naturalWidth > 100));
    await click(p, box('system')); ck('使用システムを外すと、見出しと表がすぐに変わる', await heads(p) === '番号,担当,作業内容,使用書類' && !/使用システム/.test((await rows(p))[1]), [await heads(p), await rows(p)]);
    await click(p, box('docs')); await click(p, box('lane')); await click(p, box('branch')); ck('担当・使用書類・判断条件を外すと、表から除く', await heads(p) === '番号,作業内容' && !/手順/.test((await rows(p))[2]), [await heads(p), await rows(p)]);
    for (const k of ['docs', 'lane', 'branch', 'system']) await click(p, box(k)); ck('全部を選び直すと、最初の表に戻る', JSON.stringify(await rows(p)) === JSON.stringify(r), await rows(p));
    await click(p, Q + '[data-k="figfalse"]'); ck('図の掲載を「なし」にすると、図を除く', await J(p, () => !document.querySelector('#manual-modal .fig'))); await click(p, Q + '[data-k="figtrue"]');
    await p.select(Q + 'select', await J(p, () => S.nodes.find(n => n.type === 'group_box').id)); await sleep(40); const g = await rows(p);
    ck('グループ枠を対象範囲にすると、枠の中の工程だけになり、番号は図全体と同じ', g.length === 2 && g[0].startsWith('3|') && /手順 5「支払」（対象範囲外） へ進む/.test(g[0]) && await J(p, () => document.querySelector('#manual-modal select').selectedOptions[0].textContent) === '審査（2 工程）', g);
    ck('対象範囲の名称を記載し、図はグループ枠の範囲だけにする', await J(p, () => { const f = mn.fig, g = S.nodes.find(n => n.type === 'group_box'); return document.querySelector('#manual-modal .dt').textContent.startsWith('対象範囲: 審査') && f.w === g.w + 24 && f.h === g.h + 24; }));
    await press(p, 'キャンセル'); ck('図を変えずに閉じる', !await opened(p) && await J(p, () => mn === null) && await J(p, () => S.hist[S.hi]) === h0);
  });

  group('業務手順書の直接入力', async (p, ck) => {
    await start(p); await open(p); const w = await work(p, '部長承認');
    await click(p, w); await key(p, 'a', 'Control'); await p.keyboard.type('申請内容を確認し、承認する。'); await key(p, 'Enter'); await p.keyboard.type('要確認：承認の期限'); await click(p, await work(p, '支払'));
    ck('作業内容を直接入力でき、次の欄へマウスで移れる', (await rows(p))[3] === '4|総務課|部長承認/申請内容を確認し、承認する。/要確認：承認の期限|－' && await J(p, () => document.activeElement.getAttribute('aria-label')) === '手順 5 の作業内容', [await rows(p), await J(p, () => document.activeElement.outerHTML.slice(0, 200))]);
    ck('入力した「要確認」にも色を付け、件数に入れる', await J(p, s => document.querySelector(s + ' mark').textContent, w) === '要確認：承認の期限' && /2 件/.test(await foot(p)), await foot(p));
    await p.keyboard.type('途中'); await key(p, 'Escape'); ck('Esc は、入力中の欄だけを元に戻す', await opened(p) && (await rows(p))[4] === '5|経理課|支払/支払う。|－', await rows(p));
    await click(p, await work(p, '10万円以上', 'branch')); await key(p, 'a', 'Control'); await p.keyboard.type('金額で分ける。'); await click(p, box('docs')); await click(p, box('docs'));
    ck('判断条件も直せて、記載項目を変えても残る', (await rows(p))[2] === '3|総務課|10万円以上の判断/金額で分ける。|－', await rows(p));
    await click(p, Q + 'h1'); await key(p, 'a', 'Control'); await p.keyboard.type('購買手順書<b>'); await key(p, 'Enter'); ck('題名も直せる（Enter で確定）', await J(p, () => document.querySelector('#manual-modal h1').textContent) === '購買手順書<b>' && await J(p, () => document.activeElement.tagName) !== 'H1');
    await click(p, w); await key(p, 'z'); await J(p, () => MDM.run('ops.apply', { ops: [{ op: 'node.update', id: S.nodes.find(n => n.text === '支払').id, text: '代金支払' }] })); await sleep(80); await key(p, 'y');
    ck('入力の途中で図が変わっても、入力した文字を保ち、変わった工程を表示する', /z/.test((await rows(p))[3]) && /y/.test((await rows(p))[3]) && (await rows(p))[4] === '5|経理課|代金支払/代金を支払う。|－', await rows(p));
    const hi = (await st(p)).hi; await key(p, 'z', 'Control'); await key(p, 'Delete'); ck('窓の中の Ctrl+Z と Delete は、図に影響しない', (await st(p)).hi === hi && (await st(p)).n === 9, await st(p));
    ck('保存する HTML に、窓と入力した文章が残らない', await J(p, () => { const h = buildSaveHtml('x').html; return !/id="manual-modal"|金額で分ける|購買手順書/.test(h); }));
    await click(p, box('docs')); await key(p, 'Escape'); ck('入力した文章がある時は、閉じる前に確かめる（最初は［キャンセル］）', await opened(p, 'manual-leave') && await J(p, () => document.activeElement.dataset.b) === 'キャンセル' && await J(p, () => [...document.querySelectorAll('#manual-leave-modal .dlg-foot button')].map(b => b.textContent).join()) === '閉じる,キャンセル');
    await key(p, 'Escape'); ck('取りやめると、入力した文章を保って戻る', await opened(p) && !await opened(p, 'manual-leave') && /z/.test((await rows(p))[3])); await press(p, 'キャンセル'); await press(p, '閉じる', 'manual-leave'); await sleep(40); ck('［閉じる］で閉じる', !await opened(p));
  });

  group('業務手順書の文章', async (p, ck) => {
    await start(p);
    const s = await J(p, () => Object.fromEntries(['見積依頼', '購入申請書の作成', '承認依頼', '図面作成', '注文受付', '取引先へ発注', '決裁', '支払', '見積もりを送る', '部長承認', '代表承認', '秘書確認', '電話確認', '一括登録', '部長の承認', '納品検収', '準備中', '', '申請書確認（総務課）'].map(t => [t, manualSentence(t)])));
    ck('工程名から、確実に分かる文章だけを作る', s['見積依頼'] === '見積を依頼する。' && s['購入申請書の作成'] === '購入申請書を作成する。' && s['承認依頼'] === '承認を依頼する。' && s['図面作成'] === '図面を作成する。' && s['注文受付'] === '注文を受け付ける。' && s['取引先へ発注'] === '取引先へ発注する。' && s['決裁'] === '決裁する。' && s['支払'] === '支払う。' && s['申請書確認（総務課）'] === '申請書を確認する。', s);
    ck('対象が分からない工程名からは作らない', ['部長承認', '代表承認', '秘書確認', '電話確認', '一括登録', '部長の承認', '納品検収', '準備中', ''].every(t => s[t] === null) && s['見積もりを送る'] === '', s);
    const c = await J(p, () => ['10万円以上', 'はい', 'OK', '不備がある', '金額が高い', '緊急時', '不備がない場合', ''].map(manualCond));
    ck('接続線の文字から条件の文章を作る', c.join('/') === '10万円以上の場合は/「はい」の場合は/「OK」の場合は/不備がある場合は/金額が高い場合は/緊急時は/不備がない場合は/', c);
    const N = (ref, type, text, step, lane = 0) => put(true, ref, type, text, lane, step);
    await start(p, true, [N('a', 'rect', '申請', 0), N('b', 'diamond', '不備の確認', 1), N('c', 'diamond', '承認可否', 2), N('d', 'rect', '通知', 3), N('x', 'rect', '保管', 4), N('f', 'diamond', '再確認？', 5), N('g', 'rect', '廃棄', 6), N('e', 'terminal', '終了', 7), N('r', 'terminal', '却下', 3, 1),
      link('a', 'b', '申請書'), link('b', 'a', 'あり'), link('b', 'c', 'なし'), link('c', 'd'), link('c', 'r', 'いいえ'), link('d', 'e'), link('x', 'f'), link('f', 'g', '不要'), link('g', 'e')], '', 'swimlane');
    const b = await J(p, () => manualModel(manualOptions()).rows.map(r => r.name + '|' + r.branch));
    ck('前の工程へ戻る分岐は「へ戻る」と書く', b[1] === '不備の確認|「あり」の場合は手順 1 へ戻る。「なし」の場合は手順 3 へ進む。', b);
    ck('文字のない分岐は「要確認」にし、終了への分岐は終了と書く', b[2] === '承認可否の判断|「いいえ」の場合は「却下」として終了する。要確認：手順 4 へ進む条件', b);
    ck('進み先が 1 つの判断は「要確認」にする', b[5] === '再確認？|要確認：判断条件と進み先', b);
    ck('途中で終了する工程だけに、終了すると書く（受け渡す書類の名称は条件にしない）', b[0] === '申請|' && b[3] === '通知|終了する。' && b[6] === '廃棄|', b);
    ck('図の名称がない時の題名', await J(p, () => manualModel(manualOptions()).title) === '業務手順書');
    const t = await J(p, () => ['備品購入業務フロー', '経費精算フロー図', '入社手続き', '受注業務', '出荷手順書'].map(x => { document.getElementById('diagram-name').value = x; onDiagramNameInput(x); return manualModel(manualOptions()).title; }));
    ck('図の名称から題名を作る', t.join() === '備品購入業務手順書,経費精算業務手順書,入社手続き業務手順書,受注業務手順書,出荷業務手順書', t);
  });

  group('業務手順書の保存と印刷', async (p, ck) => {
    await start(p); await J(p, () => { S.nodes.find(n => n.text === '部長承認').note = '</w:t><script>alert(1)</script>&"\u0001\ud800 要確認'; S.nodes.find(n => n.text === '支払').text = '<img src=x onerror=window._bad=1>'; render(); snap(); window._dl0 = window.dl; window.dl = (b, n) => { window._file = { b, n }; }; });
    await open(p); ck('もらった図の文字を HTML として表示しない', await J(p, () => !document.querySelector('#manual-modal table img') && !window._bad) && /<img src=x/.test((await rows(p))[4]), await rows(p));
    await press(p, 'Word で保存'); await p.waitForFunction(() => window._file, { timeout: 8000 }); await sleep(40);
    const z = await J(p, async () => {
      const u = new Uint8Array(await _file.b.arrayBuffer()), v = new DataView(u.buffer), out = {}, bad = []; let i = 0;
      while (v.getUint32(i, true) === 0x04034b50) { const n = v.getUint16(i + 26, true), s = v.getUint32(i + 18, true), name = new TextDecoder().decode(u.slice(i + 30, i + 30 + n)), d = u.slice(i + 30 + n, i + 30 + n + s); if (/xml|rels/.test(name)) { out[name] = new TextDecoder().decode(d); if (new DOMParser().parseFromString(out[name], 'application/xml').querySelector('parsererror')) bad.push(name); } else out[name] = [...d.slice(1, 4)].map(c => String.fromCharCode(c)).join(''); i += 30 + n + s; }
      return { name: _file.n, type: _file.b.type, files: Object.keys(out), bad, png: out['word/media/figure.png'], doc: out['word/document.xml'] };
    });
    ck('Word 文書を、題名のファイル名で保存する', z.name === '備品購入業務手順書.docx' && /wordprocessingml/.test(z.type) && /「備品購入業務手順書\.docx」を保存しました/.test(await foot(p)) && await opened(p), [z.name, z.type, await foot(p)]);
    ck('文書の部品がそろい、XML として正しい（細工した文字を含む）', z.files.length === 10 && !z.bad.length && z.png === 'PNG' && !/<script>|\u0001/.test(z.doc), [z.files, z.bad, z.png]);
    ck('見出し行の繰り返しと「要確認」の色を設定する', /<w:tblHeader\/>/.test(z.doc) && (z.doc.match(/w:highlight w:val="yellow"/g) || []).length === 3 && (z.doc.match(/<w:tr>/g) || []).length === 6, [z.doc.match(/w:highlight[^/]*\/><\/w:rPr><w:t[^>]*>[^<]*/g), (z.doc.match(/<w:tr>/g) || []).length]);
    await J(p, () => { window._open0 = window.open; window._print = ''; window.open = () => ({ document: { open() {}, write(s) { window._print += s; }, close() {} } }); }); await press(p, '印刷'); await sleep(60);
    ck('印刷用のページに、同じ中身を書く（入力欄は含めない）', await J(p, () => { const d = new DOMParser().parseFromString(_print, 'text/html'); return d.title === '備品購入業務手順書' && d.querySelectorAll('tbody tr').length === 5 && !!d.querySelector('img.fig') && !d.querySelector('[contenteditable]') && d.querySelectorAll('script').length === 1 && !d.querySelector('table img'); }), await J(p, () => _print.slice(0, 300)));
    await J(p, () => { window.open = () => null; }); await press(p, '印刷'); await sleep(40); ck('ポップアップを開けない時は、窓の中で知らせる', /ポップアップがブロックされました/.test(await foot(p)), await foot(p));
    await click(p, await work(p, '部長承認')); await p.keyboard.type('追記'); await J(p, () => { window._file = null; }); await press(p, 'Word で保存'); await p.waitForFunction(() => window._file && !mn.saving, { timeout: 8000 }); await press(p, 'キャンセル'); await sleep(40); ck('保存した後は、確かめずに閉じる', !await opened(p) && !await opened(p, 'manual-leave'));
    const type = async t => { await click(p, await work(p, '部長承認')); await p.keyboard.type(t); await J(p, () => { window._file = null; }); };
    await open(p); await type('印刷前'); await press(p, '印刷'); await sleep(40); await press(p, 'キャンセル'); await sleep(40); ck('印刷できなかった時は、閉じる前に確かめる', await opened(p, 'manual-leave')); if (await opened(p, 'manual-leave')) await press(p, '閉じる', 'manual-leave'); await sleep(40);
    await J(p, () => { document.getElementById('diagram-name').value = '工事中止業務フロー'; onDiagramNameInput('工事中止業務フロー'); }); await open(p); await type('追記'); await press(p, 'Word で保存'); await p.waitForFunction(() => window._file && !mn.saving, { timeout: 8000 }); await press(p, 'キャンセル'); await sleep(40);
    ck('題名に「中止」が入っていても、保存した後は確かめずに閉じる', await J(p, () => /中止/.test(_file.n)) && !await opened(p) && !await opened(p, 'manual-leave'), await J(p, () => _file.n)); if (await opened(p, 'manual-leave')) await press(p, '閉じる', 'manual-leave');
    await J(p, () => { window.dl = _dl0; window.open = _open0; });
    await start(p, true, [put(true, 'a', 'rect', '受付', 0, 0), put(true, 'b', 'diamond', '在庫あり', 0, 1), put(true, 'c', 'rect', '出荷', 0, 2), link('a', 'b'), link('b', 'c', 'はい')], '出荷', 'flowchart'); await open(p);
    ck('フローチャートでは、担当を除いて作成する', await heads(p) === '番号,作業内容,書類・システム' && (await rows(p))[0] === '1|受付/受け付ける。|－', [await heads(p), await rows(p)]);
    await click(p, box('lane')); ck('フローチャートで担当を選ぶと「要確認」と表示する', /^1\|要確認\|/.test((await rows(p))[0]), await rows(p)); await press(p, 'キャンセル');
    await setup(p, 'flowchart'); await open(p); ck('工程がない時は、案内だけを表示する', !await opened(p) && /工程がありません/.test(await J(p, () => document.getElementById('hint').textContent)));
    await setup(p, 'gantt'); await J(p, () => Promise.race([new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f))), new Promise(f => setTimeout(f, 1000))]).then(() => 0));
    ck('ほかの図種では、ボタンを表示しない', await J(p, () => document.getElementById('grp-docs').style.display === 'none'));
  });

  group('業務手順書の下書き作成', async (p, ck) => {
    await start(p); await J(p, () => {
      window._b0 = window.clBackend; window._c0 = window.clCall; window._ask = []; window._be = {}; window._ans = null; window.clBackend = async () => _be;
      window.clCall = (be, c, sig) => { _ask.push(c); return new Promise((ok, ng) => { sig.addEventListener('abort', () => ng(new DOMException('', 'AbortError'))); window._answer = (t, x) => ok({ text: t, ...x }); }); };
    });
    const h0 = await J(p, () => S.hist[S.hi]), ai = Q + '[data-k="ai"]', side = () => J(p, () => document.querySelector('#manual-modal .mn-side').innerText), answer = async (t, x) => { await J(p, (t, x) => _answer(t, x), typeof t === 'string' ? t : JSON.stringify(t), x || {}); await sleep(60); };
    await open(p); await click(p, await work(p, '支払')); await key(p, 'a', 'Control'); await p.keyboard.type('請求書の金額を支払う。'); await click(p, ai); await sleep(40);
    ck('作成中は、ボタンが「下書き作成を中止」に変わる', /下書き作成を中止/.test(await side()) && /作成しています/.test(await side()), await side());
    const q = await J(p, () => ({ g: _ask[0].guide, t: _ask[0].msgs[0].content[0].text, n: _ask.length, i: _ask[0].images.length })), list = JSON.parse(q.t.slice(q.t.indexOf('{')));
    ck('工程の一覧だけを送る', q.n === 1 && q.i === 0 && list.工程.length === 5 && list.工程[0].担当 === '申請部署' && list.工程[0].使用書類 === '購入申請書' && list.工程[2].進み先.includes('手順 4') && !/"x"|"id"/.test(q.t), list);
    await answer('答え:{"steps":[{"no":1,"text":"品名と数量を\\n記入する。"},{"no":2,"text":"申請内容を登録する。要確認：登録先システムの名称"},{"no":"4","text":"<b>承認</b>する。"},{"no":5,"text":"上書き"},{"no":9,"text":"ない番号"},{"no":3,"text":7}]}');
    const r = await rows(p); ck('番号が合う工程の作業内容だけを置き換える', /申請書作成\/品名と数量を 記入する。\|/.test(r[0]) && /要確認：登録先システムの名称/.test(r[1]) && /<b>承認<\/b>する。/.test(r[3]) && /10万円以上の場合は/.test(r[2]), r);
    ck('人が入力した文章は置き換えない', /請求書の金額を支払う。/.test(r[4]) && /5 工程のうち、3 工程/.test(await foot(p)), [r[4], await foot(p)]);
    ck('図は変えない', await J(p, () => S.hist[S.hi]) === h0);
    await click(p, ai); await sleep(30); await answer('わかりません'); ck('答えを読み取れない時は、前の文章を残して知らせる', /読み取れませんでした/.test(await side()) && JSON.stringify(await rows(p)) === JSON.stringify(r), await side());
    await click(p, ai); await sleep(30); await answer({ steps: [{ no: 1, text: 'あ'.repeat(201) }] }); ck('長すぎる文章は受け取らない', /読み取れませんでした/.test(await side()) && JSON.stringify(await rows(p)) === JSON.stringify(r));
    await click(p, ai); await sleep(30); await answer('{"steps":[', { truncated: true }); ck('途中で切れた答えは使わない', /途中で切れました/.test(await side()), await side());
    await click(p, ai); await sleep(30); await click(p, ai); await sleep(60); ck('もう一度押すと中止する', /下書き作成を中止しました/.test(await side()) && await J(p, () => !cl.busy && !mn.busy), await side());
    await J(p, () => { _be = null; }); await click(p, ai); await sleep(40); ck('送り先がない時は、窓を閉じずに案内する', /先に Anthropic の API キーを設定してください/.test(await side()) && await J(p, () => !!document.querySelector('#manual-modal .lk')) && /請求書の金額/.test((await rows(p))[4]), await side());
    await J(p, () => { _be = {}; }); await click(p, ai); await sleep(30); await press(p, 'キャンセル'); await press(p, '閉じる', 'manual-leave'); await sleep(60); ck('作成中に窓を閉じると、中止する', await J(p, () => !cl.busy && mn === null));
    await J(p, () => { window.clBackend = _b0; window.clCall = _c0; });
  });

  group('業務手順書の命令と大きな図', async (p, ck) => {
    await start(p); const run = (a) => J(p, async a => MDM.run('flow.manual', a), a), h0 = await J(p, () => S.hist[S.hi]), r = await run({});
    ck('flow.manual は、画面と同じ中身を返す', r.ok && r.result.title === '備品購入業務手順書' && r.result.rows.length === 5 && r.result.todo === 2 && /手順 4、/.test(r.result.rows[2].branch), r);
    const id = r.result.rows[3].id, d = await run({ format: 'docx', figure: false, items: ['work'], title: '手順', work: [{ id, text: '承認する。' }] });
    ck('Word 文書を base64 で返す', d.ok && d.result.fileName === '手順.docx' && d.result.base64.startsWith('UEsDB') && Buffer.from(d.result.base64, 'base64').includes(Buffer.from('承認する。')), d.ok ? d.result.fileName : d);
    ck('存在しない工程・グループ枠は、誤りを返す', !(await run({ work: [{ id: 'zz', text: 'x' }] })).ok && !(await run({ group: 'zz' })).ok && await J(p, () => S.hist[S.hi]) === h0);
    const lanes = [...Array(8)].map((_, i) => '部署' + (i + 1)), ops = []; for (let i = 0; i < 60; i++) { ops.push({ op: 'node.add', ref: 'n' + i, type: i % 7 === 3 ? 'diamond' : 'rect', text: '申請書' + i + '確認', cx: 110 + 220 * (i % 8), cy: 110 + 80 * i }); if (i) ops.push(link('n' + (i - 1), 'n' + i, i % 7 === 4 ? 'はい' : '')); }
    await setup(p, 'swimlane', ops, lanes); const ms = await J(p, async () => { const t = performance.now(); openManual(); await new Promise(f => requestAnimationFrame(() => setTimeout(f))); const a = performance.now() - t, u = performance.now(); document.querySelector('#manual-modal [data-k="item-docs"]').click(); return [Math.round(a), Math.round(performance.now() - u), document.querySelectorAll('#manual-modal tbody tr').length]; });
    ck('工程 60 件・レーン 8 本でも、1 秒以内に表示する', ms[0] < 1000 && ms[1] < 500 && ms[2] === 60, ms); await J(p, () => mn.dlg.close());
  });
};
