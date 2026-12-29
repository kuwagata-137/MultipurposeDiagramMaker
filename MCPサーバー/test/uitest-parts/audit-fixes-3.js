// 監査で見つけた不具合（v9.2.3）の画面の試験。uitest.js から読み込む
'use strict';

module.exports = function registerAuditFixGroups3({ group, setup, node, link, click, key, mid, idOf, J, sleep }) {
  const FLOW = [node('a', 'rect', '申請', 60, 120), node('b', 'rect', '承認', 60, 260), link('a', 'b')];
  const run = async (p, name, args) => { const r = await J(p, (n, a) => MDM.run(n, a), name, args || {}); if (!r.ok) console.log('    （' + name + ': ' + r.error + '）'); return r; };
  const text2 = (p, format, text) => run(p, 'import.text', { format, text, force: true });
  const sel = async (p, t) => '#g-nodes [data-nid="' + await idOf(p, t) + '"]';
  const press = async (p, s) => { const c = await mid(p, s); await p.mouse.click(c[0], c[1]); await sleep(320); };
  const edit = async (p, t) => { await J(p, id => editText(id), await idOf(p, t)); await sleep(150); };
  const active = p => J(p, () => svgEditorActive());
  // 重なっているシェイプの組の数
  const overlap = p => J(p, () => { let k = 0; const a = S.nodes.filter(n => !isGroupType(n.type)); a.forEach((m, i) => a.slice(i + 1).forEach(n => { if (m.x < n.x + n.w && n.x < m.x + m.w && m.y < n.y + n.h && n.y < m.y + m.h) k++; })); return k; });
  const labelOver = p => J(p, () => { const g = S.edges.filter(e => e.label).map(e => _edgeLabelGeom[e.id]); let k = 0; g.forEach((a, i) => g.slice(i + 1).forEach(b => { if (Math.abs(a.mx - b.mx) < (a.w + b.w) / 2 - .5 && Math.abs(a.my - b.my) < (a.h + b.h) / 2 - .5) k++; })); return k; });
  // 保存先の代役。window._wait を設定すると、書き込みに時間がかかる
  const file = p => J(p, () => { window._saved = 0; window._wait = 0; const h = { name: 'a.html', kind: 'file', getFile: async () => new File([''], 'a.html'), queryPermission: async () => 'granted', requestPermission: async () => 'granted', isSameEntry: async () => true,
    createWritable: async () => ({ write: async () => { if (window._wait) await new Promise(r => setTimeout(r, window._wait)); window._saved++; }, close: async () => {}, abort: async () => {} }) }; window.showSaveFilePicker = async () => h; fileHandle = h; fileHandleTried = true; });

  group('監査の修正3: シーケンス図', async (p, ck) => {
    const SEQ = 'sequenceDiagram\nparticipant A\nparticipant B\nparticipant C\nA->>B: 依頼\nB->>C: とても長いメッセージをここに書いて間隔を確かめる\nC-->>A: 回答';
    const xs = () => J(p, () => S.nodes.filter(n => n.type === 'lifeline').map(n => [n.x, n.y]));
    await setup(p, 'sequence'); await text2(p, 'mermaid-sequence', SEQ); const names = await J(p, () => S.nodes.map(n => n.text).join()); await run(p, 'layout.auto'); let a = await xs();
    ck('整列しても、左から右へ同じ高さに並ぶ', a.length === 3 && a[0][0] < a[1][0] && a[1][0] < a[2][0] && new Set(a.map(v => v[1])).size === 1 && await J(p, () => S.nodes.map(n => n.text).join()) === names, a);
    ck('長いメッセージの間だけ広げる', a[1][0] - a[0][0] === 150 && a[2][0] - a[1][0] > 250, a);
    ck('向きの切り替えを表示せず、命令も断る', await J(p, () => getComputedStyle(document.getElementById('btn-orient')).display === 'none') && !(await J(p, () => MDM.run('doc.set', { orientation: 'horizontal' }))).ok);
    await J(p, () => { S.orientation = 'horizontal'; S.nodes.forEach((n, i) => { n.x = 40; n.y = 20 + i * 150; [n.w, n.h] = [n.h, n.w]; }); snapAsFirst(); render(); }); const b = await J(p, () => snapData()); await run(p, 'layout.auto'); a = await xs();
    ck('横向きで保存した図は、整列で縦に戻る', await J(p, () => isV()) && a[0][0] < a[1][0] && a[1][0] < a[2][0] && await overlap(p) === 0, a); await J(p, () => undo()); ck('Ctrl+Z 1 回で、整列の前に戻る', await J(p, () => snapData()) === b);
    const box = await J(p, () => { const v = printViewBox(), g = document.getElementById('g-edges').getBBox(), q = v.vbX != null ? [v.vbX, v.vbY, v.vbW, v.vbH] : [v.x, v.y, v.w, v.h]; return [q, [g.x, g.y, g.width, g.height]]; });
    ck('メッセージが、印刷の範囲に全部入る', box[0].every(Number.isFinite) && box[0][1] <= box[1][1] && box[0][1] + box[0][3] >= box[1][1] + box[1][3] && box[0][0] + box[0][2] >= box[1][0] + box[1][2], box);
  });

  group('監査の修正3: テキスト作図', async (p, ck) => {
    await setup(p, 'flowchart'); await text2(p, 'mermaid-flowchart', 'flowchart LR\nA[受付]-->B{確認}\nB-->|はい|C[登録]\nB-->|いいえ|D[差戻し]'); ck('横向きのフローチャートで、シェイプが重ならない', await J(p, () => !isV() && S.nodes.length === 4) && await overlap(p) === 0, await overlap(p));
    await setup(p, 'statechart'); await text2(p, 'mermaid-state', 'stateDiagram-v2\ndirection LR\n[*]-->申請\n申請-->承認\n申請-->差戻し\n申請-->保留'); ck('横向きの状態遷移図で、シェイプが重ならない', await J(p, () => !isV()) && await overlap(p) === 0, await overlap(p));
    for (const [n, t] of [['改行', 'flowchart TD\nsubgraph 枠\ndirection LR\nA[受付]-->B[登録]\nend\nB-->endpoint[配送]'], ['「;」', 'flowchart TD; subgraph 枠; A[受付]-->B[登録]; end; B-->endpoint[配送]']]) {
      await setup(p, 'flowchart'); await text2(p, 'mermaid-flowchart', t); const x = await J(p, () => S.nodes.map(n => n.text).sort().join()); ck(n + 'で区切った subgraph・end を、工程にしない', x === ['受付', '登録', '配送'].sort().join(), x); }
    await J(p, () => { S.nodes[0].y = 3000; render(); const w = document.getElementById('canvas-wrap'); w.scrollTop = 2000; }); await text2(p, 'mermaid-flowchart', 'flowchart TD\nA-->B'); ck('作った図が、画面の中に表示される', await J(p, () => document.getElementById('canvas-wrap').scrollTop) === 0);
  });

  group('監査の修正3: 整列', async (p, ck) => {
    for (const o of ['vertical', 'horizontal']) {
      await setup(p, 'swimlane', [], ['甲', '乙', '丙']); await J(p, o => { if (S.orientation !== o) toggleOrientation(); }, o);
      await run(p, 'ops.apply', { ops: [node('a', 'rect', '工程1', 60, 60), node('m', 'crosslane', '帯', undefined, undefined, { props: { mainPos: 160 } }), node('b', 'rect', '工程2', 60, 260), node('c', 'rect', '工程3', 60, 340), link('a', 'm'), link('m', 'b'), link('b', 'c')] }); await run(p, 'layout.auto');
      const r = await J(p, () => ['工程1', '帯', '工程2', '工程3'].map(t => { const n = S.nodes.find(x => x.text === t); return isV() ? [n.y, n.y + n.h] : [n.x, n.x + n.w]; }));
      ck(o + ': 複数レーンプロセスの前後で、工程が順番どおりに並び、重ならない', r.every((v, i) => !i || r[i - 1][1] < v[0]), r);
    }
    await setup(p, 'er', [node('a', 'entity', '受注', 60, 60), node('b', 'entity', '明細', 400, 60), node('c', 'entity', '商品', 700, 60), link('a', 'b'), link('a', 'c'), link('b', 'c', 'とても長い関係の名称')]); await run(p, 'layout.auto');
    const g = await J(p, () => { const e = S.edges.find(x => x.label), l = _edgeLabelGeom[e.id]; return S.nodes.filter(n => Math.abs(l.mx - n.x - n.w / 2) < (l.w + n.w) / 2 - 1 && Math.abs(l.my - n.y - n.h / 2) < (l.h + n.h) / 2 - 1).length; }); ck('同じ段を結ぶ線の文字が、表に重ならない', g === 0, g);
  });

  group('監査の修正3: 往復する線のラベル', async (p, ck) => {
    const two = [node('a', 'state', '申請', 100, 60), node('b', 'state', '承認', 100, 160), link('a', 'b', '提出する'), link('b', 'a', '差し戻す')];
    await setup(p, 'statechart', two); ck('命令で付けた 2 つのラベルが重ならない', await labelOver(p) === 0);
    await setup(p, 'statechart', [two[0], two[1], link('a', 'b', '提出する'), link('b', 'a')]); await J(p, () => edgeLabel(S.edges[1].id)); await sleep(150); await p.keyboard.type('差し戻す'); await key(p, 'Enter'); await sleep(150); ck('画面で付けたラベルも重ならない', await labelOver(p) === 0 && await J(p, () => S.edges[1].label) === '差し戻す');
    const h = await J(p, () => { const n = S.hist.length; undo(); return [n, S.edges[1].label, S.edges[0].labelT]; }); ck('Ctrl+Z 1 回で、文字と位置が戻る', !h[1] && h[2] == null, h);
    const old = await J(p, () => { const st = JSON.parse(JSON.stringify(docState())); st.edges.forEach((e, i) => { e.label = ['提出する', '差し戻す'][i]; delete e.labelT; delete e.labelOff; }); importState(st, true); return [S.edges.map(e => e.labelT), isDirty()]; }); ck('今ある図のラベルは、開いただけでは動かさない', old[0].every(v => v == null) && !old[1], old);
  });

  group('監査の修正3: 編集中の保存', async (p, ck) => {
    const save = async () => { await key(p, 's', 'Control'); await key(p, 'Backspace'); await sleep(900); };
    for (const wait of [0, 600]) {
      await setup(p, 'swimlane', [...FLOW, node('n', 'note', '見出し', 60, 420, { props: { note: '説明文' } })]); await file(p); await J(p, w => { window._wait = w; }, wait);
      const n = await J(p, () => S.nodes.length), e = await J(p, () => S.edges.length), all = async () => await J(p, () => S.nodes.length) === n && await J(p, () => S.edges.length) === e;
      await edit(p, '申請'); await key(p, 'a', 'Control'); await p.keyboard.type('変更後'); await save(); ck('保存 ' + wait + 'ms: 続けて押した Backspace で、シェイプが消えない', await all() && await J(p, () => window._saved) === 1); ck('保存 ' + wait + 'ms: 編集欄を開き直す', await active(p));
      await p.keyboard.type('X'); await key(p, 'Enter'); ck('保存 ' + wait + 'ms: 続けて入力できる', await J(p, () => S.nodes.some(n => /^変更.*X$/.test(n.text))), await J(p, () => S.nodes.map(n => n.text)));
      await J(p, id => editNote(id), await idOf(p, '見出し')); await sleep(150); await save(); ck('保存 ' + wait + 'ms: 説明欄も同じ', await all() && await active(p)); await key(p, 'Escape');
      await J(p, () => edgeLabel(S.edges[0].id)); await sleep(150); await p.keyboard.type('次へ'); await save(); ck('保存 ' + wait + 'ms: 接続線のラベルも同じ', await all() && await active(p)); await key(p, 'Escape');
    }
    await edit(p, '承認'); await J(p, () => { window._wait = 600; }); await key(p, 's', 'Control'); await J(p, () => { const n = S.nodes.find(x => x.text === '見出し'); S.sel = [n.id]; render(); }); await sleep(900); ck('待つ間に別のシェイプを選んだ時は、開き直さない', !await active(p));
    const was = await J(p, () => window._saved); await key(p, 'S', 'Control', 'Shift'); await sleep(200); ck('Ctrl+Shift+S は、上書きせずに名前を付ける窓を表示する', await J(p, () => window._saved) === was && await J(p, () => uiModalOpen()));
  });

  group('監査の修正3: 編集と履歴', async (p, ck) => {
    const hi = () => J(p, () => [S.hi, S.hist.length].join()), undoType = async t => { await setup(p, 'swimlane', FLOW); await edit(p, '申請'); if (t) { await key(p, 'a', 'Control'); await p.keyboard.type(t); } };
    await setup(p, 'swimlane', FLOW); await J(p, () => { S.nodes[0].text = '変更'; snap(); undo(); }); await edit(p, '申請'); await key(p, 'Enter'); await key(p, 'y', 'Control'); ck('変えずに Enter を押した後も、Ctrl+Y が効く', !!await idOf(p, '変更'));
    await undoType('新しい'); const b = await J(p, () => S.hi); await J(p, () => stepFontSize(1)); await sleep(200); await key(p, 'Enter'); ck('入力→文字サイズ→Enter で、文字も大きさも残る', await J(p, () => S.nodes.some(n => n.text === '新しい' && n.fontSize > 12)), await J(p, () => S.nodes[0]));
    const h = await J(p, () => { const f = () => S.nodes.map(n => n.text + n.fontSize).join(), a = f(); undo(); return [a, f()]; }); ck('その後の Ctrl+Z は、空振りしない', h[0] !== h[1], h);
    for (const [t, y] of [['er', 'entity'], ['orgchart', 'org_node'], ['uml', 'uml_class'], ['sequence', 'lifeline']]) { await setup(p, t); const r = await J(p, y => { const a = S.hi; placeShape(y, 300, 200); const n = S.nodes.length, d = S.hi - a; undo(); return [n, d, S.nodes.length]; }, y); ck(y + ': 置いた直後の Ctrl+Z 1 回で消える', r[0] === 1 && r[1] === 1 && r[2] === 0, r); }
    await setup(p, 'swimlane', FLOW); await J(p, () => uiPane('shape', true)); await edit(p, '申請'); await p.keyboard.type('追加'); const c = await mid(p, '#palette .ps'); await p.mouse.move(c[0], c[1]); await p.mouse.down(); await p.mouse.move(c[0] + 420, 520, { steps: 6 }); await p.mouse.up(); await sleep(200);
    ck('編集中にパレットからドラッグすると、編集を確定して配置する', !await active(p) && await J(p, () => S.nodes.length) === 3 && await J(p, () => S.nodes.some(n => n.text.includes('追加'))));
    for (const t of ['statechart', 'flowchart']) { await setup(p, t, [node('a', t === 'statechart' ? 'state' : 'rect', '一', 100, 60), node('b', t === 'statechart' ? 'state' : 'rect', '二', 100, 200), link('a', 'b')]); await J(p, () => setMode('connect')); if (t === 'statechart') await J(p, () => edgeLabel(S.edges[0].id)); else await J(p, () => editText(S.nodes[1].id)); await sleep(200);
      await press(p, await sel(p, '一')); ck(t + ': 編集中でも、1 回で接続元を選べる', !await active(p) && await J(p, () => connNid() === S.nodes.find(n => n.text === '一').id)); await key(p, 'Escape'); }
  });

  group('監査の修正3: マインドマップの親の変更', async (p, ck) => {
    for (const lay of ['radial', 'tree']) {
      await setup(p, 'mindmap'); await text2(p, 'outline-mindmap', '中心\n  甲\n    甲1\n    甲2\n  乙\n    乙1\n  丙\n  丁'); await run(p, 'doc.set', { mindLayout: lay }); await run(p, 'layout.auto'); const o0 = await overlap(p);
      for (const [a, b] of [['甲', '乙'], ['丙', '乙'], ['乙', '丁']]) { await J(p, t => centerOnRect(S.nodes.find(n => n.text === t)), b); await sleep(120); const s = await mid(p, await sel(p, a)), d = await mid(p, await sel(p, b)); await p.mouse.move(s[0], s[1]); await p.mouse.down(); await p.mouse.move((s[0] + d[0]) / 2, (s[1] + d[1]) / 2, { steps: 5 }); await p.mouse.move(d[0], d[1], { steps: 5 }); await p.mouse.up(); await sleep(300);
        ck(lay + ': 「' + a + '」を「' + b + '」の上に落とすと、子になり、重ならない', await J(p, (a, b) => mindParentId(S.nodes.find(n => n.text === a).id) === S.nodes.find(n => n.text === b).id, a, b) && await overlap(p) <= o0, await overlap(p)); }
    }
    await setup(p, 'mindmap', [node('a', 'mind_topic', '話題')]); const k = await J(p, () => { const t = S.nodes.find(n => n.text === '話題'); for (let i = 0; i < 3; i++) { const it = { id: 'r' + i, type: 'mind_topic', text: '控え' + i }; S.mindReserve.push(it); mindReservePlace(it, t.x + 5, t.y + 5); } return S.nodes.filter(n => mindParentId(n.id) === t.id).length; }); ck('リザーブから同じノードへ 3 つ置いても、重ならない', k === 3 && await overlap(p) === 0, [k, await overlap(p)]);
    // v9.2.4: 探す範囲（上下 1,440px）に空きが無い時は、遠くへ飛ばさず、新しい子の位置に置く
    await setup(p, 'mindmap'); await text2(p, 'outline-mindmap', '中心\n  甲\n  乙');
    const f = await J(p, () => { const a = S.nodes.find(n => n.text === '甲'), b = S.nodes.find(n => n.text === '乙'), s = mindNewChildSpot(a, []);
      S.nodes.push({ id: 'wall', type: 'mind_topic', text: '壁', x: s.x - 300, y: s.y - 2500, w: 800, h: 5000 }); mindPlaceBeside([b.id], a.id); return [b.y - s.y, b.x - s.x]; });
    ck('空きが無い時は、新しい子の位置に置く', Math.abs(f[0]) < 1 && Math.abs(f[1]) < 1, f);
  });

  group('監査の修正3: 印刷と書き出し', async (p, ck) => {
    const LONG = '備品購入の申請から検収までの業務の流れ';
    await setup(p, 'flowchart', ['terminal', 'rect', 'note', 'diamond', 'sys_input', 'doc', 'parallelogram', 'supplement'].map((t, i) => node('n' + i, t, '工程' + i, 40, 40 + i * 110)));
    const r = await J(p, name => { S_diagramName = name; const v = printViewBox(), W = v.vbW || v.w, m = printBandMetrics(SVG_W, W, name, .2), l = exportLegendMetrics(exportLegendItems(), W), g = exportLegendMetrics(exportLegendItems(), 5000); return { W, name: legendTextW(name, m.nameFs), lg: l.w, big: g.w / g.bw }; }, LONG);
    ck('狭い図の印刷で、凡例と図の名称が幅に収まる', r.W > 0 && r.lg <= r.W && r.name <= r.W, r); ck('収まる図では、凡例の大きさを変えない', Math.abs(r.big - 1.5) < 1e-9, r.big);
    const s = await J(p, name => { S_diagramName = name; const x = buildExportSvg(), d = document.createElement('div'); const el = x.svg || x.el || (x.node || x); if (typeof el === 'string') d.innerHTML = el; else d.appendChild(el.cloneNode(true)); document.body.appendChild(d); const v = d.querySelector('svg'), b = v.viewBox.baseVal, t = [...v.querySelectorAll('text')].filter(e => ['凡例', S_diagramName].includes(e.textContent)).map(e => { const q = e.getBoundingClientRect(), o = v.getBoundingClientRect(); return [e.textContent.slice(0, 4), Math.round(q.left - o.left), Math.round(q.right - o.right)]; }); d.remove(); return t; }, LONG.repeat(3));
    ck('画像でも、凡例と図の名称が切れない', s.length === 2 && s.every(v => v[1] >= 0 && v[2] <= 0), s);
    const d = await J(p, () => { const a = JSON.parse(JSON.stringify(docState())), b = JSON.parse(JSON.stringify(a)); b.printDate = !(a.printDate !== false); return clDiff(a, b).map(x => x.t); }); ck('印刷の日付だけの変更も、反映内容に表示する', d.includes('印刷設定'), d);
  });

  group('監査の修正3: 入力欄と図種', async (p, ck) => {
    const T = [node('t', 'gantt_task', '設計', undefined, undefined, { props: { startDate: '2026-12-07', endDate: '2026-12-18' } })], start = () => J(p, () => S.gantt.startDate);
    await setup(p, 'gantt', T); await J(p, () => { ganttSetStart('2026-12-01'); ganttSetEnd('2027-01-31'); uiPane('gantt', true); }); await sleep(200);
    const x = await J(p, () => { const r = document.getElementById('gantt-start-sb').getBoundingClientRect(); return [r.x, r.y + r.height / 2, r.width]; }); await p.mouse.click(x[0] + 14, x[1]); await p.keyboard.type('2027'); await sleep(60); const v = await J(p, () => document.getElementById('gantt-start-sb').value); await J(p, () => document.getElementById('gantt-start-sb').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))); await sleep(80);
    ck('年を入力してから欄の中を押しても、入力が元に戻らない', v.startsWith('2027') && await J(p, () => document.getElementById('gantt-start-sb').value) === v, [v, await J(p, () => document.getElementById('gantt-start-sb').value)]);
    await key(p, 'Escape'); await J(p, () => { const i = document.getElementById('gantt-start-sb'); i.value = S.gantt.startDate; i.blur(); setMode('hand'); }); await J(p, () => document.getElementById('gantt-start-sb').focus()); for (const c of '20261205') await p.keyboard.press(c);
    const w = await J(p, () => { const r = document.getElementById('canvas-wrap').getBoundingClientRect(); return [r.right - 60, r.bottom - 60]; }); await p.mouse.click(w[0], w[1]); await sleep(150); ck('ハンドツールで余白を押しても、日付を確定する', await start() === '2026-12-05' && await J(p, () => document.activeElement === document.body), await start());
    for (const [n, open] of [['タスクの編集', () => openGanttEditor(S.nodes[0].id)], ['見出しの編集', () => openGanttHeadEditor()]]) { await setup(p, 'gantt', T); await J(p, open); await sleep(150); const q = await J(p, () => { const e = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }); document.activeElement.dispatchEvent(e); return e.defaultPrevented; }); ck(n + ': Ctrl+S で、ブラウザの保存画面を開かない', q); await key(p, 'Escape'); }
    await setup(p, 'swimlane', FLOW); const dirty = await J(p, () => { doSelectDiagramType('flowchart'); const a = isDirty(); doSelectDiagramType('bpmn'); const b = isDirty(); placeShape('rect', 120, 200); return [a, b, isDirty()]; }); ck('何も描いていない新しい図は未保存にせず、描いた後は未保存にする', !dirty[0] && !dirty[1] && dirty[2], dirty);
  });
};
