// 簡易書式（v9.2.0。選択したシェイプの近くに出す書式のボタン列）の画面の試験。uitest.js から読み込む。
'use strict';

module.exports = function registerQuickFormatGroups({ group, setup, node, link, idOf, key, st, J, sleep }) {
  const client = (p, text) => J(p, t => { const r = flowClient(quickBox(S.nodes.find(n => n.text === t))); return r; }, text);
  const pick = async (p, text, o) => { const r = await client(p, text); await p.mouse.click((r.left + r.right) / 2, (r.top + r.bottom) / 2, o); await sleep(320); };
  const select = (p, ...texts) => J(p, async t => { S.sel = t.map(t => S.nodes.find(n => n.text === t).id); render(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }, texts);
  // 表示中のボタンの名前と位置。隠れている時は null
  const bar = p => J(p, () => {
    const q = document.querySelector('.quick-fmt'); if (!q || q.style.display === 'none') return null;
    const r = q.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, keys: [...q.querySelectorAll('button')].filter(b => b.style.display !== 'none').map(b => b.dataset.q).join(' ') };
  });
  const press = async (p, k) => { await p.click('.quick-fmt [data-q=' + k + ']'); await sleep(90); };
  const menuOpen = p => J(p, () => !!document.getElementById('lane-choice'));
  const get = (p, text, k) => J(p, (t, k) => { const n = S.nodes.find(n => n.text === t); return n ? n[k] ?? null : undefined; }, text, k);
  const FULL = 'type fill line font size dash brush dup del';

  group('簡易書式の操作', async (p, ck) => {
    for (const [o, name] of [['vertical', '縦'], ['horizontal', '横']]) {
      await setup(p, 'swimlane'); const v = o === 'vertical', at = (m, c) => v ? [c, m] : [m, c];
      await J(p, async (o, ops) => { if (S.orientation !== o) toggleOrientation(); const r = await MDM.run('ops.apply', { ops }); if (!r.ok) throw new Error(r.error); S.sel = []; render(); }, o,
        [node('a', 'terminal', '開始', ...at(160, 110)), node('b', 'rect', '受付', ...at(260, 110)), node('c', 'rect', '登録', ...at(360, 110)), link('a', 'b'), link('b', 'c')]);
      ck(name + ': 選択していない時は出さない', await bar(p) === null);
      await pick(p, '受付'); let q = await bar(p); const r = await client(p, '受付');
      // v9.2.5（監査 A-4）: つながる線の上を避ける。縦の図は上下に線があるので右横、横の図は左右に線があるのですぐ上
      ck(name + ': 選択すると、線に重ならない位置（縦の図は右横、横の図はすぐ上）に全部のボタンを表示する', !!q && q.keys === FULL && Math.abs(v ? q.left - r.right - 9 : r.top - q.bottom - 9) <= 1, [q, r]);
      let h = (await st(p)).hi; await press(p, 'fill'); ck(name + ': 塗りつぶしの色の一覧が開く', await menuOpen(p));
      await press(p, 'fill'); ck(name + ': 同じボタンをもう一度押すと、色の一覧が閉じる', !await menuOpen(p));
      await press(p, 'fill'); await J(p, () => document.querySelectorAll('#lane-choice .oc-sw')[14].click()); await sleep(80);
      ck(name + ': 色を選ぶと塗りが変わり、履歴は 1 段', !!await get(p, '受付', 'color') && (await st(p)).hi === h + 1 && (await st(p)).sel === 1, await get(p, '受付', 'color'));
      ck(name + ': ボタンの下の帯が、現在の色になる', await J(p, () => { const c = document.createElement('i'); c.style.background = S.nodes.find(n => n.text === '受付').color; return document.querySelector('.quick-fmt [data-q=fill] .qb').style.background === c.style.background; }));
      await press(p, 'dash'); ck(name + ': 点線になり、ボタンが点灯する', await get(p, '受付', 'dashed') === true && await J(p, () => document.querySelector('.quick-fmt [data-q=dash]').classList.contains('on')));
      await press(p, 'size'); await J(p, () => [...document.querySelectorAll('#lane-choice button')].find(b => b.textContent.trim() === '16').click()); await sleep(80);
      ck(name + ': 文字サイズが変わり、ボタンの数字も変わる', await get(p, '受付', 'fontSize') === 16 && await J(p, () => document.querySelector('.quick-fmt [data-q=size] .qn').textContent) === '16');
      await press(p, 'type'); await J(p, () => [...document.querySelectorAll('.uimenu.ui-dyn button,.uimenu button')].find(b => b.offsetParent && b.textContent.trim() === 'システム入力').click()); await sleep(80); q = await bar(p);
      ck(name + ': 種類が変わり、ボタンの名称も変わる', await get(p, '受付', 'type') === 'sys_input' && !!q && await J(p, () => document.querySelector('.quick-fmt [data-q=type] .qn').textContent) === 'システム入力');
      await pick(p, '登録'); let n = (await st(p)).n; await press(p, 'dup'); ck(name + ': 複製で 1 つ増える', (await st(p)).n === n + 1);
      await key(p, 'z', 'Control'); await pick(p, '受付'); await press(p, 'del'); const s = await st(p);
      ck(name + ': 削除すると、前後の工程を接続する', s.n === n - 1 && s.e === 1 && await get(p, '受付', 'id') === undefined && await bar(p) === null, s);
      await pick(p, '開始'); await press(p, 'brush'); ck(name + ': 書式コピーを始めると、簡易書式は隠れる', await J(p, () => !!brush) && await bar(p) === null);
      await pick(p, '登録'); ck(name + ': 書式コピーの反映先に、塗りの色を反映する', await J(p, () => { const a = S.nodes.find(n => n.text === '開始'), b = S.nodes.find(n => n.text === '登録'); return (b.color || '') === (a.color || SD.terminal.fill); }) || await J(p, () => !brush), await get(p, '登録', 'color'));
    }
  });

  group('簡易書式の位置と表示条件', async (p, ck) => {
    await setup(p, 'swimlane', [node('a', 'terminal', '開始', 110, 80), node('b', 'rect', '受付', 110, 300), node('c', 'rect', '登録', 330, 300), node('z', 'rect', '最後', 110, 2000), link('a', 'b')]);
    const view = await J(p, () => { const r = document.getElementById('canvas-wrap').getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; });
    await pick(p, '開始'); let q = await bar(p), r = await client(p, '開始'); ck('上に入らず、下に線がある時は、右横に出す', !!q && Math.abs(q.left - r.right - 9) <= 1 && q.top >= view.top, [q, r]);   // v9.2.5（監査 A-4）: 下は、出ていく線に重なる
    await J(p, () => { document.getElementById('canvas-wrap').scrollTop = 400; }); await sleep(80); ck('画面の外へスクロールすると隠れる', await bar(p) === null);
    await J(p, () => { document.getElementById('canvas-wrap').scrollTop = 0; }); await sleep(80); ck('戻すと表示する', !!await bar(p));
    await pick(p, '受付'); r = await client(p, '受付'); const c = [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
    await p.mouse.move(...c); await p.mouse.down(); await p.mouse.move(c[0] + 30, c[1] + 40, { steps: 4 }); await sleep(60); ck('移動の途中は隠れる', await bar(p) === null);
    await p.mouse.up(); await sleep(80); q = await bar(p); r = await client(p, '受付'); ck('移動を終えると、隣の工程を隠さない位置（下側）に表示する', !!q && Math.abs(q.top - r.bottom - 9) <= 1, [q, r]);
    await p.mouse.click((r.left + r.right) / 2, (r.top + r.bottom) / 2, { count: 2 }); await sleep(120); ck('名称の編集中は隠れる', await J(p, () => svgEditorActive()) && await bar(p) === null); await key(p, 'Escape');
    await select(p, '受付', '登録'); q = await bar(p); ck('複数の選択では、個数と、まとめて使えるボタンを表示する', !!q && q.keys === 'fill line font size dash dup del' && await J(p, () => document.querySelector('.quick-fmt .qt').textContent) === '2個を選択中', q);
    await J(p, () => setMode('connect')); await sleep(60); ck('接続モードでは隠れる', await bar(p) === null); await J(p, () => setMode('select'));
    await pick(p, '登録'); await p.click('#ps-rect'); await sleep(80); ck('パレットの配置待ちでは隠れる', await bar(p) === null); await key(p, 'Escape');
    await pick(p, '登録'); await J(p, () => uiDock('fmt')); await sleep(80); ck('右側の欄に書式を表示している間は隠れる', await bar(p) === null); await J(p, () => uiDock('')); await sleep(80); ck('右側の欄を閉じると表示する', !!await bar(p));
    await J(p, () => applyZoom ? (zoomLevel = .5, applyZoom()) : 0); await sleep(80); q = await bar(p); r = await client(p, '登録'); ck('縮小表示でも、シェイプのすぐ上に出す', !!q && Math.abs(r.top - q.bottom - 9) <= 1, [q, r]); await J(p, () => { zoomLevel = 1; applyZoom(); });
    ck('保存ファイルと書き出しに入らない', await J(p, async () => !/quick-fmt" |class="quick-fmt/.test((await buildSaveHtml()).html.split('</style>').pop()) && !/quick-fmt/.test(new XMLSerializer().serializeToString(buildExportSvg().svg || buildExportSvg()))));
    await J(p, async () => { S.nodes.push({ id: 'gx', type: 'group_box', text: '範囲', x: 10, y: 60, w: 860, h: 1900 }); S.sel = ['gx']; render(); }); await sleep(80); q = await bar(p);
    ck('画面より大きいグループ枠では、枠の内側に出す', !!q && q.top >= view.top && q.bottom <= view.bottom && q.keys === 'line font size dash brush dup del', q);
  });

  // 画面の上端に近いノードでは簡易書式が下に出る。その時も、ノードに付く操作ボタン（＋・≡・▣）を押せること
  group('簡易書式と樹状図のボタン', async (p, ck) => {
    for (const o of ['vertical', 'horizontal']) {
      await setup(p, 'orgchart'); await J(p, o => { if (S.orientation !== o) toggleOrientation(); placeShape('org_node', 420, 50); }, o);
      const root = await J(p, () => S.nodes[0].id), kids = () => J(p, id => orgChildrenOf(id).length, root);
      const press = i => J(p, i => { const r = document.querySelectorAll('#g-dividers g.ui-only')[i].getBoundingClientRect(); return [(r.left + r.right) / 2, (r.top + r.bottom) / 2]; }, i).then(([x, y]) => p.mouse.click(x, y)).then(() => sleep(120));
      await J(p, id => { S.nodes[0].y = 6; S.sel = [id]; render(); }, root); await sleep(120);
      const q = await bar(p), r = await J(p, id => flowClient(S.nodes.find(n => n.id === id)), root); ck(o + ': 上端に近いノードでは、簡易書式を下に出す', !!q && q.top > r.bottom, [q, r]);
      await press(0); await press(0); ck(o + ': ［＋］を 2 回押すと、部下が 2 人増える', await kids() === 2, await kids());
      await press(2); ck(o + ': ［▣］で部門枠を作れる', await J(p, () => S.nodes.some(n => n.type === 'org_group')));
    }
  });

  // 簡易書式の下に隠れて押せない要素の名前（無ければ空）
  const covered = (p, sel) => J(p, sel => [...document.querySelectorAll(sel)].filter(b => { const r = b.getBoundingClientRect(), h = r.width && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return h && h.closest('.quick-fmt'); }).map(b => b.id || b.textContent || b.tagName), sel);

  group('簡易書式と切り欠きハンドル', async (p, ck) => {
    for (const o of ['vertical', 'horizontal']) {
      await setup(p, 'swimlane', [node('a', 'rect', '受付', 110, 350)]);
      await J(p, o => { if (S.orientation !== o) toggleOrientation(); S.nodes.push({ id: 'gx', type: 'group_box', text: '範囲', x: 60, y: 300, w: 260, h: 200 }); snap(); render(); }, o);
      for (const z of [1, 1.5, 2]) {
        await J(p, z => { zoomLevel = z; applyZoom(); document.getElementById('canvas-wrap').scrollTop = z * 300 - 200; S.sel = ['gx']; render(); }, z); await sleep(120);
        const bad = await covered(p, '#g-nodes circle[cursor=crosshair]'); ck(o + ': 表示倍率 ' + z * 100 + '% で、切り欠きハンドルを隠さない', !!await bar(p) && bad.length === 0, [await bar(p), bad.length]);
      }
      await J(p, () => { zoomLevel = 1; applyZoom(); document.getElementById('canvas-wrap').scrollTop = 0; S.sel = ['gx']; render(); }); await sleep(120);
      const c = await J(p, () => { const r = flowClient(S.nodes.find(n => n.id === 'gx')); return [(r.left + r.right) / 2, r.top - 10]; });
      await p.mouse.move(...c); await p.mouse.down(); await p.mouse.move(c[0], c[1] + 70, { steps: 8 }); await p.mouse.up(); await sleep(120);
      ck(o + ': 上の切り欠きハンドルをドラッグすると、切り欠きができる', await J(p, () => !!(S.nodes.find(n => n.id === 'gx').cuts || {}).t));
    }
  });

  group('簡易書式とメニュー類の重なり', async (p, ck) => {
    const overlap = (p, sel) => J(p, sel => { const q = document.querySelector('.quick-fmt'); if (!q || q.style.display === 'none') return 0; return quickCross(q.getBoundingClientRect(), document.querySelector(sel).getBoundingClientRect()); }, sel);
    await setup(p, 'swimlane', [node('a', 'rect', '受付', 110, 180)]); await pick(p, '受付');
    await p.click('#dtype-label'); await sleep(80); ck('図種メニューに重ならない', await J(p, () => document.getElementById('dtype-menu').style.display !== 'none') && await overlap(p, '#dtype-menu') === 0);
    await p.click('#dtype-label'); await sleep(80); ck('図種メニューを閉じると表示する', !!await bar(p));
    await setup(p, 'swimlane', null, ['1', '2', '3', '4', '5'].map(name => ({ name }))); await J(p, () => { S.nodes.push({ id: 'ax', type: 'rect', text: '右端', x: 930, y: 200, w: 120, h: 37, lid: S.lanes[4].id }); snap(); render(); });
    await pick(p, '右端'); await J(p, () => openPrintSet()); ck('印刷設定の入力欄を隠さない', (await covered(p, '#print-pop input,#print-pop select,#print-pop button')).length === 0 && await overlap(p, '#print-pop') === 0);
    await J(p, () => closePrintSet()); ck('印刷設定を閉じると表示する', !!await bar(p));
    await J(p, () => openSearch()); ck('検索欄に重ならない', await overlap(p, '#search-panel') === 0); await J(p, () => closeSearch());
  });

  group('簡易書式と隣の工程', async (p, ck) => {
    for (const o of ['vertical', 'horizontal']) {
      const v = o === 'vertical', at = (m, c) => v ? [c, m] : [m, c];
      await setup(p, 'swimlane'); await J(p, async (o, ops) => { if (S.orientation !== o) toggleOrientation(); const r = await MDM.run('ops.apply', { ops }); if (!r.ok) throw new Error(r.error); S.sel = []; render(); }, o, [node('b', 'rect', '受付', ...at(300, 110)), node('c', 'rect', '登録', ...at(380, 110)), link('b', 'c')]);
      for (const z of [1, .75, .5]) {
        await J(p, z => { zoomLevel = z; applyZoom(); S.sel = []; render(); }, z); await pick(p, '登録'); const r = await client(p, '受付');
        const free = await J(p, (x, y) => !document.elementFromPoint(x, y).closest('.quick-fmt'), (r.left + r.right) / 2, (r.top + r.bottom) / 2);
        ck(o + ': 表示倍率 ' + z * 100 + '% で、前の工程を押せる', !!await bar(p) && free, [await bar(p), r]);
      }
      await J(p, () => { zoomLevel = 1; applyZoom(); });
    }
  });

  // 出しているボタンの機能が実際に効くこと・出していない機能は効かないことを、全図種の全シェイプで確かめる
  group('簡易書式の図種ごとのボタン', async (p, ck) => {
    for (const type of ['swimlane', 'flowchart', 'bpmn', 'statechart', 'er', 'orgchart', 'sequence', 'mindmap', 'uml']) {
      await setup(p, type);
      const bad = await J(p, async () => {
        const out = [], frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))), draw = () => ['g-nodes', 'g-lifelines'].map(i => document.getElementById(i).innerHTML).join('');
        // 選択中は枠が青になるため、選択を外した図で比べる
        const works = (n, f) => { S.sel = []; render(); const a = draw(); S.sel = [n.id]; f(n); S.sel = []; render(); return draw() !== a; };
        for (const t of getDT().palette) {
          const before = S.nodes.length; placeShape(t, 400, 300); if (S.nodes.length === before) continue;
          const n = S.nodes[S.nodes.length - 1]; S.sel = [n.id]; render(); await frame();
          const q = document.querySelector('.quick-fmt'), on = k => q.style.display !== 'none' && q.querySelector('[data-q=' + k + ']').style.display !== 'none';
          const shown = { size: on('size'), font: on('font'), dash: on('dash'), fill: on('fill'), line: on('line') };
          const real = { size: works(n, () => applyFontSize(24)), font: works(n, n => { n.textColor = '#ff0000'; }), dash: works(n, n => { n.dashed = true; }), fill: works(n, () => ocSetFill('#123456')), line: works(n, () => ocSetLine('#ff00ff')) };
          for (const k in shown) if (shown[k] !== real[k] && !(k === 'dash' && isMindType(n.type))) out.push(t + '.' + k + ' 表示' + shown[k] + ' 効果' + real[k]);
          S.nodes = S.nodes.filter(m => m.id !== n.id); S.edges = []; S.sel = []; render();
        }
        return out;
      });
      ck(type + ': 効果のあるボタンだけを表示する', bad.length === 0, bad);
    }
    await setup(p, 'gantt'); await J(p, async () => { const r = await MDM.run('import.text', { format: 'mermaid-gantt', text: 'gantt\ndateFormat YYYY-MM-DD\nsection 準備\n要件整理 :a1, 2026-12-01, 10d\n業者選定 :a2, 2026-12-08, 10d', force: true }); if (!r.ok) throw new Error(r.error); S.sel = []; render(); }); await sleep(120);
    for (const t of ['要件整理', '準備']) { await select(p, t); const q = await bar(p), r = await client(p, t); ck('gantt: ' + t + 'の近くに、塗りつぶし・枠線・書式コピー・削除を表示する', !!q && q.keys === 'fill line brush del' && Math.min(Math.abs(r.top - q.bottom), Math.abs(q.top - r.bottom)) <= 10, [q, r]); }
  });
};
