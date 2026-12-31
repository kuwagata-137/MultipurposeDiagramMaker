// 連続作図・工程挿入・接続維持（v9.2.0）の画面の試験。uitest.js から読み込む。
//   実際のマウスとキーの操作で、スイムレーン図とフローチャートの、縦と横の両方の向きを試験する。
'use strict';

module.exports = function registerFlowGroups({ group, setup, node, link, idOf, click, key, st, J, sleep }) {
  const ORIENT = [['vertical', '縦'], ['horizontal', '横']];
  const start = async (p, type, orientation, ops, lanes) => {
    await setup(p, type, null, lanes);
    return J(p, async (o, ops) => { if (S.orientation !== o) toggleOrientation(); const r = await MDM.run('ops.apply', { ops }); if (!r.ok) throw new Error(r.error); S.sel = []; render(); return r.result.refs; }, orientation, ops);
  };
  const box = (p, text) => J(p, t => { const n = S.nodes.find(x => x.text === t); return n && { x: n.x, y: n.y, w: n.w, h: n.h, lane: usesLanes() ? nodeLaneIdx(n) : null }; }, text);
  const client = (p, id) => J(p, id => flowClient(S.nodes.find(n => n.id === id)), id);
  // シェイプの辺の外側に出る ○＋ を押す
  const plus = async (p, text, side) => {
    const r = await client(p, await idOf(p, text)), cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
    const at = { bottom: [cx, r.bottom + 12], top: [cx, r.top - 12], right: [r.right + 12, cy], left: [r.left - 12, cy] }[side];
    await p.mouse.move(cx, cy); await p.mouse.move(at[0], at[1], { steps: 4 }); await sleep(60);
    const ic = await J(p, () => { const c = document.querySelector('#g-nodes .qc-icon[opacity="1"] circle'); if (!c) return null; const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }) || at;   // v9.2.5（監査 A-2）: 線が出ている辺では、○＋は線と重ならない位置にずれている
    await p.mouse.move(ic[0], ic[1], { steps: 2 }); await sleep(40); await p.mouse.click(ic[0], ic[1]); await sleep(80);
  };
  const menu = p => J(p, () => !!document.querySelector('.flow-menu'));
  const tag = p => J(p, () => { const t = document.querySelector('.flow-tag'); return t ? t.textContent : ''; });
  const hintText = p => J(p, () => document.getElementById('hint').textContent);
  const linked = (p, a, b) => J(p, (a, b) => { const id = t => (S.nodes.find(n => n.text === t) || {}).id; return S.edges.filter(q => q.from === id(a) && q.to === id(b)).length; }, a, b);
  const overlaps = p => J(p, () => { const q = flowStepNodes(), out = []; q.forEach((a, i) => q.slice(i + 1).forEach(b => { if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) out.push(a.text + '×' + b.text); })); return out; });
  // 接続線の中央（画面の座標）
  const edgeMid = (p, a, b, t) => J(p, (a, b, t) => {
    const id = x => S.nodes.find(n => n.text === x).id, ed = S.edges.find(q => q.from === id(a) && q.to === id(b)), m = polyAt(_edgeRouteCache[ed.id].wps, t || .5), r = document.getElementById('diagram-svg').getBoundingClientRect();
    return [r.left + m[0] * zoomLevel, r.top + m[1] * zoomLevel];
  }, a, b, t);
  const palette = (p, type) => J(p, t => { const r = document.getElementById('ps-' + t).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, type);
  const drag = async (p, type, to, alt) => {
    const c = await palette(p, type); await p.mouse.move(c[0], c[1]); await p.mouse.down(); await p.mouse.move(c[0] + 20, c[1] + 12, { steps: 3 }); if (alt) await p.keyboard.down('Alt');
    await p.mouse.move(to[0] - 5, to[1] - 3, { steps: 5 }); await p.mouse.move(to[0], to[1], { steps: 2 }); await sleep(60); const hover = await tag(p);
    await p.mouse.up(); if (alt) await p.keyboard.up('Alt'); await sleep(120); return hover;
  };
  const at = (v, main, cross) => v ? [cross, main] : [main, cross];
  const chain = v => [['a', 'terminal', '開始', 100], ['b', 'rect', '受付', 180], ['c', 'rect', '登録', 260], ['d', 'terminal', '完了', 340]]
    .map(([r, t, x, m]) => node(r, t, x, ...at(v, m, 110))).concat([link('a', 'b'), link('b', 'c'), link('c', 'd')]);

  // ── 連続作図 ──
  for (const type of ['swimlane', 'flowchart']) group('連続作図（' + type + '）', async (p, ck) => {
    for (const [o, name] of ORIENT) {
      const v = o === 'vertical', fwd = v ? 'bottom' : 'right';
      await start(p, type, o, [node('a', 'terminal', '開始', ...at(v, 100, 110))]); const h0 = (await st(p)).hi;
      await plus(p, '開始', fwd); ck(name + ': ○＋で選択欄と予告が表示され、図は変わらない', await menu(p) && await J(p, () => document.querySelectorAll('.flow-pv').length === 1) && (await st(p)).hi === h0);
      await key(p, '1'); await p.keyboard.type('申請書作成'); await key(p, 'Enter'); let s = await st(p);
      ck(name + ': 種類と名称の入力だけで、工程の作成・接続・名称入力まで進む', s.n === 2 && s.e === 1 && await linked(p, '開始', '申請書作成') === 1 && await menu(p), s);
      ck(name + ': 作成と名称入力が、履歴 1 段にまとまる', s.hi === h0 + 1, s);
      if (type === 'swimlane') { await key(p, 'ArrowRight'); }
      await key(p, '2'); await p.keyboard.type('申請登録'); await key(p, 'Enter'); await key(p, 'ArrowDown'); await key(p, 'ArrowDown'); await key(p, 'Enter'); await p.keyboard.type('承認可否'); await key(p, 'Escape'); s = await st(p);
      const b = await box(p, '申請登録'), a = await box(p, '申請書作成'), k = v ? 'y' : 'x', z = v ? 'h' : 'w';
      ck(name + ': Esc は入力した名称を確定して終了する', s.n === 4 && s.e === 3 && s.sel === 0 && !await menu(p) && !await J(p, () => svgEditorActive()) && await tag(p) === '' && !!await box(p, '承認可否'), s);
      ck(name + ': 進む向きに、標準の隙間で並ぶ', Math.abs(b[k] - (a[k] + a[z]) - (v ? 43 : 40)) <= 3 || b[k] > a[k] + a[z], [a, b]);
      if (type === 'swimlane') ck(name + ': → キーで、作成先が隣のレーンになる', a.lane === 0 && b.lane === 1, [a, b]);
      await key(p, 'z', 'Control'); const u = await st(p); ck(name + ': 元に戻す 1 回で、最後の工程だけが消える', u.n === 3 && u.e === 2, u);
      ck(name + ': 工程が重ならない', (await overlaps(p)).length === 0, await overlaps(p));
    }
  });

  group('連続作図の作成先', async (p, ck) => {
    for (const [o, name] of ORIENT) {
      const v = o === 'vertical', S4 = v ? { plus: 'right', minus: 'left', back: 'top', fwd: 'bottom' } : { plus: 'bottom', minus: 'top', back: 'left', fwd: 'right' }, k = v ? 'y' : 'x';
      const mid = node('m', 'rect', '受付', ...at(v, 300, 330)); const one = async side => { await start(p, 'swimlane', o, [mid]); await plus(p, '受付', side); await key(p, '1'); await p.keyboard.type('新工程'); await key(p, 'Escape'); return [await box(p, '受付'), await box(p, '新工程')]; };
      let [m, n] = await one(S4.plus); ck(name + ': 右側（下側）の辺は、隣のレーンの同じ段に作成する', n.lane === m.lane + 1 && Math.abs(n[k] - m[k]) <= 20, [m, n]);
      [m, n] = await one(S4.minus); ck(name + ': 左側（上側）の辺は、手前のレーンの同じ段に作成する', n.lane === m.lane - 1 && Math.abs(n[k] - m[k]) <= 20, [m, n]);
      [m, n] = await one(S4.back); ck(name + ': 戻る向きの辺は、手前の段に作成する', n[k] < m[k] && n.lane === m.lane, [m, n]);
      // 場所がない時は以降の工程を動かし、書類は付属する工程と一緒に動く
      await start(p, 'swimlane', o, chain(v).concat([node('doc', 'doc', '伝票', ...at(v, 285, 170))])); const c0 = await box(p, '登録'), d0 = await box(p, '伝票'), b0 = await box(p, '受付');
      await plus(p, '受付', S4.fwd); ck(name + ': 以降の工程が動くことを、予告で知らせる', await J(p, () => document.querySelector('.flow-pv').textContent.includes('以降の工程を移動')));
      await key(p, '1'); await p.keyboard.type('確認'); await key(p, 'Escape'); const c1 = await box(p, '登録'), d1 = await box(p, '伝票'), b1 = await box(p, '受付');
      ck(name + ': 場所がない時は、以降の工程が同じ量だけ動く', c1[k] > c0[k] && b1[k] === b0[k] && (await overlaps(p)).length === 0, [b1, c0, c1, await overlaps(p)]);
      ck(name + ': 書類は、付属する工程と一緒に動く', Math.abs((d1[k] - d0[k]) - (c1[k] - c0[k])) < 1, [d0, d1, c0, c1]);
    }
    await start(p, 'flowchart', 'vertical', [node('m', 'diamond', '可否', 300, 300)]);
    await plus(p, '可否', 'right'); await key(p, '1'); await p.keyboard.type('右分岐'); await key(p, 'Escape'); await plus(p, '可否', 'bottom'); await key(p, '1'); await p.keyboard.type('下分岐'); await key(p, 'Escape');
    const q = await box(p, '可否'), r = await box(p, '右分岐'), b = await box(p, '下分岐'); ck('フローチャート: 判断の右と下に、分岐を作成する', r.x > q.x + q.w && Math.abs(r.y + r.h / 2 - q.y - q.h / 2) <= 2 && b.y > q.y + q.h, [q, r, b]);
    await plus(p, '下分岐', 'bottom'); await key(p, '4'); ck('開始/終了は、名称「終了」で作成する', !!await box(p, '終了')); await key(p, 'Enter'); ck('開始/終了を作成した後は、連続作図が終わる', !await menu(p) && !await J(p, () => svgEditorActive()));
    // 既存シェイプに接続
    await start(p, 'flowchart', 'vertical', [node('a', 'rect', '甲', 200, 100), node('b', 'rect', '乙', 500, 300)]); await plus(p, '甲', 'bottom'); await click(p, '.flow-menu [data-act="link"]');
    const c = await client(p, await idOf(p, '乙')); await p.mouse.move((c.left + c.right) / 2, (c.top + c.bottom) / 2, { steps: 4 }); await p.mouse.click((c.left + c.right) / 2, (c.top + c.bottom) / 2); await sleep(300);
    ck('［既存シェイプに接続］で、これまでどおり接続できる', await linked(p, '甲', '乙') === 1 && (await st(p)).n === 2);
    await plus(p, '甲', 'bottom'); await key(p, 'Delete'); ck('選択欄の表示中は、Delete でシェイプが消えない', (await st(p)).n === 2); await key(p, 'Escape'); ck('Esc で選択欄と予告が消える', !await menu(p) && await J(p, () => !document.querySelector('.flow-pv')));
    // ほかの図種では、これまでどおり接続先の選択になる
    await setup(p, 'er', [node('a', 'entity', '顧客', 200, 100)]); const n = await J(p, () => S.nodes[0].text); await plus(p, n, 'right'); ck('ほかの図種の ○＋ は、接続先の選択のまま', await J(p, () => !!hoverConn) && !await menu(p)); await key(p, 'Escape');
  });

  // ── 工程挿入 ──
  group('工程挿入', async (p, ck) => {
    for (const type of ['swimlane', 'flowchart']) for (const [o, side] of ORIENT) {
      const name = (type === 'swimlane' ? 'スイムレーン図' : 'フローチャート') + '・' + side, v = o === 'vertical', k = v ? 'y' : 'x';
      await start(p, type, o, chain(v)); const s0 = await st(p), c0 = await box(p, '登録'), a0 = await box(p, '受付');
      const hover = await drag(p, 'rect', await edgeMid(p, '受付', '登録')), s1 = await st(p), c1 = await box(p, '登録');
      ck(name + ': 接続線に重ねると「離すと途中に挿入」を表示する', hover === '離すと途中に挿入', hover);
      ck(name + ': 離すと前後が接続され、以降の工程が動く', s1.n === s0.n + 1 && s1.e === s0.e + 1 && s1.hi === s0.hi + 1 && await linked(p, '受付', 'プロセス') === 1 && await linked(p, 'プロセス', '登録') === 1 && await linked(p, '受付', '登録') === 0 && c1[k] > c0[k] && (await box(p, '受付'))[k] === a0[k], [s1, c0, c1]);
      ck(name + ': 工程が重ならない', (await overlaps(p)).length === 0, await overlaps(p));
      await click(p, '.flow-tag button'); const s2 = await st(p), c2 = await box(p, '登録'); ck(name + ': 案内札の［元に戻す］で、挿入前に戻る', s2.n === s0.n && s2.e === s0.e && c2[k] === c0[k] && await tag(p) === '', [s2, c2]);
    }
    await start(p, 'swimlane', 'vertical', chain(true)); const n0 = await st(p); const h = await drag(p, 'rect', await edgeMid(p, '受付', '登録'), true), n1 = await st(p);
    ck('Alt を押しながら離すと、挿入せずに配置する', h === '' && n1.n === n0.n + 1 && n1.e === n0.e, [h, n1]); await key(p, 'z', 'Control');
    const pal = await palette(p, 'sys_input'), e1 = await edgeMid(p, '開始', '受付'); await p.mouse.click(pal[0], pal[1]); await p.mouse.move(e1[0] - 10, e1[1] - 10); await p.mouse.move(e1[0], e1[1], { steps: 3 }); await p.mouse.click(e1[0], e1[1]); await sleep(120);
    ck('パレットで選んでから接続線を押しても、途中に挿入する', await linked(p, '開始', 'システム入力') === 1 && await linked(p, 'システム入力', '受付') === 1);
    await click(p, '.flow-tag button'); await key(p, 'Escape'); for (const [t, x] of [['前の工程寄り', .3], ['中央', .5], ['次の工程寄り', .7]]) {
      const e = await edgeMid(p, '受付', '登録', x); await p.mouse.click(pal[0], pal[1]); await p.mouse.move(e[0] - 10, e[1]); await p.mouse.move(e[0], e[1], { steps: 3 }); await sleep(60); await p.mouse.click(e[0], e[1]); await sleep(120);
      ck('標準の隙間の接続線では、○＋ に重なる位置（' + t + '）を押しても、途中に挿入する', await linked(p, '受付', 'システム入力') === 1 && await linked(p, 'システム入力', '登録') === 1, await st(p)); await key(p, 'z', 'Control'); await key(p, 'Escape');
    }
    await p.mouse.click(pal[0], pal[1]); await p.mouse.move(e1[0] - 10, e1[1] - 10); await p.mouse.move(e1[0], e1[1], { steps: 3 }); await p.mouse.click(e1[0], e1[1]); await sleep(120);
    await click(p, '.flow-tag button'); ck('クリックで挿入した後も、案内札の［元に戻す］で戻る', await linked(p, '開始', '受付') === 1 && (await st(p)).n === n0.n); await key(p, 'Escape');
    // ○＋ に重ならない位置を押す
    const e2 = await edgeMid(p, '登録', '完了'); await p.mouse.click(e2[0] + 5, e2[1]); await sleep(280); ck('配置を終えた後は、接続線を選択できる', await J(p, () => S.sel.length === 1 && S.edges.some(q => q.id === S.sel[0])));
    // 書類・終了は接続線に重ねても挿入しない。文字と色は前の線に残る
    await start(p, 'swimlane', 'vertical', chain(true)); ck('書類は、接続線に重ねても挿入しない', await drag(p, 'doc', await edgeMid(p, '受付', '登録')) === '' && (await st(p)).e === 3); await key(p, 'z', 'Control');
    await start(p, 'flowchart', 'vertical', [node('q', 'diamond', '可否', 200, 100), node('x', 'rect', '承認', 230, 300), link('q', 'x', 'はい')]); await drag(p, 'rect', await edgeMid(p, '可否', '承認', .7));
    ck('接続線の文字は、前の工程からの線に残る', await J(p, () => { const id = t => S.nodes.find(n => n.text === t).id; return S.edges.find(q => q.from === id('可否')).label === 'はい' && !S.edges.find(q => q.from === id('プロセス')).label; }));
    // 手前の工程へ戻る線
    await start(p, 'flowchart', 'vertical', [node('a', 'rect', '受付', 300, 80), node('b', 'diamond', '可否', 270, 200), node('c', 'rect', '差戻', 560, 205), link('a', 'b'), link('b', 'c'), link('c', 'a')]); const r0 = await box(p, '受付');
    await drag(p, 'rect', await edgeMid(p, '差戻', '受付')); ck('手前へ戻る線にも挿入でき、ほかの工程は動かない', await linked(p, '差戻', 'プロセス') === 1 && await linked(p, 'プロセス', '受付') === 1 && (await box(p, '受付')).y === r0.y && (await overlaps(p)).length === 0, await overlaps(p));
  });

  // ── 接続維持 ──
  group('接続維持', async (p, ck) => {
    await start(p, 'swimlane', 'vertical', chain(true)); const s0 = await st(p); const del = async (...t) => { const ids = []; for (const x of t) ids.push(await idOf(p, x)); await J(p, ids => { S.sel = ids; render(); }, ids); await key(p, 'Delete'); await sleep(60); };
    await del('受付'); let s = await st(p); ck('工程を削除すると、前後の工程を接続する', s.n === s0.n - 1 && s.e === s0.e - 1 && await linked(p, '開始', '登録') === 1 && (await tag(p)).startsWith('前後の工程を接続しました'), s);
    await key(p, 'z', 'Control'); s = await st(p); ck('元に戻す 1 回で、削除前に戻る', s.n === s0.n && s.e === s0.e && s.hi === s0.hi && await tag(p) === '', s);
    await del('受付', '登録'); ck('続いた 2 つの工程の削除でも、前後を接続する', await linked(p, '開始', '完了') === 1 && (await st(p)).n === 2); await key(p, 'z', 'Control');
    await del('開始'); ck('先頭の工程の削除は、接続線も削除する', (await st(p)).e === 2 && await tag(p) === ''); await key(p, 'z', 'Control');
    await del('完了'); ck('末尾の工程の削除は、接続線も削除する', (await st(p)).e === 2 && await tag(p) === ''); await key(p, 'z', 'Control');
    await start(p, 'flowchart', 'vertical', [node('a', 'rect', '受付', 300, 80), node('b', 'diamond', '可否', 270, 180), node('c', 'rect', '承認', 300, 300), node('d', 'rect', '差戻', 560, 185), link('a', 'b'), link('b', 'c', 'はい'), link('b', 'd', 'いいえ')]);
    await del('可否'); ck('次の工程が 2 つある時は接続せず、理由を知らせる', (await st(p)).e === 0 && (await hintText(p)).includes('次の工程が複数'), await hintText(p));
    await setup(p, 'er', [node('a', 'entity', '顧客', 100, 100), node('b', 'entity', '受注', 400, 100), node('c', 'entity', '出荷', 700, 100), link('a', 'b'), link('b', 'c')]); await J(p, () => { S.sel = [S.nodes[1].id]; render(); }); await key(p, 'Delete'); ck('ほかの図種の削除は、これまでどおり', (await st(p)).e === 0 && (await st(p)).n === 2);
    // 保存ファイルに、選択欄・予告・案内札が入らない
    await start(p, 'swimlane', 'vertical', chain(true)); await plus(p, '受付', 'bottom'); ck('保存ファイルに、選択欄と予告が入らない', await J(p, () => { const h = buildSaveHtml('試験').html; return !h.includes('class="uimenu ui-dyn flow-menu') && !/class="flow-pv/.test(h); })); await key(p, 'Escape');
  });

  // ── 書類・複数レーンプロセス・グループ枠がある図 ──
  const notesHit = p => J(p, () => { const o = S.nodes.filter(n => isOverlayShape(n.type)), hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h; return flowStepNodes().flatMap(a => o.filter(b => hit(a, b)).map(b => a.text + '×' + b.text)); });
  const members = p => J(p, () => groupContainedNodeIds(S.nodes.find(n => n.type === 'group_box')).map(i => S.nodes.find(n => n.id === i).text).join());
  const addGroup = (p, x, y, w, h) => J(p, (x, y, w, h) => { S.nodes.push({ id: uid(), type: 'group_box', text: '申請', x, y, w, h }); snap(); render(); }, x, y, w, h);
  group('連続作図・工程挿入と、書類・複数レーンプロセス・グループ枠', async (p, ck) => {
    for (const [o, name] of ORIENT) {
      const v = o === 'vertical', k = v ? 'y' : 'x', z = v ? 'h' : 'w', fwd = v ? 'bottom' : 'right', sides = v ? ['right', 'left'] : ['bottom', 'top'];
      const doc = [node('a', 'rect', '受付', ...at(v, 150, 110)), node('d', 'doc', '申請書', ...at(v, 240, 110)), node('b', 'rect', '登録', ...at(v, 360, 110)), link('a', 'd'), link('a', 'b')];
      await start(p, 'swimlane', o, doc); const d0 = await box(p, '申請書'), b0 = await box(p, '登録'), s0 = await st(p); await drag(p, 'rect', await edgeMid(p, '受付', '申請書')); const d1 = await box(p, '申請書'), b1 = await box(p, '登録'), n1 = await box(p, 'プロセス');
      ck(name + ': 書類への線に挿入すると、書類と以降の工程が同じ量だけ動く', await linked(p, '受付', 'プロセス') === 1 && await linked(p, 'プロセス', '申請書') === 1 && d1[k] > d0[k] && d1[k] - d0[k] === b1[k] - b0[k], [d0, d1, b0, b1]);
      ck(name + ': 挿入した工程は、書類に重ならない', n1[k] + n1[z] <= d1[k] && (await notesHit(p)).length === 0 && (await overlaps(p)).length === 0, [n1, d1, await notesHit(p)]);
      await key(p, 'z', 'Control'); ck(name + ': 元に戻す 1 回で、書類も挿入前の位置に戻る', (await box(p, '申請書'))[k] === d0[k] && (await st(p)).n === s0.n);
      await start(p, 'swimlane', o, [node('a', 'rect', '受付', ...at(v, 150, 50)), node('d', 'doc', '申請書', ...at(v, 240, 80)), link('a', 'd')]); await plus(p, '受付', fwd); await key(p, '1'); await key(p, 'Escape');
      ck(name + ': 書類の線がある工程の次の工程は、書類に重ならない', (await notesHit(p)).length === 0 && !!await box(p, 'プロセス'), await notesHit(p));
      await start(p, 'swimlane', o, [node('a', 'rect', '受付', ...at(v, 150, 110)), node('b', 'rect', '審査', ...at(v, 250, 110)), node('c', 'rect', '登録', ...at(v, 350, 110)), node('d', 'doc', '申請書', ...at(v, 250, 260)), link('a', 'b'), link('b', 'c'), link('b', 'd')]);
      await J(p, id => { S.sel = [id]; render(); }, await idOf(p, '審査')); await key(p, 'Delete'); ck(name + ': 書類の線がある工程を削除しても、前後の工程を接続する', await linked(p, '受付', '登録') === 1 && await linked(p, '受付', '申請書') === 0, await st(p));
      for (const to of [1, 2]) for (const side of sides) {
        await start(p, 'swimlane', o, [{ op: 'node.add', ref: 'a', type: 'crosslane', text: '共同審査', fromLane: 0, toLane: to, props: { mainPos: 180 } }]); await plus(p, '共同審査', side); await key(p, '1'); await key(p, 'Escape');
        ck(name + ': レーン1〜' + (to + 1) + ' の複数レーンプロセスの ' + side + ' の辺から作成しても、重ならない', !!await box(p, 'プロセス') && (await overlaps(p)).length === 0, [await box(p, '共同審査'), await box(p, 'プロセス')]);
      }
      await start(p, 'swimlane', o, [node('a', 'rect', '受付', ...at(v, 150, 50)), node('c', 'rect', '通知', ...at(v, 250, 270))]); await addGroup(p, ...at(v, 100, 20), ...(v ? [400, 140] : [140, 400])); const m0 = await members(p), c0 = await box(p, '通知');
      await plus(p, '受付', fwd); await key(p, '1'); await key(p, 'Escape'); ck(name + ': グループ枠が広がっても、枠の外の工程を取り込まない', m0 === '受付' && await members(p) === '受付,プロセス' && (await box(p, '通知'))[k] > c0[k], [m0, await members(p)]);
    }
  });

  // 乱数で作った図（種は固定）に命令を実行し、重なり・元に戻す・履歴の段数を確かめる
  group('乱数で作った図での位置計算', async (p, ck) => {
    for (const type of ['swimlane', 'flowchart']) for (const [o, name] of ORIENT) {
      const r = await J(p, async (type, o) => {
        const bad = [], done = { next: 0, insert: 0 }; let sd = type.length * 131 + o.length; const rnd = () => (sd = (sd * 1103515245 + 12345) % 2147483648) / 2147483648, int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), one = a => a[int(0, a.length - 1)];
        const hit = (a, b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1, steps = () => flowStepNodes(), cross = () => steps().some((a, i, q) => q.slice(i + 1).some(b => hit(a, b)));
        const pic = () => JSON.stringify([S.nodes.map(n => [n.id, n.x, n.y, n.w, n.h]), S.edges.map(e => [e.id, e.from, e.to])]);
        for (let t = 0; t < 80; t++) {
          await MDM.run('doc.new', { type, name: '乱数', force: true }); if (S.orientation !== o) toggleOrientation(); const v = isV(), ops = [], k = int(3, 7);
          for (let i = 0; i < k; i++) { const m = headerSize() + 40 + i * 90 + int(0, 2) * 20, c = usesLanes() ? int(0, 2) * 220 + int(20, 80) : int(40, 560); ops.push(usesLanes() && rnd() < .25 ? { op: 'node.add', ref: 'n' + i, type: 'crosslane', text: 'n' + i, fromLane: 0, toLane: int(1, 2), props: { mainPos: m } } : { op: 'node.add', ref: 'n' + i, type: one(['rect', 'diamond']), text: 'n' + i, x: v ? c : m, y: v ? m : c }); }
          for (let i = 1; i < k; i++) ops.push({ op: 'edge.add', from: '@n' + int(Math.max(0, i - 2), i - 1), to: '@n' + i });
          const q = await MDM.run('ops.apply', { ops }); if (!q.ok) throw new Error(q.error);
          for (let i = 0; i < 2; i++) { const h = one(steps()), n = { id: uid(), type: one(['doc', 'parallelogram', 'supplement']), text: '書' + i, x: h.x + int(-100, 150), y: h.y + int(-50, 70), w: 60, h: 40, lid: h.lid }; if (n.x < 0 || n.y < headerSize()) continue; S.nodes.push(n); addEdge(h.id, n.id, { noSnap: true }); }
          render(); if (cross()) continue; snap(); render();
          const was = pic(), hi = S.hi, old = new Set(S.nodes.map(n => n.id)), e = one(S.edges), next = rnd() < .6, side = one([null, 'top', 'bottom', 'left', 'right']);
          const res = next ? await MDM.run('flow.next', Object.assign({ from: one(steps()).id, type: one(FLOW_STEPS) }, side ? { side } : {})) : await MDM.run('flow.insert', { edge: e.id, type: 'rect' });
          if (!res.ok) { if (next || pic() !== was) bad.push([t, res.error]); continue; } done[next ? 'next' : 'insert']++;
          const n = S.nodes.find(n => n.id === res.result.id); if (cross()) bad.push([t, '工程の重なり', next ? 'next' : 'insert', side]);
          if (S.nodes.some(b => isOverlayShape(b.type) && old.has(b.id) && hit(b, n))) bad.push([t, '書類などとの重なり', next ? 'next' : 'insert', side]);
          if (n.x < 0 || n.y < 0 || (v ? n.y : n.x) < headerSize()) bad.push([t, '範囲の外']); if (S.hi !== hi + 1) bad.push([t, '履歴の段数']); undo(); if (pic() !== was) bad.push([t, '元に戻らない']);
        }
        return { bad, done };
      }, type, o);
      ck(name + '・' + type + ': 工程と書類などに重ならず、元に戻す 1 回で戻る', r.bad.length === 0 && r.done.next > 20 && r.done.insert > 10, r);
    }
  });

  // ── 名称入力中の書式変更・配置待ち・案内 ──
  group('名称入力中の書式変更と案内', async (p, ck) => {
    for (const [o, name] of ORIENT) for (const [what, sel] of [['文字サイズ', '[onclick="stepFontSize(1)"]'], ['文字揃え', '[onclick="setTextAlign(\'left\')"]']]) {
      const v = o === 'vertical'; await start(p, 'swimlane', o, [node('a', 'rect', '受付', ...at(v, 150, 110))]); await J(p, () => uiDock('fmt')); await sleep(80); const s0 = await st(p);
      await plus(p, '受付', v ? 'bottom' : 'right'); await key(p, '1'); await p.keyboard.type('見積作成'); await click(p, sel); await sleep(120); await key(p, 'Enter'); const s = await st(p);
      ck(name + ': 名称入力中に' + what + 'を変えても、Enter で次の工程へ進む', await menu(p) && !!await box(p, '見積作成') && await J(p, () => { const n = S.nodes.find(n => n.text === '見積作成'); return n.fontSize > 12 || n.align === 'left' || n.textAlign === 'left'; }), s);
      ck(name + ': ' + what + 'の変更も、作成と同じ履歴 1 段にまとまる', s.hi === s0.hi + 1, [s0, s]); await key(p, 'Escape'); await key(p, 'z', 'Control'); ck(name + ': 元に戻す 1 回で、作成前に戻る（' + what + '）', (await st(p)).n === s0.n && await tag(p) === ''); await J(p, () => uiDock(''));
    }
    await start(p, 'swimlane', 'vertical', chain(true)); const usual = await hintText(p); await plus(p, '受付', 'bottom'); const guide = await hintText(p); await key(p, 'Escape'); await p.mouse.move(900, 700); await sleep(60);
    ck('選択欄を Esc で閉じると、通常の案内に戻る', guide !== usual && await hintText(p) === await J(p, () => modeHint()), [usual, guide, await hintText(p)]);
    for (const m of ['connect', 'hand']) {
      await start(p, 'swimlane', 'vertical', chain(true)); await J(p, m => setMode(m), m); await key(p, 'k', 'Control'); await p.keyboard.type('システム入力を配置'); await sleep(60); await key(p, 'Enter'); const e = await edgeMid(p, '受付', '登録');
      await p.mouse.move(e[0] - 20, e[1] - 8); await p.mouse.move(e[0], e[1], { steps: 3 }); await p.mouse.click(e[0], e[1]); await sleep(120);
      ck('機能検索から配置する時も、途中に挿入する（' + m + '）', await linked(p, '受付', 'システム入力') === 1 && await linked(p, 'システム入力', '登録') === 1, await st(p)); await key(p, 'Escape');
    }
  });

  // ── AI 連携の命令 ──
  group('工程の命令', async (p, ck) => {
    const cmd = (name, args) => J(p, async (n, a) => { const r = await MDM.run(n, a); await new Promise(f => requestAnimationFrame(f)); return r; }, name, args);
    for (const [o, name] of ORIENT) for (const type of ['swimlane', 'flowchart']) {
      const v = o === 'vertical', k = v ? 'y' : 'x', t = name + '・' + type + ': ';
      await start(p, type, o, chain(v)); const s0 = await st(p), b0 = await box(p, '完了');
      let r = await cmd('flow.next', { from: await idOf(p, '登録'), type: 'sys_input', text: '通知', label: '翌日' }), s = await st(p);
      ck(t + 'flow.next で、工程と接続線を作成し、履歴は 1 段', r.ok && s.n === s0.n + 1 && s.e === s0.e + 1 && s.hi === s0.hi + 1 && await linked(p, '登録', '通知') === 1, [r, s]);
      ck(t + '場所を空けて配置し、移動量を返す', (await box(p, '完了'))[k] - b0[k] === r.result.moved && r.result.moved > 0 && (await overlaps(p)).length === 0, [r.result, await overlaps(p)]);
      ck(t + '接続線の文字を付ける', await J(p, id => S.edges.find(q => q.id === id).label, r.result.edge) === '翌日');
      await key(p, 'z', 'Control'); ck(t + '元に戻す 1 回で、命令の前に戻る', (await st(p)).n === s0.n && (await box(p, '完了'))[k] === b0[k]);
      const edge = await J(p, () => S.edges[1].id); r = await cmd('flow.insert', { edge, type: 'rect', text: '確認' }); s = await st(p);
      ck(t + 'flow.insert で、途中に挿入する', r.ok && r.result.edges[0] === edge && s.hi === s0.hi + 1 && await linked(p, '受付', '確認') === 1 && await linked(p, '確認', '登録') === 1 && await linked(p, '受付', '登録') === 0 && (await overlaps(p)).length === 0, r);
      r = await cmd('flow.remove', { ids: [await idOf(p, '確認')] }); ck(t + 'flow.remove で、削除して前後を接続する', r.ok && r.result.connected.length === 1 && await linked(p, '受付', '登録') === 1 && (await st(p)).n === s0.n, r);
    }
    await start(p, 'swimlane', 'vertical', chain(true)); const s0 = await st(p), id = await idOf(p, '受付');
    let r = await cmd('flow.next', { from: id, type: 'rect', text: '決裁', side: 'right' }); ck('side を指定すると、その辺の先（隣のレーン）に作成する', r.ok && (await box(p, '決裁')).lane === (await box(p, '受付')).lane + 1, r); await key(p, 'z', 'Control');
    const bad = [['flow.next', { from: 'x', type: 'rect' }], ['flow.next', { from: id, type: 'gantt_task' }], ['flow.insert', { edge: 'x', type: 'rect' }], ['flow.remove', { ids: ['x'] }]];
    for (const [n, a] of bad) { r = await cmd(n, a); ck(n + ' は、誤った指定（' + JSON.stringify(a).replace(id, '受付') + '）を断り、図を変えない', !r.ok && !!r.error && JSON.stringify(await st(p)) === JSON.stringify(Object.assign({}, s0)), [r, await st(p), s0]); }
    await setup(p, 'er', [node('a', 'entity', '顧客', 200, 100)]); r = await cmd('flow.next', { from: await J(p, () => S.nodes[0].id), type: 'rect' }); ck('対象外の図種では断る', !r.ok && (await st(p)).n === 1, r);
    // 日本語の変換を確定する Enter では、名称入力を終えない
    await start(p, 'swimlane', 'vertical', [node('a', 'terminal', '開始', 110, 80)]); await plus(p, '開始', 'bottom'); await key(p, '1'); await p.keyboard.type('申請');
    const before = await st(p); await J(p, () => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, isComposing: true, bubbles: true, cancelable: true })); }); await sleep(80);
    ck('変換を確定する Enter では、次の工程へ進まない', !await menu(p) && await J(p, () => svgEditorActive()) && (await st(p)).n === before.n); await key(p, 'Enter'); ck('続く Enter で、次の工程の選択欄を表示する', await menu(p) && !!await idOf(p, '申請'));
  });
};
