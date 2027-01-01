// 全体監査（v9.2.6）の指摘の修正（v9.2.7）の画面の試験の続き。uitest.js から読み込む
//   第 5 回（追加の監査役 E）: E-1 機能検索の欄などでの Ctrl+S・E-2 図の範囲の外（灰色の所）の右クリックと案内・E-3 ドラッグ中の Esc・
//   E-4 図種のメニューの Esc・E-5 クリックの直後のキーの操作・E-6 ［揃え ▾］の押せない理由・E-8 文字の編集中の Tab・
//   E-9 貼り付けの待ちの右クリック・E-10 簡易書式と全体縮小図
'use strict';

module.exports = function registerAuditFixGroups9({ group, setup, node, link, idOf, mid, at, key, st, J, sleep }) {
  const FLOW = [node('a', 'rect', '申請', 60, 120), node('b', 'rect', '承認', 60, 260), node('c', 'rect', '登録', 60, 400), link('a', 'b'), link('b', 'c')];
  const hintOf = p => J(p, () => { const h = document.getElementById('hint'); return h.style.display === 'none' ? '' : h.textContent; });
  const nodeOf = (p, text) => J(p, t => { const n = S.nodes.find(x => x.text === t); return n && { id: n.id, x: n.x, y: n.y, w: n.w, h: n.h }; }, text);
  const tap = async (p, text, wait) => { const c = await at(p, text); if (!c) throw new Error('シェイプがありません: ' + text); await p.mouse.click(c[0], c[1]); await sleep(wait == null ? 300 : wait); };
  const rc = async (p, c) => { await p.mouse.click(c[0], c[1], { button: 'right' }); await sleep(200); };
  // 灰色の所（キャンバスの中で、図の範囲の外）と、図の中の何もない所の、画面の上の位置
  const gray = p => J(p, () => { const w = document.getElementById('canvas-wrap'), r = w.getBoundingClientRect(), g = document.getElementById('diagram-svg').getBoundingClientRect(); return g.right + 80 < r.left + w.clientWidth ? [g.right + 60, r.top + 300] : null; });
  const blank = p => J(p, () => { const g = document.getElementById('diagram-svg').getBoundingClientRect(); return [g.left + 520, g.top + 330]; });
  const waits = p => J(p, () => ({ pal: !!activePal, paste: !!pasteMode, conn: !!S.conn, hover: !!hoverConn, gap: !!gapState, mode: S.mode, n: S.nodes.length, sel: S.sel.length }));

  // ── E-2・E-9: 図の範囲の外（灰色の所）と、貼り付けの待ち ──
  group('監査の修正9: 灰色の所の右クリックと案内', async (p, ck) => {
    await setup(p, 'flowchart', FLOW); await sleep(200);
    const g = await gray(p), b = await blank(p); ck('幅 1440px のフローチャートには、図の範囲の外（灰色の所）がある', !!g, g); if (!g) return;
    await J(p, () => uiPane('shape', true)); const pal = await mid(p, '#palette .ps');
    // 配置の待ち
    await p.mouse.click(pal[0], pal[1]); await sleep(200); await p.mouse.click(g[0], g[1]); await sleep(250); let w = await waits(p), h = await hintOf(p);
    ck('配置の待ちで灰色の所を左クリックしても置かれず、待ちは消えない', w.pal && w.n === 3, w);
    ck('置けない理由を案内に出す', /^図の範囲の外（灰色の所）には置けません。/.test(h), h);
    await rc(p, g); w = await waits(p); ck('灰色の所の右クリックで、配置の待ちを取りやめにできる', !w.pal && w.n === 3, w);
    // パレットから灰色の所へドラッグ
    await p.mouse.move(pal[0], pal[1]); await p.mouse.down(); await p.mouse.move(g[0] - 100, g[1], { steps: 6 }); await p.mouse.move(g[0], g[1], { steps: 4 }); await p.mouse.up(); await sleep(250);
    h = await hintOf(p); ck('パレットから灰色の所へドラッグした時も、置かずに理由を出す', (await waits(p)).n === 3 && /^図の範囲の外（灰色の所）には置けません。/.test(h), h);
    await key(p, 'Escape');
    // 貼り付けの待ち
    await tap(p, '申請'); await key(p, 'c', 'Control'); await J(p, () => enterPasteMode()); await sleep(150); h = await hintOf(p);
    ck('貼り付けの待ちの案内は「何もない所で右クリック / Esc でキャンセル」', /^クリックした位置に貼り付け（何もない所で右クリック \/ Esc でキャンセル）/.test(h), h);
    await p.mouse.click(g[0], g[1]); await sleep(250); w = await waits(p); h = await hintOf(p);
    ck('貼り付けの待ちで灰色の所を左クリックしても貼り付けず、待ちは消えない。理由を案内に出す', w.paste && w.n === 3 && /^図の範囲の外（灰色の所）には貼り付けできません。/.test(h), { w, h });
    await rc(p, g); w = await waits(p); ck('灰色の所の右クリックで、貼り付けの待ちを取りやめにできる', !w.paste && w.n === 3, w);
    await J(p, () => enterPasteMode()); await sleep(150); await rc(p, b); w = await waits(p); h = await hintOf(p);
    ck('図の中の何もない所の右クリックで、貼り付けの待ちを取りやめにできる（貼り付けない）', !w.paste && w.n === 3 && h === '貼り付けをキャンセルしました', { w, h });
    await J(p, () => enterPasteMode()); await sleep(150); await key(p, 'Escape'); w = await waits(p); ck('Esc での取りやめは、これまでどおり', !w.paste && w.n === 3 && await hintOf(p) === '貼り付けをキャンセルしました', w);
    await J(p, () => { setMode('hand'); enterPasteMode(); }); await sleep(150); await rc(p, b); w = await waits(p);
    ck('ハンドツール中も、何もない所の右クリックで貼り付けの待ちを取りやめにできる（モードはそのまま）', !w.paste && w.mode === 'hand' && w.n === 3, w);
    await J(p, () => setMode('select'));
    // 接続モードの接続元
    await J(p, () => setMode('connect')); await tap(p, '申請'); w = await waits(p); ck('（準備）接続元を選んだ', w.conn, w);
    await p.mouse.click(g[0], g[1]); await sleep(200); ck('灰色の所の左クリックでは、接続元を消さない', (await waits(p)).conn);
    await rc(p, g); w = await waits(p); ck('灰色の所の右クリックで、接続元の選択を取りやめにできる（接続モードは続く）', !w.conn && w.mode === 'connect', w);
    await J(p, () => setMode('select'));
    // ○＋の接続先選択
    await J(p, () => { const n = S.nodes.find(x => x.text === '申請'); startHoverConn(n, 'right'); }); await sleep(200); w = await waits(p); ck('（準備）○＋の接続先選択', w.hover, w);
    await rc(p, g); w = await waits(p); ck('灰色の所の右クリックで、○＋の接続先選択を取りやめにできる', !w.hover && (await J(p, () => S.edges.length)) === 2, w);
    // 待ちが無い時
    await tap(p, '承認'); await rc(p, g); w = await waits(p); ck('待ちが無い時の灰色の所の右クリックは、何もしない（選択もそのまま）', w.sel === 1 && w.n === 3, w);
    await key(p, 'Escape');
    // スペース挿入（スイムレーン図）
    await setup(p, 'swimlane', [node('a', 'rect', '申請', undefined, 100, { lane: 0 })]); await sleep(200); const g2 = await gray(p);
    if (g2) { await J(p, () => gapInsertClick()); await sleep(150); ck('（準備）スペース挿入の待ち', (await waits(p)).gap); await rc(p, g2); ck('灰色の所の右クリックで、スペース挿入を終了できる', !(await waits(p)).gap); }
    await J(p, () => uiPane('shape', true)); const pal2 = await mid(p, '#palette .ps'); await p.mouse.click(pal2[0], pal2[1]); await sleep(200);
    if (g2) { await p.mouse.click(g2[0], g2[1]); await sleep(200); ck('スイムレーン図の灰色の所の案内は、これまでどおり「レーンの中に置いてください」', await hintOf(p) === 'シェイプは、レーンの中に置いてください', await hintOf(p)); }
    await key(p, 'Escape');
  });

  // ── E-3: ドラッグ中の Esc ──
  group('監査の修正9: ドラッグ中の Esc', async (p, ck) => {
    await setup(p, 'swimlane', [node('a', 'rect', '申請', undefined, 120, { lane: 0 }), node('b', 'rect', '承認', undefined, 260, { lane: 1 }), link('a', 'b')], ['申請者', '上長', '経理']); await sleep(200);
    const snapOf = p => J(p, () => ({ len: S.hist.length, hi: S.hi, dirty: isDirty(), mode: S.mode, sel: S.sel.slice(), lanes: S.lanes.map(l => l.name).join(','), drag: !!S.drag }));
    const n0 = await nodeOf(p, '申請'), s0 = await snapOf(p), c = await at(p, '申請');
    await p.mouse.move(c[0], c[1]); await p.mouse.down(); await p.mouse.move(c[0] + 60, c[1] + 80, { steps: 6 }); await p.mouse.move(c[0] + 120, c[1] + 150, { steps: 6 }); await sleep(100);
    const mv = await nodeOf(p, '申請'); ck('（準備）ドラッグでシェイプが動いている', mv.y !== n0.y, mv);
    await key(p, 'Escape'); let n1 = await nodeOf(p, '申請'), s1 = await snapOf(p);
    ck('シェイプの移動のドラッグ中の Esc で、掴む前の位置に戻る', n1.x === n0.x && n1.y === n0.y, n1);
    ck('選択とモードは変えない（選択していないシェイプを掴んだ時は、選択なしのまま）', s1.mode === 'select' && s1.sel.length === s0.sel.length, s1);
    ck('案内に、取りやめたことを出す', /^ドラッグをキャンセルしました/.test(await hintOf(p)), await hintOf(p));
    await p.mouse.move(c[0] + 180, c[1] + 200, { steps: 5 }); n1 = await nodeOf(p, '申請'); ck('Esc の後は、ボタンを押したままでも、シェイプが指に付いてこない', n1.x === n0.x && n1.y === n0.y, n1);
    await p.mouse.up(); await sleep(400); n1 = await nodeOf(p, '申請'); s1 = await snapOf(p);
    ck('離した後も元の位置のままで、履歴は増えず、未保存にもならない', n1.x === n0.x && n1.y === n0.y && s1.len === s0.len && s1.hi === s0.hi && s1.dirty === s0.dirty, { n1, s0, s1 });
    // 複数を選んで動かしている時
    await key(p, 'a', 'Control'); await sleep(150); const b0 = await nodeOf(p, '承認');
    await p.mouse.move(c[0], c[1]); await p.mouse.down(); await p.mouse.move(c[0] + 40, c[1] + 90, { steps: 8 }); await sleep(100); const bm = await nodeOf(p, '承認');
    await key(p, 'Escape'); const b1 = await nodeOf(p, '承認'); s1 = await snapOf(p); await p.mouse.up(); await sleep(400);
    ck('複数を選んで動かしている時の Esc で、全部が掴む前の位置に戻り、選択は残る', bm.y !== b0.y && b1.x === b0.x && b1.y === b0.y && s1.sel.length === 2 && s1.len === s0.len, { b0, bm, b1, s1 });
    // 大きさの変更
    await J(p, id => { S.sel = [id]; render(); }, n0.id); await sleep(150);
    const r = await J(p, id => { const b = document.querySelector('#g-nodes [data-nid="' + id + '"]').getBoundingClientRect(), n = S.nodes.find(x => x.id === id), k = b.width / Math.max(n.w, 1); const g = document.getElementById('diagram-svg'), m = g.getScreenCTM(); return [m.a * (n.x + n.w) + m.e, m.d * (n.y + n.h) + m.f]; }, n0.id);
    await p.mouse.move(r[0], r[1]); await p.mouse.down(); await p.mouse.move(r[0] + 30, r[1] + 25, { steps: 6 }); await sleep(100);
    const rs = await nodeOf(p, '申請'), on = await J(p, () => !!nodeResizeState);
    ck('（準備）右下のハンドルのドラッグで大きさが変わっている', on && (rs.w !== n0.w || rs.h !== n0.h), { on, rs });
    await key(p, 'Escape'); await p.mouse.move(r[0] + 60, r[1] + 50, { steps: 4 }); await p.mouse.up(); await sleep(300); n1 = await nodeOf(p, '申請'); s1 = await snapOf(p);
    ck('大きさの変更のドラッグ中の Esc で、掴む前の大きさに戻り、履歴は増えない', n1.w === n0.w && n1.h === n0.h && n1.x === n0.x && s1.len === s0.len && s1.sel.length === 1, { n1, s1 });
    // レーンの見出しの並べ替え
    const hd = await J(p, () => { const t = [...document.querySelectorAll('#g-lane-hdr text')].find(x => x.textContent === '申請者'); const b = t.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2, S.lanes[0].w * zoomLevel]; });
    await p.mouse.move(hd[0], hd[1]); await p.mouse.down(); await p.mouse.move(hd[0] + hd[2], hd[1] + 2, { steps: 6 }); await p.mouse.move(hd[0] + hd[2] * 2.2, hd[1] + 2, { steps: 6 }); await sleep(100);
    ck('（準備）レーンの見出しをドラッグしている', await J(p, () => !!(laneDragState && laneDragState.moved)));
    await key(p, 'Escape'); await p.mouse.up(); await sleep(300); s1 = await snapOf(p);
    ck('レーンの見出しの並べ替えのドラッグ中の Esc で、並びは変わらず、履歴は増えない', s1.lanes === '申請者,上長,経理' && s1.len === s0.len && s1.dirty === s0.dirty, s1);
    // Esc の段（ドラッグしていない時は、これまでどおり選択を外す）
    await tap(p, '申請'); await key(p, 'Escape'); ck('ドラッグしていない時の Esc は、これまでどおり選択を外す', (await snapOf(p)).sel.length === 0);
    // 左右同時押し（v8.26）は変えない
    await p.mouse.move(c[0], c[1]); await p.mouse.down(); await p.mouse.move(c[0] + 100, c[1] + 120, { steps: 8 }); await p.mouse.down({ button: 'right' }); await sleep(100);
    n1 = await nodeOf(p, '申請'); s1 = await snapOf(p); await p.mouse.up({ button: 'right' }); await p.mouse.up(); await sleep(300);
    ck('左右同時押しは、これまでどおり、ドラッグを中止してハンドツールへ切り替える', n1.x === n0.x && n1.y === n0.y && s1.mode === 'hand' && s1.len === s0.len, { n1, s1 });
    await J(p, () => setMode('select'));
  });

  // ── E-4: 図種のメニューの Esc ──
  group('監査の修正9: 図種のメニューの Esc', async (p, ck) => {
    await setup(p, 'flowchart', FLOW); await sleep(200); await tap(p, '申請');
    const open = () => J(p, () => document.getElementById('dtype-menu').style.display !== 'none');
    const c = await mid(p, '#dtype-label'); await p.mouse.click(c[0], c[1]); await sleep(200); ck('（準備）図種のメニューを開いた', await open());
    await key(p, 'Escape'); ck('Esc で図種のメニューを閉じる', !(await open()));
    ck('選択は外さない', await J(p, () => S.sel.length) === 1);
    ck('フォーカスは、図種の表示に戻る', await J(p, () => document.activeElement && document.activeElement.id) === 'dtype-label', await J(p, () => document.activeElement && (document.activeElement.id || document.activeElement.tagName)));
    await key(p, 'Escape'); ck('次の Esc は、これまでどおり選択を外す', await J(p, () => S.sel.length) === 0);
    await p.mouse.click(c[0], c[1]); await sleep(200); await p.mouse.click(c[0], c[1]); await sleep(200); ck('図種の表示をもう一度押して閉じる動きは、これまでどおり', !(await open()));
  });

  // ── E-1: 入力欄・窓での Ctrl+S ──
  group('監査の修正9: 入力欄と窓での Ctrl+S', async (p, ck) => {
    await setup(p, 'flowchart', FLOW); await sleep(200);
    await J(p, () => { window._picks = 0; window.showSaveFilePicker = async () => { window._picks++; throw new DOMException('x', 'AbortError'); };
      window._pd = 0; if (!window._pdOn) { window._pdOn = true; const o = KeyboardEvent.prototype.preventDefault; KeyboardEvent.prototype.preventDefault = function () { if (this.type === 'keydown' && (this.ctrlKey || this.metaKey) && /^s$/i.test(this.key)) window._pd++; return o.call(this); }; }
      S.nodes[0].x += 1; snap(); render(); });
    const probe = async () => { const k0 = await J(p, () => window._pd), c0 = await J(p, () => window._picks); await key(p, 's', 'Control'); await sleep(500); return { prevented: await J(p, k => window._pd > k, k0), saved: await J(p, c => window._picks - c, c0), toast: await J(p, () => { const t = document.getElementById('toast'); return t && t.style.display !== 'none' ? t.textContent : ''; }) }; };
    // 機能検索
    await key(p, 'k', 'Control'); await sleep(300); await p.keyboard.type('せいれつ'); ck('（準備）機能検索の欄にカーソルがある', await J(p, () => document.activeElement.id) === 'cmd-q');
    let r = await probe();
    ck('機能検索の欄での Ctrl+S は、ブラウザの既定の動作を止める', r.prevented === true, r);
    ck('機能検索を閉じてから、アプリの保存が動く（保存画面を 1 回だけ開く）', r.saved === 1 && await J(p, () => !document.getElementById('cmd-box') || !document.getElementById('cmd-box').offsetParent), r);
    await key(p, 'k', 'Control'); await sleep(300);
    const comp = await J(p, () => { const q = document.getElementById('cmd-q'), e = new KeyboardEvent('keydown', { key: 's', code: 'KeyS', ctrlKey: true, isComposing: true, bubbles: true, cancelable: true }), c0 = window._picks; q.dispatchEvent(e); return { prevented: e.defaultPrevented, open: !!document.getElementById('cmd-q'), saved: window._picks - c0 }; });
    ck('変換中の Ctrl+S も、既定の動作は止める（機能検索は閉じず、保存もしない）', comp.prevented && comp.open && comp.saved === 0, comp);
    await key(p, 'Escape'); await sleep(200);
    // ほかの入力欄: 既定の動作を止め、アプリの保存が動く
    const fields = [['図（何も選んでいない）', () => { document.activeElement.blur && document.activeElement.blur(); }], ['検索と置換の欄', () => { openSearch(); }], ['図の名称の欄', () => { document.getElementById('diagram-name').focus(); }],
      ['文字サイズの欄', () => { document.getElementById('font-size-input').focus(); }], ['工程一覧の絞り込みの欄', () => { uiPane('outline', true); const e = [...document.querySelectorAll('#sidebar input')].find(x => x.offsetParent); e && e.focus(); }],
      ['Claudeに指示する の欄', () => { uiDock('claude'); const e = document.getElementById('cl-input'); e && e.focus(); }]];
    for (const [name, f] of fields) { await J(p, f); await sleep(300); r = await probe(); ck(name + 'での Ctrl+S: 既定の動作を止め、アプリの保存が動く', r.prevented === true && r.saved === 1, r); await key(p, 'Escape'); await sleep(150); }
    await J(p, () => closeSearch());
    // 文字の編集中
    const c = await at(p, '承認'); await p.mouse.click(c[0], c[1], { count: 2 }); await sleep(400); r = await probe();
    ck('文字の編集中の Ctrl+S: 既定の動作を止め、欄を閉じずに保存する（これまでどおり）', r.prevented === true && r.saved === 1 && await J(p, () => svgEditorActive()), r); await key(p, 'Escape'); await sleep(200);
    // 窓: 既定の動作を止め、保存していないことを知らせる
    const wins = [['テキスト作図の窓', () => openText2Diagram()], ['名前をつけて保存の窓', () => openSaveAsDialog()], ['「色の設定」の窓', () => ocDialog({ cur: '#ff0000', onOK() {} })], ['接続コードの入力の窓', () => { mdmLiveAskCode(); const i = document.querySelector('#ai-code-modal input'); i && i.focus(); }],
      ['未保存の確認の窓', () => { confirmSave4(); }], ['開始画面', () => showNewModal()]];
    for (const [name, f] of wins) {
      let err = ''; await J(p, f).catch(e => { err = e.message; }); await sleep(350); r = await probe();
      ck(name + 'での Ctrl+S: 既定の動作を止め、保存はしない', !err && r.prevented === true && r.saved === 0, { err, r });
      await key(p, 'Escape'); await sleep(250); await J(p, () => { document.getElementById('ai-code-modal')?.remove(); document.querySelector('.ocd')?.remove(); try { closeText2Diagram(); closeSaveDialog(); hideNewModal(); } catch (_) {} }); await sleep(100);
    }
    await J(p, () => { const m = document.getElementById('save4-modal'); if (m && m.style.display === 'flex') save4Pick('cancel'); });
  });

  // ── E-5: クリックの直後のキーの操作 ──
  group('監査の修正9: クリックの直後のキーの操作', async (p, ck) => {
    await setup(p, 'flowchart', FLOW); await sleep(200);
    const quick = async text => { const c = await at(p, text); await p.mouse.click(c[0], c[1]); await sleep(60); };
    const o = await nodeOf(p, '登録');
    await quick('登録'); await key(p, 'd', 'Control'); await sleep(500);
    let s = await J(p, () => ({ n: S.nodes.length, sel: S.sel.slice(), hint: document.getElementById('hint').textContent }));
    ck('クリックの直後（約 0.1 秒）の Ctrl+D の後、選択は複製のほうへ移ったまま（元のシェイプへ戻らない）', s.n === 4 && s.sel.length === 1 && s.sel[0] !== o.id, s);
    await key(p, 'd', 'Control'); await sleep(500);
    const pos = await J(p, () => S.nodes.filter(n => n.text === '登録').map(n => n.x + ',' + n.y));
    ck('次の Ctrl+D の複製は、同じ位置に重ならない（3 個とも位置が違う）', pos.length === 3 && new Set(pos).size === 3, pos);
    await key(p, 'z', 'Control'); await key(p, 'z', 'Control'); await sleep(200);
    // Delete
    await quick('登録'); await key(p, 'Delete'); await sleep(500); s = await J(p, () => ({ n: S.nodes.length, stale: S.sel.filter(i => !S.nodes.some(x => x.id === i) && !S.edges.some(x => x.id === i)).length }));
    ck('クリックの直後の Delete の後、消したシェイプが選択に戻らない', s.n === 2 && s.stale === 0, s);
    await key(p, 'z', 'Control'); await sleep(200);
    // Ctrl+X
    await quick('登録'); await key(p, 'x', 'Control'); await sleep(500); s = await J(p, () => ({ n: S.nodes.length, stale: S.sel.filter(i => !S.nodes.some(x => x.id === i) && !S.edges.some(x => x.id === i)).length }));
    ck('クリックの直後の Ctrl+X の後も、無いシェイプが選択に戻らない', s.stale === 0, s);
    if (s.n === 2) { await key(p, 'z', 'Control'); await sleep(200); }
    // Ctrl+A
    await quick('申請'); await key(p, 'a', 'Control'); await sleep(500); s = await J(p, () => S.sel.filter(i => S.nodes.some(x => x.id === i)).length);
    ck('クリックの直後の Ctrl+A の後、全部の選択が 1 個に戻らない', s === 3, s);
    await key(p, 'Escape');
    // 矢印キー・Ctrl+C は、対象が変わらない
    const a0 = await nodeOf(p, '申請'); await quick('申請'); await key(p, 'ArrowRight'); await sleep(500); const a1 = await nodeOf(p, '申請');
    ck('クリックの直後の矢印キーは、押したシェイプを動かし、選択はそのまま', a1.x === a0.x + 1 && await J(p, id => S.sel.length === 1 && S.sel[0] === id, a0.id), a1);
    await quick('承認'); await key(p, 'c', 'Control'); await sleep(500); ck('クリックの直後の Ctrl+C は、押したシェイプをコピーする', await J(p, () => clipboard && clipboard.nodes.length === 1 && clipboard.nodes[0].text === '承認'));
    // 複数を選んだ後のクリックで 1 個にする動き（220ms の予約）は変えない
    await key(p, 'a', 'Control'); await sleep(100); const c = await at(p, '承認'); await p.mouse.click(c[0], c[1]); await sleep(450);
    ck('複数を選んだ後に 1 個をクリックすると、その 1 個の選択になる動きは、これまでどおり', await J(p, () => S.sel.length) === 1);
    await key(p, 'Escape');
  });

  // ── E-6: ［揃え ▾］の押せない理由 ──
  group('監査の修正9: 揃えの押せない理由', async (p, ck) => {
    await setup(p, 'flowchart', FLOW); await sleep(200);
    const menu = async ids => { await J(p, t => { S.sel = t.map(x => S.nodes.find(n => n.text === x).id); render(); }, ids); const c = await mid(p, '#btn-align'); await p.mouse.click(c[0], c[1]); await sleep(200);
      const r = await J(p, () => [...document.querySelectorAll('#menu-align button')].map(b => ({ t: b.querySelector('span').textContent, dis: b.disabled, why: b.title }))); await key(p, 'Escape'); await sleep(100); return r; };
    const two = r => r.filter(x => !/等間隔/.test(x.t)), three = r => r.filter(x => /等間隔/.test(x.t));
    let r = await menu([]); ck('選択 0 個: 8 項目とも押せず、理由を出す', r.length === 8 && two(r).every(x => x.dis && x.why === 'シェイプを 2 個以上選択すると使えます') && three(r).every(x => x.dis && x.why === 'シェイプを 3 個以上選択すると使えます'), r);
    r = await menu(['申請']); ck('選択 1 個: 8 項目とも押せず、理由を出す', two(r).every(x => x.dis && x.why === 'シェイプを 2 個以上選択すると使えます') && three(r).every(x => x.dis && x.why === 'シェイプを 3 個以上選択すると使えます'), r);
    r = await menu(['申請', '承認']); ck('選択 2 個: 揃えの 6 項目は押せて、説明は元に戻る。等間隔の 2 項目は押せず「3 個以上」を出す', two(r).every(x => !x.dis && x.why === '') && three(r).every(x => x.dis && x.why === 'シェイプを 3 個以上選択すると使えます'), r);
    r = await menu(['申請', '承認', '登録']); ck('選択 3 個: 8 項目とも押せて、理由は出ない', r.every(x => !x.dis && x.why === ''), r);
    await setup(p, 'mindmap'); r = await menu([]); ck('揃えを使えない図種では、その理由を出す', r.every(x => x.dis && x.why === 'この図種では、シェイプ揃えは使えません'), r);
  });

  // ── E-8: 文字の編集中の Tab ──
  group('監査の修正9: 文字の編集中の Tab', async (p, ck) => {
    await setup(p, 'flowchart', FLOW); await sleep(200);
    const edit = async text => { const c = await at(p, text); await p.mouse.click(c[0], c[1], { count: 2 }); await sleep(400); };
    const state = p => J(p, () => ({ ed: svgEditorActive(), foc: document.activeElement === document.body ? 'BODY' : (document.activeElement.id || document.activeElement.tagName), texts: S.nodes.map(n => n.text).join(',') }));
    await edit('申請'); await p.keyboard.type('書'); await key(p, 'Tab'); await sleep(250); let s = await state(p);
    ck('文字の編集中の Tab で確定する', !s.ed && /^書,/.test(s.texts), s);
    ck('Tab の後、フォーカスはほかのボタンへ移らない（図に残る）', s.foc === 'BODY', s);
    await key(p, 'Delete'); await sleep(200); ck('Tab の後の Delete は、編集していたシェイプを消す（キーが図に届く）', await J(p, () => S.nodes.length) === 2); await key(p, 'z', 'Control'); await sleep(200);
    await edit('承認'); await p.keyboard.type('済'); await key(p, 'Tab', 'Shift'); await sleep(250); s = await state(p);
    ck('Shift+Tab でも確定し、フォーカスは図に残る', !s.ed && /,済,/.test(s.texts) && s.foc === 'BODY', s);
    await edit('登録'); const comp = await J(p, () => { const i = document.querySelector('#svg-editor textarea,#svg-editor input'), e = new KeyboardEvent('keydown', { key: 'Tab', isComposing: true, bubbles: true, cancelable: true }); i.dispatchEvent(e); return svgEditorActive(); });
    ck('変換中の Tab では、何もしない（欄は開いたまま）', comp === true); await key(p, 'Escape'); await sleep(200);
    const h0 = await J(p, () => S.hist.length); await edit('登録'); await key(p, 'Tab'); await sleep(250); ck('文字を変えずに Tab で閉じた時は、履歴を増やさない', await J(p, () => S.hist.length) === h0 && !(await state(p)).ed);
  });

  // ── E-10: 簡易書式と全体縮小図 ──
  group('監査の修正9: 簡易書式と全体縮小図', async (p, ck) => {
    await setup(p, 'flowchart', [node('a', 'rect', '申請', 60, 120), node('z', 'rect', '遠く', 2600, 2400)]); await sleep(200);
    await J(p, () => { document.getElementById('canvas-wrap').scrollTo(0, 0); if (!ui.mini) miniToggle(); miniDraw(); }); await sleep(300);
    const m = await J(p, () => { const b = document.getElementById('mini'); if (b.style.display === 'none') return null; const r = b.getBoundingClientRect(), g = document.getElementById('diagram-svg').getScreenCTM(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, x: (r.left + 10 - g.e) / g.a, y: (r.top + r.height / 2 - g.f) / g.d }; });
    ck('（準備）全体縮小図を表示している', !!m, m); if (!m) return;
    // 全体縮小図の高さの中ほどにシェイプを置く＝簡易書式をシェイプの上に出すと、全体縮小図に重なる位置
    await J(p, m => MDM.run('ops.apply', { ops: [{ op: 'node.add', type: 'rect', text: '隅', x: m.x - 60, y: m.y }] }), m); await J(p, () => { S.sel = [S.nodes.find(n => n.text === '隅').id]; render(); quickSync(); }); await sleep(300);
    const q = await J(p, () => { const e = document.querySelector('.quick-fmt'); if (!e || e.style.display === 'none') return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; });
    ck('簡易書式を表示している', !!q, q);
    ck('簡易書式が全体縮小図に重ならない', !!q && (q.r <= m.l || q.l >= m.r || q.b <= m.t || q.t >= m.b), { q, m });
    await J(p, () => { if (ui.mini) miniToggle(); });
  });
};
