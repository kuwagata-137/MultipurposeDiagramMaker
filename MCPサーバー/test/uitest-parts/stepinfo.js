// 工程情報・工程一覧表（v9.2.0）の画面の試験。uitest.js から読み込む。
'use strict';

module.exports = function registerStepInfoGroups({ group, setup, node, link, idOf, click, nodeClick, key, st, J, sleep }) {
  const LANES = ['申請部署', '総務課', '経理課'];
  const put = (ref, type, text, lane, step, v, info) => Object.assign({ op: 'node.add', ref, type, text }, v ? { cx: 110 + 220 * lane, cy: 110 + 90 * step } : { cx: 110 + 170 * step, cy: 110 + 220 * lane }, info ? { props: { info } } : {});
  const FLOW = v => [put('s', 'terminal', '開始', 0, 0, v), put('a', 'rect', '申請書作成', 0, 1, v), put('b', 'sys_input', '申請登録', 1, 2, v, { system: '購買管理システム' }), put('c', 'diamond', '10万円以上', 1, 3, v), put('p', 'rect', '支払', 2, 4, v),
    Object.assign(put('d', 'doc', '購入申請書', 0, 1, v), v ? { cx: 180, cy: 235 } : { cx: 350, cy: 140 }), link('s', 'a'), link('a', 'b'), link('b', 'c'), link('c', 'p', 'はい')];
  const start = async (p, v = true, ops) => {
    await setup(p, 'swimlane', null, LANES);
    await J(p, async (v, ops) => { if (isV() !== v) toggleOrientation(); const r = await MDM.run('ops.apply', { ops }); if (!r.ok) throw new Error(r.error); S.sel = []; render(); }, v, ops || FLOW(v));
  };
  const info = (p, text) => J(p, t => S.nodes.find(n => n.text === t).info || null, text);
  const focused = p => J(p, () => { const a = document.activeElement, tr = a.closest('tr'); return a.dataset.f ? (tr ? tr.children[1].textContent + '/' : '') + a.dataset.f : a.tagName; });
  const field = (p, k) => click(p, '#info-pane [data-f="' + k + '"]');
  const cell = (row, k) => '#sheet tbody tr:nth-child(' + row + ') [data-f="' + k + '"]';
  // 欄は図の変化の次のフレームで描くため、2 フレーム待ってから読む（描画が止まっていても 1 秒で進む）
  const drawn = p => J(p, () => Promise.race([new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f))), new Promise(f => setTimeout(f, 1000))]).then(() => 0));
  const pane = async p => { await drawn(p); return J(p, () => document.getElementById('info-pane').innerText); };

  group('工程情報', async (p, ck) => {
    await start(p); await click(p, '#btn-fmt'); await click(p, '#dock-tabs [data-tab="info"]');
    ck('何も選択していない時は、案内と［工程一覧表を表示］だけを表示する', /工程を選択すると/.test(await pane(p)) && await J(p, () => !document.querySelector('#info-pane input')), await pane(p));
    await nodeClick(p, '申請書作成'); const t = await pane(p);
    ck('選択した工程の種類・名称と、担当のレーン名を表示する', /プロセス「申請書作成」/.test(t) && await J(p, () => document.querySelector('#info-pane input[readonly]').value) === '申請部署（レーン名）', t);
    ck('重ねて置いた書類の名称を、図を変えずに案内する', /図の書類「購入申請書」を使用します/.test(t) && await J(p, () => document.querySelector('#info-pane [data-f="docs"]').placeholder) === '購入申請書' && await info(p, '申請書作成') === null, t);
    const h0 = (await st(p)).hi;
    await field(p, 'min'); await p.keyboard.type('１５'); await key(p, 'Enter');
    ck('Enter で作業時間を反映し、処理件数の欄へ移る（全角の数字も使える）', (await info(p, '申請書作成') || {}).min === 15 && await focused(p) === 'count' && (await st(p)).hi === h0 + 1, [await info(p, '申請書作成'), await focused(p)]);
    await p.keyboard.type('1,200'); await key(p, 'Tab'); await p.keyboard.type('購買'); await key(p, 'Tab'); await key(p, 'Tab'); await p.keyboard.type('1行目'); await key(p, 'Enter'); await p.keyboard.type('2行目'); await key(p, 'Tab');
    ck('Tab で移りながら全部の欄を入力でき、備考は改行できる', JSON.stringify(await info(p, '申請書作成')) === JSON.stringify({ min: 15, count: 1200, system: '購買', note: '1行目\n2行目' }), await info(p, '申請書作成'));
    ck('1 項目が Ctrl+Z 1 回にあたる', (await st(p)).hi === h0 + 4, await st(p));
    await field(p, 'min'); await key(p, 'z', 'Control'); ck('入力欄の中でも、Ctrl+Z 1 回で最後の入力だけを戻せる', !(await info(p, '申請書作成')).note && (await info(p, '申請書作成')).system === '購買', await info(p, '申請書作成'));
    await field(p, 'min'); await key(p, 'a', 'Control'); await p.keyboard.type('abc'); await key(p, 'Enter');
    ck('数値として読み取れない時は、元の値に戻して知らせる', (await info(p, '申請書作成')).min === 15 && /0 以上の数値/.test(await J(p, () => document.getElementById('hint').textContent)) && await J(p, () => document.querySelector('#info-pane [data-f="min"]').value) === '15');
    await field(p, 'system'); await key(p, 'a', 'Control'); await p.keyboard.type('途'); await J(p, () => MDM.run('ops.apply', { ops: [{ op: 'node.update', id: S.nodes.find(n => n.text === '支払').id, text: '支払' }, { op: 'node.update', id: S.nodes.find(n => n.text === '支払').id, props: { dashed: true } }] })); await sleep(80); await p.keyboard.type('中');
    ck('入力の途中で図が変わっても、入力した文字とカーソルの位置を保つ', await J(p, () => document.activeElement.value) === '途中' && (await info(p, '申請書作成')).system === '購買', await J(p, () => document.activeElement.value));
    await nodeClick(p, '申請登録');
    ck('入力の途中でほかの工程を選択しても、入力した内容が残る', (await info(p, '申請書作成')).system === '途中' && /システム入力「申請登録」/.test(await pane(p)), [await info(p, '申請書作成'), await pane(p)]);
    ck('ほかの工程の値は変わらない', JSON.stringify(await info(p, '申請登録')) === '{"system":"購買管理システム"}');
    await field(p, 'system'); await key(p, 'a', 'Control'); await p.keyboard.type('購買管理'); await J(p, () => { window._saved = null; window.overwriteSave = () => { _saved = S.nodes.find(n => n.text === '申請登録').info.system; }; }); await key(p, 's', 'Control');
    ck('入力の途中で Ctrl+S を押すと、入力した内容も保存される', await J(p, () => _saved) === '購買管理', await J(p, () => _saved)); await key(p, 'a', 'Control'); await p.keyboard.type('購買管理システム'); await key(p, 'Enter');
    ck('入力済みの使用システムが候補になる', await J(p, () => [...document.querySelectorAll('#info-systems option')].map(o => o.value).sort().join()) === ['購買管理システム', '途中'].sort().join());
    await field(p, 'system'); await key(p, 'a', 'Control'); await key(p, 'Backspace'); await key(p, 'Enter'); ck('全部の項目を空にすると、図のデータから項目が消える', await J(p, () => !('info' in S.nodes.find(n => n.text === '申請登録'))));
    await nodeClick(p, '開始'); ck('開始は工程ではないと案内する', /開始\/終了「開始」は工程ではありません/.test(await pane(p)), await pane(p));
    await nodeClick(p, '購入申請書'); ck('書類は工程ではないと案内する', /「購入申請書」は工程ではありません/.test(await pane(p)), await pane(p));
    await key(p, 'a', 'Control'); await sleep(60); ck('複数選択の時は、1 つだけ選択するように案内する', /1 つだけ選択/.test(await pane(p)), await pane(p));
    await setup(p, 'flowchart'); await drawn(p); const off = await J(p, () => [ui.dock !== 'info', document.querySelector('#dock-tabs [data-tab="info"]').style.display, document.getElementById('btn-steps').style.display]);
    ck('スイムレーン図のほかでは、欄とタブを表示しない', JSON.stringify(off) === '[true,"none","none"]', off);
  });

  for (const [v, name] of [[true, '縦'], [false, '横']]) group('工程一覧表（' + name + '）', async (p, ck) => {
    await start(p, v); await click(p, '.nv[data-pane="file"]'); await click(p, '#btn-steps');
    const rows = () => J(p, () => [...document.querySelectorAll('#sheet tbody tr')].map(r => [...r.children].map(c => { const i = c.querySelector('input'); return i ? i.value : c.textContent; }).join('|')));
    ck('工程だけが、流れの順に並ぶ', JSON.stringify(await rows()) === JSON.stringify(['1|申請書作成|申請部署|||－|', '2|申請登録|総務課|||－|購買管理システム', '3|10万円以上|総務課|||－|', '4|支払|経理課|||－|']), await rows());
    await click(p, cell(1, 'min')); await p.keyboard.type('15'); await key(p, 'Enter');
    ck('Enter で反映して、下の行の同じ列へ移る', await focused(p) === '申請登録/min' && (await info(p, '申請書作成')).min === 15, await focused(p));
    ck('移った行の工程を、図で選択する', await J(p, () => S.sel.length === 1 && S.nodes.find(n => n.id === S.sel[0]).text) === '申請登録' && await J(p, () => document.querySelector('#sheet tr.cur').children[1].textContent) === '申請登録');
    await p.keyboard.type('10'); await key(p, 'Tab'); ck('Tab で右の列へ移る', await focused(p) === '申請登録/count', await focused(p));
    await p.keyboard.type('60'); await key(p, 'Enter', 'Shift'); ck('Shift+Enter で上の行へ移る', await focused(p) === '申請書作成/count', await focused(p));
    await p.keyboard.type('60'); await key(p, 'ArrowDown'); await key(p, 'ArrowDown'); ck('上下の矢印キーで同じ列を移る', await focused(p) === '10万円以上/count', await focused(p));
    await key(p, 'ArrowLeft'); ck('左の矢印キーで隣の列へ移る', await focused(p) === '10万円以上/min', await focused(p)); await key(p, 'ArrowRight'); await key(p, 'ArrowRight'); ck('右の矢印キーで使用システムの列へ移る', await focused(p) === '10万円以上/system', await focused(p));
    await p.keyboard.type('確'); await J(p, () => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true }))); await sleep(40);
    ck('日本語の変換中の Enter では確定しない', await focused(p) === '10万円以上/system' && await info(p, '10万円以上') === null, [await focused(p), await info(p, '10万円以上')]);
    await key(p, 'Escape'); ck('Esc で入力を取り消す', await J(p, () => document.querySelectorAll('#sheet tbody tr')[2].querySelector('[data-f="system"]').value) === '' && await info(p, '10万円以上') === null);
    const foot = await J(p, () => document.querySelector('#sheet tfoot').innerText.replace(/\s+/g, ' ')); ck('合計の行に、工程数と月間時間を表示する', /合計 4 工程（入力済み 2） 25\.0 時間/.test(foot), foot);
    const bars = () => J(p, () => [...document.querySelectorAll('.si-bar')].map(b => b.innerText.replace(/\s+/g, ' ').trim() + '|' + b.querySelector('i>i').style.width)); ck('担当別月間時間を、レーンの順に横棒で表示する', JSON.stringify(await bars()) === JSON.stringify(['申請部署 15 時間|100%', '総務課 10 時間|66.7%', '経理課 0 時間|0%']), await bars());
    const h = (await st(p)).hi; await key(p, 'z', 'Control'); await sleep(60); ck('Ctrl+Z 1 回で、最後に入力した値と集計が戻る', (await st(p)).hi === h - 1 && (await info(p, '申請書作成')).count === undefined && (await bars())[0].startsWith('申請部署 0 時間'), await bars());
    await nodeClick(p, '支払'); ck('図で工程を選択すると、表の行が強調される', await J(p, () => { const r = [...document.querySelectorAll('#sheet tr.cur')]; return r.length === 1 && r[0].children[1].textContent; }) === '支払');
    await click(p, '#sheet tbody tr:nth-child(3) td:nth-child(2)'); ck('行を選択すると、図の工程を選択して画面に表示する', await J(p, () => { const n = S.nodes.find(n => n.id === S.sel[0]), c = flowClient(n), w = document.getElementById('canvas-wrap').getBoundingClientRect(); return n.text === '10万円以上' && c.top >= w.top && c.bottom <= w.bottom && c.left >= w.left; }));
    await J(p, async () => { const l = S.lanes[1]; await MDM.run('ops.apply', { ops: [{ op: 'lane.update', id: l.id, name: '総務部' }, { op: 'node.update', id: S.nodes.find(n => n.text === '支払').id, text: '支払処理' }] }); }); await sleep(60);
    ck('図の変更が、表にすぐ反映される', (await rows())[1].split('|')[2] === '総務部' && (await rows())[3].split('|')[1] === '支払処理', await rows());
    await J(p, () => [...document.querySelectorAll('#sheet-head button')].at(-1).click()); ck('［閉じる］で欄を閉じる', await J(p, () => document.getElementById('sheet').style.display === 'none' && !document.getElementById('sheet-body').children.length));
    await key(p, 'k', 'Control'); await p.keyboard.type('工程一覧表'); await key(p, 'Enter'); await sleep(80); ck('機能検索から工程一覧表を開ける', await J(p, () => sheetShown('steps')));
  });

  group('工程情報の保存と出力', async (p, ck) => {
    await start(p); await J(p, async () => { const f = (t, info) => ({ op: 'node.update', id: S.nodes.find(n => n.text === t).id, props: { info } }); const r = await MDM.run('ops.apply', { ops: [f('申請書作成', { min: 15, count: 60, note: '記入漏れが多い' }), f('支払', { min: 8, count: 60, system: '会計システム', docs: '請求書' })] }); if (!r.ok) throw new Error(r.error); uiDock('info'); openStepSheet(); S.sel = [S.nodes.find(n => n.text === '支払').id]; render(); }); await sleep(80);
    const svg0 = await J(p, () => { const s = S.nodes.map(n => n.info); S.sel = []; render(); const a = new XMLSerializer().serializeToString(buildExportSvg().svg); S.nodes.forEach(n => delete n.info); render(); const b = new XMLSerializer().serializeToString(buildExportSvg().svg); S.nodes.forEach((n, i) => { if (s[i]) n.info = s[i]; }); render(); return [a === b, /会計システム|担当別/.test(a)]; });
    ck('工程情報は、画像と印刷の図に入らない', svg0[0] && !svg0[1], svg0);
    const re = await J(p, () => { const html = buildSaveHtml().html, body = new DOMParser().parseFromString(html, 'text/html'); const clean = !body.querySelector('#sheet table,#info-pane input,.si-bar') && body.querySelector('#sheet').style.display === 'none'; S.nodes = []; importStateFromHtml(html, true); return [clean, S.nodes.find(n => n.text === '申請書作成').info, S.nodes.find(n => n.text === '支払').info]; });
    ck('保存ファイルに欄と表が残らず、開き直すと工程情報が戻る', re[0] && JSON.stringify(re[1]) === '{"min":15,"count":60,"note":"記入漏れが多い"}' && re[2].docs === '請求書', re);
    const x = await J(p, async () => { const it = await mdmCapture(() => stepExcel()), wb = new ExcelJS.Workbook(); await wb.xlsx.load(await it.blob.arrayBuffer()); return { name: it.name, sheets: wb.worksheets.map(w => ({ n: w.name, r: w.getSheetValues().filter(Boolean).map(r => Array.from(r).slice(1)) })) }; });
    const one = x.sheets[0], two = x.sheets[1];
    ck('Excel に、工程一覧表と担当別月間時間の 2 シートを出力する', x.name.endsWith('_工程一覧表.xlsx') && x.sheets.length === 2 && one.n === '工程一覧表' && two.n === '担当別月間時間', [x.name, x.sheets.map(s => s.n)]);
    ck('Excel の値が、画面の表と一致する', one.r.some(r => r[1] === '申請書作成' && r[3] === 15 && r[4] === 60 && r[5] === 15 && r[7] === '購入申請書' && r[8] === '記入漏れが多い') && one.r.at(-1)[5] === 23 && two.r.some(r => r[0] === '経理課' && r[2] === 8) && two.r.at(-1)[2] === 23, [one.r, two.r]);
    const c = await J(p, async () => (await MDM.run('flow.steps', {})).result); ck('命令 flow.steps が、表と同じ中身を返す', c.steps.length === 4 && c.steps[0].hours === 15 && c.steps[0].diagramDocs[0] === '購入申請書' && c.total.hours === 23 && c.total.filled === 2 && c.lanes.map(l => l.name + l.hours).join() === '申請部署15,総務課0,経理課8', c);
    const bad = await J(p, () => { const st = JSON.parse(JSON.stringify(Object.assign(docState(), { appVer: APP_VER }))); const f = i => st.nodes[i]; f(1).info = { min: '<img src=x onerror=window.hit=1>', count: -5, system: '<img src=x onerror=window.hit=1>', docs: ['<b>x</b>'], note: { a: 1 }, __proto__x: 1 }; f(2).info = '<img src=x onerror=window.hit=1>'; f(3).info = [1, 2]; f(4).info = { min: 1e400, count: '60', system: 5 }; importState(st, true); openStepSheet(); uiDock('info'); S.sel = [f(1).id]; render(); return null; });
    await sleep(150); const r = await J(p, () => ({ hit: !!window.hit, img: document.querySelectorAll('#sheet img,#info-pane img,datalist img').length, v: S.nodes.slice(1, 5).map(infoOf), raw: S.nodes.slice(2, 4).map(n => typeof n.info), rows: document.querySelectorAll('#sheet tbody tr').length }));
    ck('細工した値は、画面の部品にならず、数値と文字だけが残る', !r.hit && !r.img && r.rows === 4 && r.raw.every(t => t === 'undefined') && r.v[0].min === undefined && r.v[0].count === undefined && r.v[0].docs === undefined && r.v[3].count === 60 && r.v[3].system === '5', [r, bad]);
  });

  group('工程一覧表（複数レーン・工程60件）', async (p, ck) => {
    await start(p, true, [{ op: 'node.add', ref: 'x', type: 'crosslane', text: '共同確認', fromLane: '申請部署', toLane: '総務課', props: { mainPos: 100, info: { min: 30, count: 10 } } }, put('b', 'rect', '登録', 1, 3, true, { min: 6, count: 10 })]);
    const l = await J(p, async () => { openStepSheet(); return (await MDM.run('flow.steps', {})).result; }); ck('複数レーンの工程は、担当を並べて 1 行に集計する', l.steps[0].lane === '申請部署・総務課' && l.lanes.map(x => x.name + ':' + x.hours).join() === '申請部署・総務課:5,総務課:1' && l.total.hours === 6, l);
    await setup(p, 'swimlane', null, Array.from({ length: 8 }, (_, i) => '担当' + (i + 1)));
    const ms = await J(p, async () => { const ops = []; for (let i = 0; i < 60; i++) { ops.push({ op: 'node.add', ref: 'n' + i, type: i % 7 === 3 ? 'diamond' : 'rect', text: '工程' + i, cx: 110 + 220 * (i % 8), cy: 110 + 80 * i, props: { info: { min: i, count: 10 } } }); if (i) ops.push({ op: 'edge.add', from: '@n' + (i - 1), to: '@n' + i }); } const r = await MDM.run('ops.apply', { ops }); if (!r.ok) throw new Error(r.error); sheetClose(); const t = performance.now(); openStepSheet(); document.getElementById('sheet').offsetHeight; const a = performance.now() - t; const u = performance.now(); await infoSet(S.nodes[30].id, 'count', 25); return [a, performance.now() - u, document.querySelectorAll('#sheet tbody tr').length]; });
    ck('工程60件・レーン8本でも、表示と入力の反映が 1 秒以内に終わる', ms[0] < 1000 && ms[1] < 1000 && ms[2] === 60, ms);
  });

  group('工程情報: 極端な値と、出力できない文字', async (p, ck) => {
    await start(p); await J(p, async () => { const id = t => S.nodes.find(n => n.text === t).id; await MDM.run('ops.apply', { ops: [{ op: 'node.update', id: id('申請書作成'), props: { info: { min: 1e300, count: 1e300, note: 'あ'.repeat(40000) } } }, { op: 'node.update', id: id('申請登録'), props: { info: { min: 12, count: 7.5 } } }] }); render(); });
    const r = await J(p, async () => { const it = await mdmCapture(() => stepExcel()), wb = new ExcelJS.Workbook(); await wb.xlsx.load(await it.blob.arrayBuffer()); const c = []; wb.worksheets[0].eachRow(r => r.eachCell(x => c.push([x.value, x.numFmt]))); return { inf: /Infinity|NaN|∞/.test(document.getElementById('info-pane').innerText + JSON.stringify(c.map(x => x[0]))), long: Math.max(...c.map(x => String(x[0]).length)), int: (c.find(x => x[0] === 12) || [])[1], dec: (c.find(x => x[0] === 7.5) || [])[1] }; });
    ck('極端に大きい数値を、Infinity と表示・出力しない', !r.inf, r); ck('Excel のセルに入らない長さの文字は、上限で切る', r.long === 32767, r.long); ck('整数は小数点なし、小数は小数点ありの書式で出力する', !!r.int && !/\./.test(r.int) && /\./.test(r.dec), [r.int, r.dec]);
    const x = await J(p, async () => { const n = S.nodes.find(n => n.text === '申請書作成'); n.text = '申請\u000b書\ud83d作成'; snap(); render(); const out = {}; for (const f of ['export.svg', 'export.png']) { const r = await MDM.run(f, {}); out[f] = r.ok ? '' : r.error; if (f === 'export.svg' && r.ok) out.xml = !new DOMParser().parseFromString(r.result.svg || r.result.text || '', 'image/svg+xml').querySelector('parsererror'); } return out; });
    ck('制御文字と片方だけのサロゲートがあっても、SVG と PNG を出力できる', !x['export.svg'] && !x['export.png'] && x.xml, x);
  });
};
