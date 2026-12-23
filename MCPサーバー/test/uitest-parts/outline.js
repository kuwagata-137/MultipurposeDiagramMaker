// 工程一覧・段階移動の帯・表示倍率（v9.2.0）の画面の試験。uitest.js から読み込む。
'use strict';

module.exports = function registerOutlineGroups({ group, setup, node, link, click, menuClick, key, st, J, sleep }) {
  // 段階（グループ枠）が 3 つの図。v＝上から下へ流れる図、h＝左から右へ流れる図
  const stages = (p, type, dir) => J(p, async (type, dir) => {
    hideNewModal(); const r = await MDM.run('doc.new', Object.assign({ type, name: '段階の図', force: true }, type === 'swimlane' ? { lanes: ['申請部署', '総務課'] } : {})); if (!r.ok) throw new Error(r.error);
    if (isV() !== (dir === 'v')) toggleOrientation();
    const v = isV(), at = (k, c) => v ? [c, k] : [k, c]; let k = 80;
    ['申請', '発注', '支払'].forEach((g, i) => {
      const k0 = k - 50, ids = []; ['受付', '確認', '登録'].forEach((t, j) => { const type = i === 0 && j === 0 ? 'terminal' : 'rect'; const [x, y] = at(k + 40, j % 2 ? 330 : 110); addNode(type, x, y); const n = S.nodes.at(-1); n.text = i === 0 && j === 0 ? '開始' : g + t; ids.push(n.id); k += 240; });
      ids.slice(1).forEach((id, j) => addEdge(ids[j], id)); const [x, y] = at(k0, 8), [w, h] = at(k - k0 - 60, 430); addNode('group_box', x + 50, y + 50); Object.assign(S.nodes.at(-1), { text: g, x, y, w, h });
    });
    S.sel = []; clearPal(); render(); snap();
  }, type, dir);
  const list = p => J(p, () => [...document.querySelectorAll('#outline-list button')].map(b => b.innerText.replace(/\s+/g, ' ').trim()));
  const inView = (p, text) => J(p, t => { const n = S.nodes.find(x => x.text === t), r = document.querySelector('#g-nodes [data-nid="' + n.id + '"]').getBoundingClientRect(), w = document.getElementById('canvas-wrap').getBoundingClientRect(); return r.left >= w.left && r.right <= w.right && r.top >= w.top && r.bottom <= w.bottom; }, text);
  const row = (p, text) => J(p, t => { const b = [...document.querySelectorAll('#outline-list button')].find(x => x.innerText.replace(/\s+/g, ' ').includes(t)); b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return [r.x + 40, r.y + r.height / 2]; }, text).then(async c => { await p.mouse.click(...c); await sleep(120); });
  const bar = p => J(p, () => { const b = document.getElementById('stage-bar'); return b.style.display === 'none' ? '' : document.getElementById('stage-now').textContent; });

  group('工程一覧', async (p, ck) => {
    await stages(p, 'swimlane', 'v'); await click(p, '.nv[data-pane="outline"]'); await sleep(80); const a = await list(p);
    ck('グループ枠ごとに、流れの順で並べ、開始は工程数に数えない', JSON.stringify(a) === JSON.stringify(['▾ 申請 2 工程', '開始', '申請確認', '申請登録', '▾ 発注 3 工程', '発注受付', '発注確認', '発注登録', '▾ 支払 3 工程', '支払受付', '支払確認', '支払登録']), a);
    ck('印の色は、所属レーンごとに同じ色', await J(p, () => { const m = {}; document.querySelectorAll('#outline-list .ol-r').forEach(b => { const l = nodeLaneIdx(S.nodes.find(x => x.id === b.dataset.id)); (m[l] = m[l] || new Set()).add(b.querySelector('i').style.backgroundColor); }); const c = Object.values(m); return c.length === 2 && c.every(x => x.size === 1) && [...c[0]][0] !== [...c[1]][0]; }));
    ck('選ぶ前は、下の段階の工程が画面の外にある', !await inView(p, '支払確認')); await row(p, '支払確認');
    ck('工程を選ぶと、図のその位置へ移動して選択する', await inView(p, '支払確認') && await J(p, () => S.nodes.find(n => n.id === S.sel[0]).text === '支払確認' && document.querySelector('.ol-r.cur').innerText.trim() === '支払確認'));
    const y = await J(p, () => JSON.stringify(S.nodes)); await key(p, 'ArrowDown');
    ck('↓ キーで次の工程へ移り、シェイプの位置は変わらない', await J(p, () => S.nodes.find(n => n.id === S.sel[0]).text) === '支払登録' && y === await J(p, () => JSON.stringify(S.nodes)));
    await row(p, '▾ 発注'); ck('見出しを押すと、その段階の工程を隠す', (await list(p)).filter(t => t.startsWith('発注')).length === 0 && (await list(p)).includes('▸ 発注 3 工程')); await row(p, '▸ 発注');
    await click(p, '#outline-q'); await p.keyboard.type('確認'); await sleep(60);
    ck('工程名で絞り込める', JSON.stringify((await list(p)).filter(t => !t.includes('▾'))) === JSON.stringify(['申請確認', '発注確認', '支払確認']), await list(p));
    await p.keyboard.type('不明'); await sleep(60); ck('該当がない時は、その旨を表示する', await J(p, () => document.getElementById('outline-list').innerText === '該当する工程がありません。'));
    await J(p, () => { const q = document.getElementById('outline-q'); q.value = ''; q.dispatchEvent(new Event('input')); }); await sleep(40);
    await J(p, async () => { const n = S.nodes.find(x => x.text === '発注受付'); await MDM.run('ops.apply', { ops: [{ op: 'node.update', id: n.id, text: '注文書の\n作成' }] }); }); await sleep(120);
    ck('図の名称を変えると、一覧も変わる', (await list(p)).includes('注文書の 作成'));
    await J(p, () => { zoomLevel = .3; applyZoom(); }); await row(p, '申請確認'); ck('文字を読めない倍率の時は、80% に拡大して表示する', await J(p, () => zoomLevel === .8) && await inView(p, '申請確認'));
    const saved = await J(p, async () => { const d = new DOMParser().parseFromString((await buildSaveHtml()).html, 'text/html'), q = s => d.querySelector(s); return [q('#pane-outline').childNodes.length, q('#stage-bar').childNodes.length, q('#stage-bar').style.display, d.querySelectorAll('.ol-r').length]; });
    ck('一覧と帯は保存ファイルに入らない', JSON.stringify(saved) === '[0,0,"none",0]', saved);
    await setup(p, 'gantt'); await sleep(80); ck('対象でない図種では、欄のボタンを出さない', await J(p, () => document.querySelector('.nv[data-pane="outline"]').style.display === 'none' && document.getElementById('stage-bar').style.display === 'none'));
    await setup(p, 'flowchart', [node('a', 'rect', '受付', 60, 60), node('b', 'rect', '登録', 60, 160), link('a', 'b')]); await click(p, '.nv[data-pane="outline"]'); await sleep(80);
    ck('グループ枠のない図では、見出しなしで並べ、帯を出さない', JSON.stringify(await list(p)) === JSON.stringify(['受付', '登録']) && await bar(p) === '', await list(p));
    await setup(p, 'flowchart'); await sleep(80); ck('工程がない時は、案内を表示する', await J(p, () => document.getElementById('outline-list').innerText.includes('ここに一覧を表示します')));
  });

  group('段階移動の帯', async (p, ck) => {
    for (const [type, dir, name] of [['swimlane', 'v', 'スイムレーン図・縦'], ['swimlane', 'h', 'スイムレーン図・横'], ['flowchart', 'v', 'フローチャート・縦'], ['flowchart', 'h', 'フローチャート・横']]) {
      await stages(p, type, dir); await J(p, () => { const w = document.getElementById('canvas-wrap'); w.scrollTop = w.scrollLeft = 0; }); if (!await J(p, () => ui.pane === 'outline')) await click(p, '.nv[data-pane="outline"]'); await sleep(120);
      const seen = [await bar(p)]; for (const b of ['next', 'next']) { await click(p, '#stage-bar [data-k="' + b + '"]'); await sleep(100); seen.push(await bar(p)); }
      ck(name + ': 次の段階へ順に移動する', JSON.stringify(seen) === JSON.stringify(['申請（1 / 3）', '発注（2 / 3）', '支払（3 / 3）']) && await inView(p, '支払受付'), seen);
      ck(name + ': 最後の段階では［次の段階］を押せない', await J(p, () => document.querySelector('#stage-bar [data-k="next"]').disabled)); await click(p, '#stage-bar [data-k="prev"]'); await sleep(100);
      ck(name + ': 前の段階へ戻る', await bar(p) === '発注（2 / 3）' && await inView(p, '発注受付'));
    }
    await J(p, () => { document.getElementById('canvas-wrap').scrollLeft = 0; }); await sleep(120); ck('画面を動かすと、見えている段階の名称になる', await bar(p) === '申請（1 / 3）', await bar(p));
    await J(p, () => { hint('案内の試験'); }); ck('案内の文と帯が重ならない', await J(p, () => { const a = document.getElementById('hint').getBoundingClientRect(), b = document.getElementById('stage-bar').getBoundingClientRect(); return a.bottom <= b.top; }));
    await click(p, '.nv[data-pane="shape"]'); await sleep(80); ck('欄を切り替えると、帯を消す', await bar(p) === '');
  });

  group('表示倍率のメニュー', async (p, ck) => {
    await stages(p, 'swimlane', 'v'); const zoom = () => J(p, () => Math.round(zoomLevel * 100)); const pick = async t => { await click(p, '#zoom-label'); await menuClick(p, t); await sleep(120); };
    await click(p, '#zoom-label'); ck('メニューに 4 項目を表示し、選択がない時は［選択範囲を拡大］を押せない', await J(p, () => [...document.querySelectorAll('#menu-zoom button')].filter(b => b.offsetParent).map(b => b.innerText.trim() + b.disabled).join() === '全体を表示false,幅に合わせて表示false,選択範囲を拡大true,100%false')); await key(p, 'Escape');
    await pick('幅に合わせて表示'); ck('幅に合わせると、図の幅が画面の幅に収まる', await J(p, () => { const w = document.getElementById('canvas-wrap'), r = w.clientWidth / (SVG_W * zoomLevel); return zoomLevel === 1.5 || (r >= 1 && r < 1.03); }), await zoom());
    await pick('全体を表示'); const all = await zoom(); await pick('100%'); ck('全体表示と 100% を選べる', all < 60 && await zoom() === 100 && await J(p, () => document.getElementById('zoom-label').textContent === '100%'), all);
    await J(p, () => { S.sel = S.nodes.filter(n => /^発注/.test(n.text) && n.type !== 'group_box').map(n => n.id); render(); }); await pick('選択範囲を拡大'); ck('選択範囲が画面に収まる', await inView(p, '発注受付') && await inView(p, '発注登録') && await zoom() !== 100, await zoom());
    await J(p, () => { S.sel = [S.nodes.find(n => n.text === '発注確認').id]; render(); }); await pick('選択範囲を拡大'); ck('1 個だけの時は 200% まで', await zoom() === 200 && await inView(p, '発注確認'));
    ck('倍率の変更は履歴に入らない', (await st(p)).hi === await J(p, () => { const h = S.hi; fitAcross(); return h; }));
    await stages(p, 'swimlane', 'h'); await click(p, '#zoom-label'); ck('左から右へ流れる図では「高さに合わせて表示」になる', await J(p, () => document.getElementById('btn-zoom-width').innerText.trim()) === '高さに合わせて表示'); await menuClick(p, '高さに合わせて表示'); await sleep(100);
    ck('図の高さが画面の高さに収まる', await J(p, () => { const w = document.getElementById('canvas-wrap'); return zoomLevel === 1.5 || Math.abs(w.clientHeight / (SVG_H * zoomLevel) - 1) < .03; }), await zoom());
    await setup(p, 'gantt'); await click(p, '#zoom-label'); ck('工程表では［全体を表示］だけにする', await J(p, () => [...document.querySelectorAll('#menu-zoom button')].filter(b => b.offsetParent).length === 1)); await key(p, 'Escape');
    const r = await J(p, async () => { await MDM.run('doc.new', { type: 'flowchart', name: 'x', force: true }); const a = await MDM.run('view.fit', { to: 'selection' }); await MDM.run('ops.apply', { ops: [{ op: 'node.add', ref: 'a', type: 'rect', text: '受付', x: 900, y: 700 }] }); const b = await MDM.run('view.fit', { to: 'selection', ids: [S.nodes[0].id] }); const c = await MDM.run('view.fit', { to: 'width' }); return [a.ok, b.ok && b.result.zoom, c.ok]; });
    ck('AI 連携の命令 view.fit でも、範囲を指定できる', JSON.stringify(r) === '[false,2,true]', r);
  });

  group('段階移動の帯: 短い段階と、図の上の表示の重なり', async (p, ck) => {
    // 1 つの画面に段階が 2 つ以上入る図
    const short = (v, len) => { const ops = []; for (let i = 0; i < 6; i++) { ops.push(node('n' + i, 'rect', '工程' + (i + 1), v ? 120 : 100 + i * (len + 20), v ? 110 + i * (len + 20) : 160)); if (i) ops.push(link('n' + (i - 1), 'n' + i)); } for (let g = 0; g < 6; g++) ops.push(node('g' + g, 'group_box', '段階' + (g + 1), v ? 60 : 60 + g * (len + 20), v ? 60 + g * (len + 20) : 60, v ? { w: 400, h: len } : { w: len, h: 300 })); return ops; };
    for (const [type, v, len] of [['flowchart', true, 180], ['swimlane', false, 300]]) {
      await setup(p, type, [], type === 'swimlane' ? ['申請部署', '総務課'] : undefined); await J(p, async (v, ops) => { if (isV() !== v) toggleOrientation(); await MDM.run('ops.apply', { ops }); S.sel = []; render(); const w = document.getElementById('canvas-wrap'); w.scrollTop = w.scrollLeft = 0; uiPane('outline', true); }, v, short(v, len)); await sleep(250);
      const name = v ? '縦' : '横', seen = [await bar(p)]; for (let i = 0; i < 5; i++) { await J(p, () => document.querySelector('#stage-bar [data-k="next"]').click()); await sleep(180); seen.push(await bar(p)); }
      ck(name + ': 図の先頭では「段階1」、［次の段階］を押すたびに 1 つ先の段階になる', seen.every((t, i) => t.includes('段階' + (i + 1))), seen);
      const down = []; for (let i = 0; i < 5; i++) { await J(p, () => document.querySelector('#stage-bar [data-k="prev"]').click()); await sleep(180); down.push(await bar(p)); } ck(name + ': ［前の段階］でも、1 つずつ戻る', down.every((t, i) => t.includes('段階' + (5 - i))), down);
    }
    for (const [w, h] of [[1280, 720], [1440, 860]]) for (const v of [true, false]) {
      await p.setViewport({ width: w, height: h }); await stages(p, 'swimlane', v ? 'v' : 'h'); await J(p, () => { uiPane('outline', true); ui.dock = 'info'; uiSyncDock(); hint('案内の文の試験です。案内の文の試験です。'); }); await sleep(300);
      const hit = await J(p, () => { const r = ['stage-bar', 'mini', 'hint'].map(i => [i, document.getElementById(i)]).filter(x => getComputedStyle(x[1]).display !== 'none').map(x => [x[0], x[1].getBoundingClientRect()]); return r.flatMap(([a, x], i) => r.slice(i + 1).filter(([, y]) => x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom).map(([b]) => a + '×' + b)); });
      ck(w + 'x' + h + (v ? ' 縦' : ' 横') + ': 段階移動の帯・全体縮小図・案内が重ならない', !hit.length, hit);
    }
  }, [1280, 800]);
};
