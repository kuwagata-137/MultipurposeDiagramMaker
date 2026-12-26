// 監査で見つけた不具合（v9.2.2）の画面の試験。uitest.js から読み込む
'use strict';
const path = require('path');
const ExcelJS = require(path.join(__dirname, '../../../開発資料/exceljs.bare.min.js'));

module.exports = function registerAuditFixGroups2({ group, setup, node, link, click, key, mid, idOf, J, sleep }) {
  const FLOW = [node('a', 'rect', '申請', 60, 120), node('b', 'rect', '承認', 60, 260), link('a', 'b')];
  const shown = (p, id) => J(p, id => { const m = document.getElementById(id); return !!m && getComputedStyle(m).display !== 'none'; }, id);
  const run = async (p, name, args) => { const r = await J(p, (n, a) => MDM.run(n, a), name, args || {}); if (!r.ok) console.log('    （' + name + ': ' + r.error + '）'); return r; };
  const nodeSel = async (p, t) => '#g-nodes [data-nid="' + await idOf(p, t) + '"]';
  const dbl = async (p, sel) => { await sleep(200); const c = await mid(p, sel); await p.mouse.click(c[0], c[1], { count: 2, delay: 30 }); await sleep(350); };
  // 保存先の代役。window._gate を設定すると、書き込みを止めておける
  const file = p => J(p, () => { window._saved = []; window._fail = false; window._gate = null;
    window._mk = name => ({ name, kind: 'file', getFile: async () => new File([''], name), queryPermission: async () => 'granted', requestPermission: async () => 'granted', isSameEntry: async () => false,
      createWritable: async () => ({ write: async t => { if (window._gate) await window._gate; if (window._fail) throw new DOMException('x', 'NoModificationAllowedError'); window._saved.push(typeof t === 'string' ? t : await t.text()); }, close: async () => {}, abort: async () => {} }) });
    window.showSaveFilePicker = async o => window._mk(o.suggestedName || 'x.html'); });
  const savedState = p => J(p, () => { const s = window._saved.at(-1); return s ? extractSavedState(s) : null; });

  group('監査の修正2: ダブルクリックの間隔', async (p, ck) => {
    const slow = async (c, gap) => { await p.mouse.move(c[0], c[1]); for (const n of [1, 2]) { await p.mouse.down({ clickCount: n }); await sleep(70); await p.mouse.up({ clickCount: n }); if (n === 1) await sleep(gap); } await sleep(350); };
    for (const what of ['シェイプ', '接続線']) {
      const ng = []; for (const gap of [40, 140, 160, 180, 200, 260, 350]) for (let i = 0; i < 2; i++) {
        await setup(p, 'swimlane', FLOW); await sleep(250); const c = what === 'シェイプ' ? await mid(p, await nodeSel(p, '申請')) : await J(p, () => { const o = document.getElementById('diagram-svg').getBoundingClientRect(), [a, b] = S.nodes; return [o.left + (a.x + a.w / 2) * zoomLevel, o.top + (a.y + a.h + b.y) / 2 * zoomLevel]; });
        await slow(c, gap); if (!await J(p, () => svgEditorActive())) ng.push(gap); await key(p, 'Escape'); await sleep(60); }
      ck(what + ': どの間隔のダブルクリックでも、編集欄を表示する', !ng.length, ng);
    }
  });

  group('監査の修正2: 新しい図と保存先', async (p, ck) => {
    const own = async () => { await setup(p, 'swimlane', FLOW); await file(p); await J(p, () => { fileHandle = window._mk('元.html'); fileHandleTried = true; S.docId = 'doc-old'; S_diagramName = '元の図'; markSaved(); }); };
    const cut = () => J(p, () => [fileHandle, S.docId, S_diagramName, document.getElementById('diagram-name').value]);
    await own(); await J(p, () => doSelectDiagramType('flowchart')); let r = await cut(); ck('図種を変えた新しい図は、元のファイルと名称から切り離す', !r[0] && r[1] !== 'doc-old' && r[2] === '' && r[3] === '', r);
    await own(); await J(p, () => startTemplate('approval')); await sleep(700); r = await cut(); ck('テンプレートの図も切り離し、テンプレートの名称は残す', !r[0] && r[1] !== 'doc-old' && !!r[2] && r[2] !== '元の図', r);
    await own(); await run(p, 'import.text', { format: 'outline-mindmap', text: '中心\n  枝', force: true }); r = await cut(); ck('命令のテキスト作図も、別の図種なら切り離す', await J(p, () => S.diagramType) === 'mindmap' && !r[0] && r[1] !== 'doc-old', r);
    await own(); await run(p, 'import.text', { format: 'mermaid-swimlane', text: 'x', force: true }); r = await cut(); ck('失敗したテキスト作図では、切り離さない', !!r[0] && r[2] === '元の図', r);
    await own(); await J(p, () => { const st = JSON.parse(JSON.stringify(docState())); return MDM.run('doc.load', { state: st, force: true }); }); ck('命令の読み込みは、前のファイルに上書きしない', !(await cut())[0]);
  });

  group('監査の修正2: 読み込みの失敗', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); const b = await J(p, () => { S_diagramName = '元の図'; snap(); return [docFingerprint(), S.hi, S.docId]; });
    const bad = await J(p, () => { const o = calcCanvasSize; calcCanvasSize = () => { throw new Error('試験'); }; let e = ''; try { importState({ diagramType: 'flowchart', lanes: [], nodes: [{ id: 'z', type: 'rect', text: '別', x: 1, y: 1, w: 9, h: 9 }], edges: [] }, true); } catch (x) { e = x.message; } calcCanvasSize = o; render(); return e; });
    const a = await J(p, () => [docFingerprint(), S.hi, S.docId]); ck('途中で失敗した時は、読み込む前の図に戻る', bad === '試験' && JSON.stringify(a) === JSON.stringify(b), [bad, a[1], b[1]]);
    const r = await J(p, () => { try { importState({ diagramType: 'swimlane', lanes: [{ id: 'l', name: 'A' }], nodes: [{ id: 'a', type: 'rect', text: 'A', x: 60, y: 90, sections: 'x', cuts: 5 }, { id: 'b', type: 'rect', text: 'B', x: 60, y: 200 }],
      edges: [{ id: 'e', from: 'a', to: 'b', waypoints: 'x', orthoWps: [{ x: 'q' }], fromPin: 3, labelOff: 1 }] }, true); return [S.nodes.length, S.edges.length, JSON.stringify(S.edges[0])]; } catch (e) { return [e.message]; } });
    ck('形の違う値は除いて読み込む', r[0] === 2 && r[1] === 1 && !/waypoints|orthoWps|fromPin|labelOff/.test(r[2]), r);
    const same = await J(p, () => { const st = { nodes: [{ id: 'a', sections: [{ style: 'table', rows: [['1', '2']] }, { rows: ['+ x'] }], cuts: { tl: { w: 20, h: 20 }, br: [{ w: 9, h: 9 }] } }], edges: [{ waypoints: [{ x: 1, y: 2 }], fromPin: { side: 'top', frac: .5 }, labelOff: [1, 2] }], gantt: { cols: [{ id: 'c0' }], infoRows: ['r3'] } }; const s = JSON.stringify(st); sanShapes(st); return s === JSON.stringify(st); });
    ck('正しい値は変えない', same);
  });

  group('監査の修正2: 保存前の確定', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await file(p);
    await dbl(p, await nodeSel(p, '申請')); ck('編集欄を表示する', await J(p, () => svgEditorActive())); await key(p, 'a', 'Control'); await p.keyboard.type('新しい申請'); await key(p, 's', 'Control'); await sleep(400);
    let s = await savedState(p); ck('文字の編集中の Ctrl+S で、入力した文字まで保存する', !!s && s.nodes.some(n => n.text === '新しい申請') && !await J(p, () => isDirty()), s && s.nodes.map(n => n.text));
    await setup(p, 'gantt', [node('t', 'gantt_task', '設計', undefined, undefined, { props: { startDate: '2026-12-07', endDate: '2026-12-18' } })]); await file(p);
    await J(p, () => { ganttSetStart('2026-12-01'); ganttSetEnd('2027-01-31'); uiPane('gantt', true); }); await sleep(200);
    await J(p, () => document.getElementById('gantt-start-sb').focus()); for (const c of '20261205') await p.keyboard.press(c); await key(p, 's', 'Control'); await sleep(400);
    s = await savedState(p); const d = await J(p, () => S.gantt.startDate); ck('日付の入力中の Ctrl+S で、入力した日付まで保存する', !!s && d === '2026-12-05' && s.gantt.startDate === d, [d, s && s.gantt.startDate]);
    const n = await J(p, () => window._saved.length); await J(p, () => document.getElementById('gantt-start-sb').focus()); for (const c of '20280101') await p.keyboard.press(c); await key(p, 's', 'Control'); await sleep(400);
    ck('使えない日付の時は、保存せずに理由を表示する', await J(p, () => window._saved.length) === n && /完了日/.test(await J(p, () => document.getElementById('hint').textContent)) && await J(p, () => S.gantt.startDate) === d, await J(p, () => document.getElementById('hint').textContent));
    await key(p, 's', 'Control'); await sleep(400); ck('続けて Ctrl+S を押すと保存できる', await J(p, () => window._saved.length) === n + 1);
  });

  group('監査の修正2: 保存の途中と失敗', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await file(p); await J(p, () => { fileHandle = window._mk('a.html'); fileHandleTried = true; });
    await J(p, () => { window._gate = new Promise(r => window._open = r); overwriteSave(); }); await sleep(150);
    await J(p, () => { S.nodes[0].text = '書き込み中の変更'; snap(); render(); window._open(); window._gate = null; }); await sleep(400);
    ck('書き込み中に変更した分は、未保存のままにする', await J(p, () => isDirty()) && !(await savedState(p)).nodes.some(n => n.text === '書き込み中の変更'));
    await J(p, () => { window._fail = true; fileHandle = null; }); const b = await J(p, () => [document.title, S.docId]); await J(p, () => saveAsWithPicker()); await sleep(300);
    const a = await J(p, () => [document.title, S.docId]); ck('保存に失敗した時は、タブの名称と図の ID を戻す', a.join() === b.join() && await J(p, () => isDirty()), [b, a]);
  });

  group('監査の修正2: 編集の取り消し', async (p, ck) => {
    await setup(p, 'swimlane', [...FLOW, node('n', 'note', '見出し', 60, 420)]);
    const st = () => J(p, () => [snapData(), S.hist.length].join());
    for (const t of ['申請', '見出し']) { const b = await st(); await J(p, id => editText(id), await idOf(p, t)); await sleep(150); await key(p, 'a', 'Control'); await p.keyboard.type('とても長い文字を入力して大きさも変える'); await key(p, 'Escape'); await sleep(200);
      ck(t + ': Esc で、文字・位置・大きさが元に戻る', await st() === b); }
    const b = await st(); await J(p, id => editNote(id), await idOf(p, '見出し')); await sleep(150); await p.keyboard.type('説明'); await key(p, 'Escape'); await sleep(200); ck('説明欄: Esc で元に戻る', await st() === b);
    await J(p, id => editText(id), await idOf(p, '申請')); await sleep(150); await key(p, 'a', 'Control'); await p.keyboard.type('確定'); await key(p, 'Enter'); await sleep(200); ck('Enter では、これまでどおり確定する', !!await idOf(p, '確定'));
    await setup(p, 'mindmap', [node('a', 'mind_topic', '話題')]); const m = await st(); await J(p, id => mindEditNode(id), await idOf(p, '話題')); await sleep(150); await key(p, 'a', 'Control'); await p.keyboard.type('変更'); await key(p, 'Escape'); await sleep(200); ck('マインドマップ: Esc で元に戻る', await st() === m);
  });

  group('監査の修正2: 選択と編集の窓', async (p, ck) => {
    await setup(p, 'orgchart', [node('a', 'org_node', '部長', 100, 100), node('b', 'org_node', '課長', 400, 100)]);
    const [A, B] = await J(p, () => S.nodes.map(n => n.id)); await J(p, a => { S.sel = [a]; render(); }, A);
    await J(p, b => openOrgEditor(b), B); await sleep(150); const w = await J(p, b => S.nodes.find(n => n.id === b).w, B); ck('「ノードの編集」を開くと、そのノードを選択する', await J(p, () => S.sel.join()) === B);
    await J(p, () => orgAddCol()); ck('列を追加しただけでは、図の幅を変えない', await J(p, b => S.nodes.find(n => n.id === b).w, B) === w);
    await J(p, () => document.activeElement.blur()); await key(p, 'Escape'); await sleep(150); ck('入力欄の外にいても Esc で閉じ、幅は元のまま', !await shown(p, 'org-modal') && await J(p, b => S.nodes.find(n => n.id === b).w, B) === w);
    await setup(p, 'gantt', ['前', '後'].map((t, i) => node('t' + i, 'gantt_task', t, undefined, undefined, { props: { startDate: '2026-12-07', endDate: '2026-12-18' } })));
    const g = await J(p, () => { const f = t => S.nodes.find(n => n.text === t).id; S.sel = [f('前')]; render(); openGanttEditor(f('後')); const r = S.sel.join() === f('後'); closeGanttModal(); return r; }); ck('「タスクの編集」を開くと、そのタスクを選択する', g);
    await setup(p, 'flowchart', FLOW); await J(p, () => { edgeLabel(S.edges[0].id); }); await sleep(150); const c = await J(p, () => S.nodes.length); await p.keyboard.type('123'); await key(p, 'Enter'); await sleep(200);
    ck('接続線のラベルに数字を入力しても、工程を追加しない', await J(p, () => S.nodes.length) === c && await J(p, () => S.edges[0].label) === '123', await J(p, () => S.edges[0].label));
    await setup(p, 'uml', []); const q = await J(p, () => { const n = { id: uid(), type: 'uml_class', text: '', x: 100, y: 100, w: 160, h: 200, manualH: true, sections: [{ text: '顧客', style: 'header' }, { rows: ['- 名称'] }, { rows: ['+ 登録()'] }] }; S.nodes.push(n); snap(); render(); const o = document.getElementById('diagram-svg').getBoundingClientRect(); return [n.id, o.left + (n.x + n.w / 2) * zoomLevel, o.top + (n.y + n.h - 5) * zoomLevel]; });
    await sleep(200); await p.mouse.click(q[1], q[2], { count: 2, delay: 30 }); await sleep(350); if (await J(p, () => svgEditorActive())) { await p.keyboard.type('X'); await J(p, () => document.getElementById('svg-editor')._commit()); }
    ck('クラスの余白のダブルクリックで、表示しない文字を作らない', await J(p, () => !S.nodes[0].text) && await J(p, () => S.nodes[0].sections[2].rows.join().includes('X')), await J(p, () => S.nodes[0]));
  });

  group('監査の修正2: 図の配置', async (p, ck) => {
    for (const t of ['swimlane', 'flowchart']) {
      await setup(p, t, [...FLOW]); await run(p, 'layout.auto'); await run(p, 'ops.apply', { ops: [{ op: 'node.add', type: 'group_box', text: '枠', around: await J(p, () => S.nodes.map(n => n.id)) }] });
      const over = () => J(p, () => { const g = S.nodes.find(n => n.type === 'group_box'); return S.nodes.filter(n => n !== g && n.y < g.y + groupTitleH(g) && n.y + n.h > g.y && n.x < g.x + g.w && n.x + n.w > g.x).length; });
      const inside = () => J(p, () => { const g = S.nodes.find(n => n.type === 'group_box'); return groupContainedNodeIds(g).length; }), n0 = await inside();
      ck(t + ': 作成時に、枠の名称がシェイプに重ならない', await over() === 0 && n0 === 2, n0); await J(p, () => toggleOrientation()); await sleep(150); ck(t + ': 横に切り替えても、枠の名称がシェイプに重ならない', await over() === 0 && await inside() === n0, [await over(), await inside()]);
      await run(p, 'ops.apply', { ops: [{ op: 'node.delete', id: await idOf(p, '枠') }] }); await run(p, 'ops.apply', { ops: [{ op: 'node.add', type: 'group_box', text: '枠', around: await J(p, () => S.nodes.map(n => n.id)) }] }); ck(t + ': 横の図で作っても重ならない', await over() === 0, await over());
    }
    const c = await J(p, () => { const n = { type: 'group_box', w: 300, h: 200, cuts: { tr: { w: 50, h: 30 }, t: { c: 100, w: 40, h: 20 } } }, s = JSON.stringify(n.cuts); turnGroupCuts(n); const m = JSON.stringify(n.cuts); turnGroupCuts(n); return [m, JSON.stringify(n.cuts) === s || JSON.stringify(Object.entries(n.cuts).sort()) === JSON.stringify(Object.entries(JSON.parse(s)).sort())]; });
    ck('切り欠きも縦と横を入れ替え、2 回で元に戻る', c[1] && /"bl":\{"w":30,"h":50\}/.test(c[0]) && /"l":\{"c":100,"w":20,"h":40\}/.test(c[0]), c);
    await setup(p, 'orgchart', [node('a', 'org_node', '部長', 100, 60), node('z', 'org_node', '別組織', 120, 200)]);
    const o = await J(p, () => { const z = S.nodes[1], b = [z.x, z.y]; for (let i = 0; i < 3; i++) orgAddSubordinate(S.nodes[0].id); const a = S.nodes; let k = 0; a.forEach((p, i) => a.forEach((q, j) => { if (j > i && p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h) k++; })); return [z.x === b[0] && z.y === b[1], k, a.length]; });
    ck('部下を追加しても、別の組織を動かさず、重ならない', o[0] && o[1] === 0 && o[2] === 5, o);
    await setup(p, 'swimlane', []); await J(p, () => toggleOrientation()); await run(p, 'ops.apply', { ops: [{ op: 'node.add', type: 'group_box', text: '枠', x: 10, y: 15, w: 360, h: 180 }] });
    const gb = await J(p, () => { const g = S.nodes.find(n => n.type === 'group_box'); return [g.x, g.y, headerSize()]; }); ck('横の図で位置を指定した枠は、左の見出しを避け、上は指定のまま', gb[0] === gb[2] && gb[1] === 15, gb);
    await setup(p, 'swimlane', [node('d', 'diamond', '判定', 40, 200)]); await J(p, () => { const d = S.nodes[0], l = S.lanes[0]; window._pl = flowPlanNext(d, 'right', 'rect', l); }); ck('判断の右から始めた線は、右の頂点に固定する', await J(p, () => window._pl.side) === 'right', await J(p, () => window._pl));
  });

  group('監査の修正2: 検索と設定', async (p, ck) => {
    await setup(p, 'swimlane', [...FLOW, node('n', 'note', '見出し', 60, 420, { props: { note: '承認の説明' } })]); await J(p, () => { openSearch(); const i = document.getElementById('search-input'); i.value = '承認'; i.dispatchEvent(new Event('input')); }); await sleep(200);
    const cnt = () => J(p, () => document.getElementById('search-count').textContent); ck('説明欄の文字も検索する', /\/ 2$/.test(await cnt()), await cnt());
    await J(p, () => { S.nodes.find(n => n.text === '申請').text = '承認の申請'; snap(); render(); }); await sleep(250); ck('図が変わると、件数を数え直す', /\/ 3$/.test(await cnt()), await cnt());
    await J(p, () => { document.getElementById('replace-input').value = '$&円'; replaceAll(); }); await sleep(150); ck('置換文字の記号を、そのまま入れる', await J(p, () => S.nodes.some(n => n.text === '$&円') && S.nodes.some(n => n.note === '$&円の説明')));
    const h = await J(p, () => { const a = S.hist.length; replaceAll(); return [a, S.hist.length]; }); ck('変わらない置換は、履歴に入れない', h[0] === h[1], h); await J(p, () => closeSearch());
    await setup(p, 'flowchart', FLOW); await J(p, () => MDM.run('doc.set', { name: '前', printPaper: 'A4' })); const b = await J(p, () => S.hi); await run(p, 'doc.set', { name: '後', printPaper: 'A3' });
    const v = () => J(p, () => [S_diagramName, S.printPaper, document.getElementById('diagram-name').value].join()); ck('設定だけの命令も、履歴は 1 件', await J(p, () => S.hi) === b + 1); await J(p, () => undo()); ck('Ctrl+Z で名称と用紙が戻る', await v() === '前,A4,前', await v()); await J(p, () => redo()); ck('やり直しで再び変わる', await v() === '後,A3,後', await v());
    await setup(p, 'gantt', [node('t', 'gantt_task', '設計', undefined, undefined, { props: { startDate: '2026-12-07', endDate: '2026-12-18' } })]); await run(p, 'gantt.set', { startDate: '2026-12-01', endDate: '2026-12-31' });
    let r = await run(p, 'gantt.set', { startDate: '2027-02-01' }); ck('命令で開始日が完了日より後になる時は、誤りを返す', !r.ok && await J(p, () => S.gantt.startDate) === '2026-12-01', r); r = await run(p, 'gantt.set', { startDate: '2027-02-01', endDate: '2027-03-31' }); ck('両方を指定すれば、後ろへ移せる', r.ok && await J(p, () => S.gantt.startDate) === '2027-02-01', r);
  });

  group('監査の修正2: Excel', async (p, ck) => {
    let k = 0; const T = (t, pr, color, stroke) => node('t' + k++, 'gantt_task', t, undefined, undefined, { props: { startDate: '2026-12-07', endDate: '2026-12-16', progress: pr, color, stroke } });
    await setup(p, 'gantt', [T('半分', 50), T('なし', 0), T('赤', 0, '#fecaca', '#dc2626'), T('緑', 0, '#dcfce7', '#16a34a'), T('黄', 0, '#fef9c3', '#ca8a04')]);
    await J(p, () => { ganttSetScale('day'); ganttSetStart('2026-12-07'); ganttSetEnd('2026-12-20'); ganttEnsureHeader(); S.gantt.header.show = true; S.gantt.legend.show = true; render(); }); const r = await run(p, 'export.excel'); ck('Excel を書き出せる', r.ok, r.error); if (!r.ok) return;
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(r.result.base64 || r.result.data, 'base64')); const ws = wb.worksheets[0], text = [], bars = {};
    ws.eachRow((row, i) => { const col = {}; row.eachCell({ includeEmpty: true }, c => { const f = c.fill && c.fill.fgColor && c.fill.fgColor.argb; if (typeof c.value === 'string') text.push(c.value); if (f) col[f] = (col[f] || 0) + 1; }); bars[i] = col; });
    const lg = await J(p, () => ganttLegendItems({ excel: true }).map(i => i.label)); ck('凡例の項目を省略しない', lg.length > 3 && lg.every(l => text.includes(l)), lg.filter(l => !text.includes(l)));
    const five = Object.values(bars).some(c => Object.values(c).filter(v => v === 5).length >= 2); ck('進捗 50% は、10 日のうち 5 日を濃い色にする', five, Object.values(bars).slice(0, 20));
  });
};
