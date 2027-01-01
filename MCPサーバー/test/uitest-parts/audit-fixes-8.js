// 全体監査（v9.2.6）の指摘の修正（v9.2.7）の画面の試験の続き。uitest.js から読み込む
//   第 3 回（監査役 C と査定役の補足）: C-1 ページ数指定の余白だけのページ・C-2 書式の位置の上限・C-3 書式の欄とチェック欄の後の Ctrl+Z・
//   C-4 Excel 出力の後の案内・C-5 縦横の往復・C-6 文字が小さい時の知らせ・C-9 レーンの幅の上限・C-10 入力の誤りの知らせ・
//   C-11 Mermaid の括弧の閉じ忘れ・X-1 キー c・v での切り替え
//   第 4 回（監査役 D・データの安全）: D-1 前の工程表の設定・D-2 前の図の一覧（保存したファイルの中で、前の図の文字を探す）・
//   D-3 代わりの読み込みの後の上書き先・D-4 同じ図種のテキスト作図の案内・D-6 同じ id と行き先のない接続線・D-7 Excel のファイル名
'use strict';

module.exports = function registerAuditFixGroups8({ group, setup, node, link, idOf, mid, at, key, st, J, sleep }) {
  const FLOW = [node('a', 'rect', '申請', 60, 120), node('b', 'rect', '承認', 60, 260), link('a', 'b')];
  const press = async (p, sel, o) => { const c = await mid(p, sel); if (!c) throw new Error('見つかりません: ' + sel); await p.mouse.click(c[0], c[1], o); await sleep(200); };
  const tap = async (p, text) => { const c = await at(p, text); if (!c) throw new Error('シェイプがありません: ' + text); await p.mouse.click(c[0], c[1]); await sleep(300); };
  const hintOf = p => J(p, () => { const h = document.getElementById('hint'); return h.style.display === 'none' ? '' : h.textContent; });
  const nodeOf = (p, text) => J(p, t => { const n = S.nodes.find(x => x.text === t); return n && { x: n.x, y: n.y, w: n.w, h: n.h, fs: n.fontSize }; }, text);
  const type = async (p, sel, text, end) => { await press(p, sel, { count: 3 }); await key(p, 'a', 'Control'); await p.keyboard.type(text); if (end) await key(p, end); await sleep(300); };
  const focusId = p => J(p, () => document.activeElement && (document.activeElement.id || document.activeElement.tagName));
  const print = async p => { await J(p, async () => { const o = window.open; window.open = () => ({ document: { open() {}, write() {}, close() {} }, focus() {}, print() {} }); try { hint(''); await expPDF(); } finally { window.open = o; } }); return hintOf(p); };
  const plan = p => J(p, () => { const q = printPagePlan(100); return { scale: q.scale, rows: q.rows, cols: q.cols.starts.length, pages: q.pages, note: q.fitNote, tail: printPlanTailEmpty(q), forced: q.forced + q.cols.forced }; });
  const fitSet = async (p, t, w, orient) => { await J(p, (t, w, o) => { openPrintSet(); document.getElementById('print-orient').value = o; onPrintPaperChange(); for (const [id, v] of [['print-fit-tall', t], ['print-fit-wide', w]]) { const i = document.getElementById(id); i.value = v == null ? '' : v; i.dispatchEvent(new Event('input', { bubbles: true })); } }, t, w, orient || 'portrait'); await sleep(200); };

  // ── C-1・C-6: 印刷のページ数の指定 ──
  group('監査の修正8: ページ数指定の余白だけのページ', async (p, ck) => {
    // 全体を囲むグループ枠＝分けられない図。縦 2 を指定
    await setup(p, 'flowchart', [node('a', 'rect', '申請', 100, 120), node('b', 'rect', '承認', 700, 400), node('g', 'group_box', '全体', 60, 60, { w: 800, h: 460 })]);
    await fitSet(p, 2, null); let q = await plan(p);
    ck('分けられない図に縦のページ数を指定した時、余白だけのページができる倍率にしない（最後の行・列に中身がある）', q.tail === false && q.forced === 0 && q.rows <= 2, q);
    ck('下げた倍率で 1 ページに収まる（改修の前は 105%・3 ページ）', q.scale <= 100 && q.pages === 1, q);
    ck('下げた理由を、読み出しの元になる案内に出す', /倍率を\d+%にしました（\d+%では、図の右の余白だけのページができるため。実際は縦1×横1ページ）/.test(q.note), q.note);
    ck('読み出しは、下げた後の倍率とページ数', await J(p, () => document.getElementById('pdf-scale-eff').textContent) === '→ ' + q.scale + '%・1 ページ', await J(p, () => document.getElementById('pdf-scale-eff').textContent));
    let h = await print(p); ck('印刷の後の案内にも、理由が出る', /余白だけのページができるため/.test(h), h);
    ck('倍率の欄の値は書き換えない', await J(p, () => document.getElementById('pdf-scale').value) === '100');
    await fitSet(p, null, null); q = await plan(p); ck('指定を消すと、指定が無い時の計画に戻る（案内なし）', q.note == null && q.pages === 1, q);
    // 分けられる図は変えない
    await setup(p, 'flowchart', [node('a', 'rect', '申請', 100, 120), node('b', 'rect', '承認', 100, 1400), link('a', 'b')]); await fitSet(p, 2, null); q = await plan(p);
    ck('分けられる図（今、余白だけのページができない図）の倍率・ページ数・案内は変わらない', q.scale === 43 && q.pages === 2 && q.note === '縦2×横－ページに合わせて倍率を43%にしました', q);
    await fitSet(p, null, null);
    // C-6: 文字が小さい時の知らせ
    await setup(p, 'flowchart', [node('a', 'rect', '申請', 100, 120), node('b', 'rect', '承認', 5200, 400), node('g', 'group_box', '全体', 60, 60, { w: 5400, h: 460 })]);
    h = await print(p); ck('ページ数の指定が無い時の知らせは、これまでどおり「ページ数を指定すると、分けて印刷できます」', /^文字が小さくなります（用紙の上で約 [\d.]+mm）。ページ数を指定すると、分けて印刷できます ／ /.test(h), h);
    await fitSet(p, 1, null); h = await print(p);
    ck('ページ数を指定している時は、後半を「用紙を大きくするか、ページ数を増やしてください」にする（先頭の文は同じ）', /^文字が小さくなります（用紙の上で約 [\d.]+mm）。用紙を大きくするか、ページ数を増やしてください ／ /.test(h) && !/ページ数を指定すると/.test(h), h);
    await fitSet(p, null, null);
  });

  // ── C-2・C-3: 書式の位置と大きさの欄 ──
  group('監査の修正8: 書式の位置の欄', async (p, ck) => {
    await setup(p, 'swimlane', FLOW.concat([node('d', 'doc', '申請書', 300, 130)]), ['総務課', '経理課']); await J(p, () => uiDock('fmt')); await sleep(150);
    const total = await J(p, () => S.lanes.reduce((a, l) => a + l.w, 0)); await tap(p, '申請'); const n0 = await nodeOf(p, '申請'), hi0 = (await st(p)).hi;
    await type(p, '#fmt-x', '9000', 'Enter'); let n = await nodeOf(p, '申請'), h = await hintOf(p);
    ck('横位置に大きな値を入れると、レーンの中で動かせる範囲（レーンの幅の合計 − シェイプの幅）で止める', n.x === total - n.w, [n, total]);
    ck('止めた時は知らせる', h.startsWith('指定できる最大の値（' + (total - n.w) + '）にしました'), h);
    ck('Enter で確定した後は、フォーカスが欄から外れる（欄の数字は図と同じ）', await focusId(p) !== 'fmt-x' && await J(p, () => document.getElementById('fmt-x').value) === String(n.x), await focusId(p));
    await key(p, 'z', 'Control'); await sleep(250); n = await nodeOf(p, '申請');
    ck('その直後の Ctrl+Z 1 回で、シェイプが元の位置に戻る（欄の数字も戻る）', n.x === n0.x && (await st(p)).hi === hi0 && ['', String(Math.round(n0.x))].includes(await J(p, () => document.getElementById('fmt-x').value)), [n, n0, await st(p), await J(p, () => document.getElementById('fmt-x').value)]);
    await tap(p, '申請');
    await press(p, '#fmt-x'); await key(p, 'Tab'); ck('Tab で次の欄（縦位置）へ進める', await focusId(p) === 'fmt-y', await focusId(p));
    await type(p, '#fmt-x', '120', 'Enter'); n = await nodeOf(p, '申請'); ck('範囲の中の値は、そのまま入る', n.x === 120, n);
    await type(p, '#fmt-y', '30000', 'Enter'); n = await nodeOf(p, '申請'); ck('レーンの伸びる向き（縦位置）の上限は、これまでどおり 20000', n.y === 20000, n);
    await key(p, 'z', 'Control'); await key(p, 'z', 'Control'); await sleep(200);
    // 書類は対象外
    await tap(p, '申請書'); await type(p, '#fmt-x', '9000', 'Enter'); n = await nodeOf(p, '申請書');
    ck('書類は、これまでどおりレーンの外の位置も指定できる', n.x === 9000, n); await key(p, 'z', 'Control'); await sleep(200);
    // 命令は変えない
    const r = await J(p, async () => { const n = S.nodes.find(x => x.text === '承認'), r = await MDM.run('ops.apply', { ops: [{ op: 'node.update', id: n.id, x: 9000 }] }); return [r.ok, S.nodes.find(x => x.text === '承認').x]; });
    ck('命令 ops.apply の横位置は、これまでどおり止めない', r[0] === true && r[1] === 9000, r); await key(p, 'z', 'Control'); await sleep(200);
    // 文字の入力欄の中の Ctrl+Z は、これまでどおり欄の取り消し
    await tap(p, '申請'); await press(p, '#fmt-x', { count: 3 }); await p.keyboard.type('77'); const hi1 = (await st(p)).hi; await key(p, 'z', 'Control'); await sleep(150);
    ck('数の入力欄の中の Ctrl+Z は、これまでどおり図を戻さない', (await st(p)).hi === hi1 && await focusId(p) === 'fmt-x', [await st(p), hi1]);
    await key(p, 'Escape'); await J(p, () => document.activeElement.blur()); await sleep(200);
    // 横向き
    await setup(p, 'swimlane', FLOW, ['総務課', '経理課']); await J(p, () => { toggleOrientation(); uiDock('fmt'); }); await sleep(200); await tap(p, '申請');
    await type(p, '#fmt-y', '9000', 'Enter'); n = await nodeOf(p, '申請'); const tot2 = await J(p, () => S.lanes.reduce((a, l) => a + l.w, 0));
    ck('横向きの時は、縦位置をレーンの高さの合計で止める', n.y === tot2 - n.h, [n, tot2]);
    // レーンの無い図種
    await setup(p, 'flowchart', [node('a', 'rect', '申請', 100, 120)]); await J(p, () => uiDock('fmt')); await tap(p, '申請'); await type(p, '#fmt-x', '9000', 'Enter'); n = await nodeOf(p, '申請');
    ck('レーンの無い図種は、これまでどおり（9000 がそのまま入る）', n.x === 9000, n);
  });

  group('監査の修正8: チェック欄の後の Ctrl+Z', async (p, ck) => {
    await setup(p, 'gantt'); await J(p, () => uiPane('gantt', true)); await sleep(200);
    const hol = p => J(p, () => [JSON.stringify(S.gantt.holidays || S.gantt.hol || null), document.getElementById('gantt-hol-sat').checked, S.hi]);
    const h0 = await hol(p); await press(p, '#gantt-hol-sat'); const h1 = await hol(p);
    ck('試験の前提: 「土曜」のチェック欄を押すと、図が変わり、フォーカスがチェック欄に残る', h1[1] !== h0[1] && h1[2] === h0[2] + 1 && await focusId(p) === 'gantt-hol-sat', [h0, h1, await focusId(p)]);
    await key(p, 'z', 'Control'); await sleep(250); let h2 = await hol(p);
    ck('チェック欄の直後の Ctrl+Z で、図が元に戻る（チェックも戻る）', h2[0] === h0[0] && h2[1] === h0[1] && h2[2] === h0[2], [h0, h2]);
    await J(p, () => document.getElementById('gantt-hol-sat').focus()); await key(p, 'y', 'Control'); await sleep(250); h2 = await hol(p);
    ck('チェック欄にフォーカスがある時の Ctrl+Y で、やり直せる', h2[1] === h1[1] && h2[2] === h1[2], [h1, h2]);
    const m0 = await J(p, () => S.mode); await key(p, 'c'); ck('チェック欄にフォーカスがある時のほかのキー（c）は、これまでどおり図へ渡さない', await J(p, () => S.mode) === m0);
    await key(p, 'z', 'Control'); await sleep(200);
    const s0 = await J(p, () => [S.gantt.scale, S.hi]); await p.select('#gantt-scale-sb', 'week'); await sleep(250); const s1 = await J(p, () => [S.gantt.scale, S.hi]);
    await J(p, () => document.getElementById('gantt-scale-sb').focus()); await key(p, 'z', 'Control'); await sleep(250); const s2 = await J(p, () => [S.gantt.scale, S.hi]);
    ck('目盛りの選択欄の直後の Ctrl+Z でも、元に戻る', s1[0] === 'week' && s2[0] === s0[0], [s0, s1, s2]);
  });

  // ── C-4: Excel 出力の後の案内 ──
  group('監査の修正8: Excel 出力の後の案内', async (p, ck) => {
    await setup(p, 'gantt'); await J(p, async () => { const d = k => { const t = new Date(S.gantt.startDate + 'T00:00:00'); t.setDate(t.getDate() + k); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
      const r = await MDM.run('ops.apply', { ops: [{ op: 'node.add', type: 'gantt_task', text: '設計', props: { startDate: d(2), endDate: d(6) } }] }); if (!r.ok) throw new Error(r.error);
      window._dls = []; const a = HTMLAnchorElement.prototype.click; window._aclick = a; HTMLAnchorElement.prototype.click = function () { window._dls.push(this.download); }; });
    await J(p, () => { uiMenu && 0; }); await J(p, async () => { await expExcel(); }); await sleep(300); let h = await hintOf(p);
    ck('Excel 出力が終わると、案内が「Excel を出力しました（ファイル名）」に変わる', /^Excel を出力しました（.+\.xlsx）$/.test(h) && h === 'Excel を出力しました（' + await J(p, () => window._dls.join()) + '）', [h, await J(p, () => window._dls)]);
    await J(p, () => { const i = document.getElementById('diagram-name'); i.value = '倉庫の改修'; onDiagramNameInput(i.value); }); await J(p, async () => { await expExcel(); }); await sleep(300); h = await hintOf(p);
    ck('図の名称がある時は、そのファイル名を出す', h === 'Excel を出力しました（倉庫の改修.xlsx）', h);
    await J(p, () => { HTMLAnchorElement.prototype.click = window._aclick; });
  });

  // ── C-5: 縦横の往復 ──
  group('監査の修正8: 縦横の往復', async (p, ck) => {
    const make = async () => { await setup(p, 'swimlane', [node('a', 'rect', '申請', 50, 130), node('b', 'rect', '承認', 50, 270), node('c', 'rect', '支払', 270, 270), link('a', 'b'), link('b', 'c'),
      node('g1', 'group_box', '受付', 38, 90, { w: 144, h: 110 }), node('g2', 'group_box', '全体', 26, 70, { w: 394, h: 290 })], ['総務課', '経理課', '営業課']); await J(p, () => { uiPane('design', true); }); await sleep(200); };
    const geo = p => J(p, () => JSON.stringify({ o: S.orientation, l: S.lanes.map(l => l.w), n: S.nodes.map(n => [n.text, Math.round(n.x), Math.round(n.y), Math.round(n.w), Math.round(n.h)]) }));
    await make(); const g0 = await geo(p), hi0 = (await st(p)).hi;
    await press(p, '#btn-orient'); const g1 = await geo(p); await press(p, '#btn-orient'); const g2 = await geo(p);
    ck('試験の前提: ［縦／横の切替］で横向きになる', JSON.parse(g1).o === 'horizontal', g1);
    ck('間に変更を入れずに往復すると、切り替える前の図（レーンの幅・シェイプの位置・グループ枠）に戻る', g2 === g0, [g0, g2]);
    ck('履歴は 1 回の切り替えで 1 件', (await st(p)).hi === hi0 + 2, await st(p));
    await press(p, '#btn-orient'); ck('もう一度切り替えると、1 回目と同じ横向きの図になる', await geo(p) === g1, await geo(p));
    await key(p, 'z', 'Control'); await sleep(200); ck('Ctrl+Z 1 回で、1 つ前の向きに戻る', await geo(p) === g0 && (await st(p)).hi === hi0 + 2, await geo(p));
    await key(p, 'z', 'Control'); await key(p, 'z', 'Control'); await sleep(200); ck('Ctrl+Z を続けると、最初の図に戻る', await geo(p) === g0 && (await st(p)).hi === hi0, await st(p));
    // 間に変更がある時は、これまでの計算
    const calc = await (async () => { await make(); await J(p, () => { toggleOrientationCalc(); snap(); render(); S.nodes.find(n => n.text === '支払').text = '支払い'; snap(); render(); toggleOrientationCalc(); snap(); render(); }); return geo(p); })();
    await make(); await press(p, '#btn-orient'); await J(p, () => { S.nodes.find(n => n.text === '支払').text = '支払い'; snap(); render(); }); await press(p, '#btn-orient');
    ck('間に変更がある時は、これまでの計算のまま（切り替える前の図に戻さない）', await geo(p) === calc && JSON.parse(await geo(p)).n.some(x => x[0] === '支払い'), [await geo(p), calc]);
    // 命令でも同じ
    await make(); const r = await J(p, async () => { const a = await MDM.run('doc.set', { orientation: 'horizontal' }), b = await MDM.run('doc.set', { orientation: 'vertical' }); return [a.ok, b.ok]; });
    ck('命令 doc.set で往復した時も、切り替える前の図に戻る', r[0] && r[1] && await geo(p) === g0 && (await st(p)).hi === hi0 + 2, [r, await geo(p), await st(p)]);
    // グループ枠の無い図は、これまでどおり
    await setup(p, 'swimlane', FLOW); const f0 = await geo(p); await J(p, () => uiPane('design', true)); await press(p, '#btn-orient'); await press(p, '#btn-orient');
    ck('グループ枠の無い図の往復は、これまでどおり同じ図に戻る', await geo(p) === f0);
  });

  // ── C-9: レーンの幅の欄の上限 ──
  group('監査の修正8: レーンの幅の上限', async (p, ck) => {
    await setup(p, 'swimlane', FLOW, ['総務課', '経理課']); await J(p, () => uiPane('lane', true)); await sleep(150); const hi0 = (await st(p)).hi;
    await type(p, '#lane-list .lr:nth-child(1) .lw', '99999', 'Enter'); let w = await J(p, () => [S.lanes[0].w, document.querySelector('#lane-list .lw').value]), h = await hintOf(p);
    ck('レーンの幅の欄に大きな値を入れると、5000 で止めて知らせる（欄の数字も 5000）', w[0] === 5000 && w[1] === '5000' && h.startsWith('指定できる最大の値（5000）にしました'), [w, h]);
    ck('履歴は 1 回（Ctrl+Z で戻せる）', (await st(p)).hi === hi0 + 1); await J(p, () => document.activeElement.blur()); await key(p, 'z', 'Control'); await sleep(200);
    ck('Ctrl+Z で、元の幅に戻る', await J(p, () => S.lanes[0].w) === 220, await J(p, () => S.lanes[0].w));
    await type(p, '#lane-list .lr:nth-child(1) .lw', '300', 'Enter'); h = await hintOf(p);
    ck('範囲の中の値は、これまでどおり（文も同じ）', await J(p, () => S.lanes[0].w) === 300 && h === 'レーン「総務課」の幅を 300px にしました（Ctrl+Z で戻せます）', h);
    // 今ある図の 5000 を超える幅は、開いた時に変えない
    await J(p, () => { S.lanes[1].w = 6000; snap(); render(); lanePanel(); }); await sleep(150);
    ck('5000 を超える幅のレーン（境界のドラッグなどで作った図）は、欄を触らなければ変えない', await J(p, () => [S.lanes[1].w, document.querySelectorAll('#lane-list .lw')[1].value].join()) === '6000,6000');
  });

  // ── C-10: 入力の誤りの知らせ ──
  group('監査の修正8: 入力の誤りの知らせ', async (p, ck) => {
    // 1 対策一覧の期限
    await setup(p, 'mindmap'); await J(p, async () => { const r = await MDM.run('ops.apply', { ops: [{ op: 'node.add', type: 'mind_action', text: '見積を取る', parent: S.nodes[0].id }] }); if (!r.ok) throw new Error(r.error); uiDock('task'); }); await sleep(300);
    const due = () => J(p, () => { const x = [...document.querySelectorAll('[data-k]')].find(z => z.dataset.k.startsWith('due:')); return x ? x.dataset.k : null; });
    ck('試験の前提: 対策一覧に期限の欄がある', !!(await due()), await due());
    const setDue = async v => { await J(p, v => { const x = [...document.querySelectorAll('[data-k]')].find(z => z.dataset.k.startsWith('due:')); x.focus(); x.value = v; x.dispatchEvent(new Event('change', { bubbles: true })); }, v); await sleep(350); return [await hintOf(p), await J(p, () => (S.nodes.find(n => n.type === 'mind_action').task || {}).due || '')]; };
    let r = await setDue('1800-01-01');
    ck('期限に 1800 年の日付を入れると、画面の言葉で知らせる（命令の名前「ops[0]」を出さない・値は入らない）', r[0] === '期限は、1900 年以降の日付を入力してください' && r[1] === '', r);
    r = await setDue('2027-03-31'); ck('正しい日付は、これまでどおり入る', r[1] === '2027-03-31', r);
    const cmd = await J(p, async () => { const n = S.nodes.find(n => n.type === 'mind_action'); const r = await MDM.run('ops.apply', { ops: [{ op: 'node.update', id: n.id, props: { task: { due: '1800-01-01' } } }] }); return r.error || ''; });
    ck('命令の誤りの文は変えない', /期限は YYYY-MM-DD の形で指定してください: 1800-01-01/.test(cmd), cmd);
    // 3 工程表の日付
    await setup(p, 'gantt'); const m = await J(p, () => ganttRangeMsg('2026-05-10', '2026-05-01'));
    ck('完了日が開始日より前の時の文は、どちらの欄を変えた時にも当てはまる（後ろへ移す時の案内は残す）', m === '完了日が開始日より前です。日付を修正してください（期間を後ろへ移す時は、完了日を先に変更）', m);
    ck('年の範囲の文は、これまでどおり', await J(p, () => ganttRangeMsg('1800-01-01', '2026-05-01')) === '日付の年は 1900〜2100 の範囲で入力してください');
    // 4 文字サイズの欄の全角の数字
    await setup(p, 'swimlane', FLOW); await J(p, () => uiDock('fmt')); await tap(p, '申請');
    await press(p, '#font-size-input', { count: 3 }); await key(p, 'a', 'Control'); await J(p, () => document.execCommand('insertText', false, '１４')); await key(p, 'Enter'); await sleep(300);
    ck('文字サイズの欄は、全角の数字（１４）を半角として受け取る', (await nodeOf(p, '申請')).fs === 14, [await nodeOf(p, '申請'), await hintOf(p)]);
    await press(p, '#font-size-input', { count: 3 }); await key(p, 'a', 'Control'); await p.keyboard.type('99'); await key(p, 'Enter'); await sleep(300);
    ck('範囲の外の値の知らせは、これまでどおり', /^文字サイズは 6〜48 で指定してください/.test(await hintOf(p)), await hintOf(p));
    // 2 工程一覧表の作業時間
    await J(p, () => openStepSheet()); await sleep(400);
    const cell = () => J(p, () => { const x = document.querySelector('#sheet-body input[data-f="min"]'); if (!x) return null; const r = x.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    const c = await cell(); ck('試験の前提: 工程一覧表に作業時間の欄がある', !!c, c);
    for (const v of ['-5', 'abc', '99999999']) { await p.mouse.click(c[0], c[1]); await key(p, 'a', 'Control'); await p.keyboard.type(v); await key(p, 'Enter'); await sleep(300);
      const h = await J(p, () => { const t = document.getElementById('toast'); return t.style.display === 'none' ? '' : t.textContent; }), val = await J(p, () => (S.nodes.find(n => n.text === '申請').info || {}).min);
      ck('工程一覧表の作業時間に「' + v + '」を入れると、知らせる（値は入らない）', h.includes('作業時間には、0 以上の数値を入力してください') && val == null, [h, val]); }
    await p.mouse.click(c[0], c[1]); await key(p, 'a', 'Control'); await J(p, () => document.execCommand('insertText', false, '１２')); await key(p, 'Enter'); await sleep(300);
    ck('全角の数字（１２）は、これまでどおり半角として受け取る', await J(p, () => (S.nodes.find(n => n.text === '申請').info || {}).min) === 12);
  });

  // ── C-11: Mermaid の括弧の閉じ忘れ ──
  group('監査の修正8: Mermaid の括弧の閉じ忘れ', async (p, ck) => {
    await setup(p, 'flowchart'); await J(p, () => { uiPane('file', true); document.getElementById('t2d-input').value = ''; }); await press(p, '#sidebar .sbtn[onclick="openText2Diagram()"]'); await sleep(200);
    ck('試験の前提: フローチャートでテキスト作図を開くと、Mermaid フローチャートの記法', await J(p, () => document.getElementById('t2d-format').value) === 'mermaid-flowchart');
    await press(p, '#t2d-input'); await p.keyboard.type('flowchart TD\nA[受付] --> B[確認]\nB --> C[承認 --> D[発注]\nD ==> E[納品]'); await key(p, 'Enter', 'Control'); await sleep(600);
    const toastOf = () => J(p, () => { const t = document.getElementById('toast'); return t.style.display === 'none' ? '' : t.textContent; }); const msg = await toastOf() + '｜' + await hintOf(p), names = await J(p, () => S.nodes.map(n => n.text).join('｜'));
    ck('括弧の閉じ忘れがある行を、警告で知らせる', /解釈できない記述の可能性（括弧の閉じ忘れなど）: C\[承認 --> D\[発注\]/.test(msg) && /警告1件/.test(msg), msg);
    ck('図は、これまでどおり作る', names === '受付｜確認｜承認 --> D[発注｜D｜納品', names);
    await J(p, () => closeText2Diagram());
    const w = t => J(p, t => parseMermaidFlowchart(t).warnings, t);
    ck('正しい記法では、警告を出さない', (await w('flowchart TD\nA[受付] --> B{確認?}\nB -->|はい| C([完了])\nB -->|いいえ| D[[入力]]\nD --> E[(台帳)]')).length === 0, await w('flowchart TD\nA[受付] --> B{確認?}\nB -->|はい| C([完了])\nB -->|いいえ| D[[入力]]\nD --> E[(台帳)]'));
    ck('名称の中の対になった括弧には、警告を出さない', (await w('flowchart TD\nA[申請(本人)] --> B[承認[部長]]')).length === 0, await w('flowchart TD\nA[申請(本人)] --> B[承認[部長]]'));
    ck('引用符で囲んだ名称には、警告を出さない', (await w('flowchart TD\nA["A --> B の確認"] --> B["(仮"]')).length === 0, await w('flowchart TD\nA["A --> B の確認"] --> B["(仮"]'));
    ck('対にならない括弧が名称にある時は、警告を出す', (await w('flowchart TD\nA[申請(本人] --> B[承認]')).length === 1, await w('flowchart TD\nA[申請(本人] --> B[承認]'));
    const r = await J(p, async () => { const r = await MDM.run('import.text', { format: 'mermaid-flowchart', text: 'flowchart TD\nB --> C[承認 --> D[発注]', force: true }); return r; });
    ck('命令 import.text の warnings にも、同じ文が入る', r.ok && JSON.stringify(r).includes('解釈できない記述の可能性'), JSON.stringify(r).slice(0, 300));
  });

  // ── X-1: キー c・v での切り替え ──
  group('監査の修正8: キーでのモードの切り替え', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await key(p, 'c'); let h = await hintOf(p);
    ck('キー c で接続モードに入ると、案内に、キーで切り替わったことと戻り方を出す', await J(p, () => S.mode) === 'connect' && /接続元のシェイプをクリック/.test(h) && / ／ C キーで接続モードに切り替えました（Esc か V キーで選択モードへ）$/.test(h), h);
    await key(p, 'Escape'); await sleep(150); ck('Esc で選択モードに戻る', await J(p, () => S.mode) === 'select');
    await key(p, 'c'); await key(p, 'v'); h = await hintOf(p);
    ck('キー v で選択モードに戻り、案内にそのことを出す', await J(p, () => S.mode) === 'select' && / ／ V キーで選択モードに切り替えました$/.test(h), h);
    await press(p, '#btn-connect'); h = await hintOf(p); ck('ボタンで切り替えた時の案内は、これまでどおり（キーの文を足さない）', !/キーで/.test(h) && /Esc で接続を終了/.test(h), h);
    await key(p, 'Escape'); await sleep(100);
    await tap(p, '申請'); await J(p, () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, repeat: true }))); await sleep(100);
    ck('キーの押しっぱなし（繰り返し）では、切り替えない（選択も残る）', await J(p, () => S.mode) === 'select' && (await st(p)).sel === 1, [await J(p, () => S.mode), await st(p)]);
    await setup(p, 'gantt'); await key(p, 'c'); h = await hintOf(p);
    ck('工程表のキー c（依存関係の接続）も残る', await J(p, () => S.mode) === 'connect' && /接続元タスクをクリック/.test(h) && /C キーで接続モードに切り替えました/.test(h), h);
    await key(p, 'v'); ck('工程表のキー v も残る', await J(p, () => S.mode) === 'select');
  });

  // ══ 第 4 回（監査役 D・データの安全）══
  const fs = require('fs'), os = require('os'), path = require('path'), { pathToFileURL } = require('url');
  const SECRET = ['株式会社みほん物流', '佐藤 一郎', '第二倉庫 改修工事', '着工前の近隣挨拶', '足場の組立', '人事部長（内示前）', '山田専務預かり'];
  const saved = p => J(p, () => buildSaveHtml('渡す図').html);
  const found = html => SECRET.filter(t => html.includes(t));
  // 前の図＝工程表（見出し欄・承認欄・タスク・情報欄）。画面の一覧（タスクの一覧）も作っておく
  const ganttWithSecrets = async p => { await setup(p, 'gantt'); await J(p, async () => { const d = k => { const t = new Date(S.gantt.startDate + 'T00:00:00'); t.setDate(t.getDate() + k); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
    const r = await MDM.run('ops.apply', { ops: [{ op: 'node.add', type: 'gantt_task', text: '着工前の近隣挨拶', props: { startDate: d(2), endDate: d(5), assignee: '山田専務預かり' } }, { op: 'node.add', type: 'gantt_task', text: '足場の組立', props: { startDate: d(6), endDate: d(9) } }] }); if (!r.ok) throw new Error(r.error);
    const h = S.gantt.header; h.title = '第二倉庫 改修工事'; h.rows[1].value = '株式会社みほん物流'; h.rows[4].value = '佐藤 一郎'; if (h.approval && h.approval.slots) h.approval.slots.forEach(s => { s.name = '佐藤 一郎'; });
    S.sel = []; snap(); render(); uiPane('gantt', true); markSaved(); }); await sleep(300); };
  const yes = async p => { await sleep(300); const c = await J(p, () => { const b = [...document.querySelectorAll('#save4-discard,button')].find(b => b.offsetParent && (b.id === 'save4-discard' || b.textContent.trim() === 'はい')); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); if (c) { await p.mouse.click(c[0], c[1]); await sleep(500); } };
  const menuTo = async (p, name) => { await press(p, '#dtype-label'); const c = await J(p, n => { const b = [...document.querySelectorAll('#dtype-menu .dm-item')].find(b => b.textContent.includes(n)); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, name); await p.mouse.click(c[0], c[1]); await yes(p); };

  group('監査の修正8: 前の図の文字を保存ファイルに残さない', async (p, ck) => {
    await ganttWithSecrets(p); const h0 = await saved(p);
    ck('試験の前提: 工程表の保存ファイルには、見出し欄・タスクの文字があり、画面にタスクの一覧がある', found(h0).length >= 5 && await J(p, () => document.querySelectorAll('#gantt-row-list .lr').length) >= 2, [found(h0), await J(p, () => document.querySelectorAll('#gantt-row-list .lr').length)]);
    // 手順ごとに、工程表 → 別の図種の図 → 保存したファイルの中で、前の図の文字を探す
    const routes = [
      ['図種のメニュー → フローチャート', 'flowchart', async () => { await menuTo(p, 'フローチャート'); }],
      ['図種のメニュー → 樹状図', 'orgchart', async () => { await menuTo(p, '樹状図'); }],
      ['新規作成 → スイムレーン図', 'swimlane', async () => { await J(p, () => { uiPane('file', true); }); await J(p, () => selectDiagramType('swimlane')); await yes(p); }],
      ['テンプレート（申請・承認フロー）', 'swimlane', async () => { await J(p, () => startTemplate('approval')); await yes(p); await sleep(500); }],
      ['別の図種になるテキスト作図（画面）', 'flowchart', async () => { await J(p, () => { document.getElementById('t2d-input').value = ''; openText2Diagram(); document.getElementById('t2d-format').value = 'mermaid-flowchart'; t2dFormatChanged(); }); await press(p, '#t2d-input'); await p.keyboard.type('flowchart TD\nA[受付] --> B[確認]'); await key(p, 'Enter', 'Control'); await yes(p); await sleep(400); }],
      ['別の図種になる命令 import.text', 'mindmap', async () => { const r = await J(p, () => MDM.run('import.text', { format: 'outline-mindmap', text: '新商品\n  価格', force: true })); if (!r.ok) throw new Error(r.error); }],
      ['命令 doc.new', 'er', async () => { const r = await J(p, () => MDM.run('doc.new', { type: 'er', force: true })); if (!r.ok) throw new Error(r.error); }],
    ];
    for (const [name, type, go] of routes) {
      await ganttWithSecrets(p); await go(); const t = await J(p, () => S.diagramType), html = await saved(p), hit = found(html);
      ck(name + ': 保存したファイルに、前の工程表の見出し欄・承認欄・タスクの文字が 1 つも無い', t === type && hit.length === 0 && html.length > 100000, [t, hit]);
      ck(name + ': 工程表の設定は既定値で、保存データの gantt の項目は残る', await J(p, () => JSON.stringify(S.gantt.header) === JSON.stringify(defaultGanttHeader()) && JSON.stringify(S.gantt.holidays) === JSON.stringify(defaultGantt().holidays)) && /"gantt":\{/.test(html) && await J(p, () => !isDirty() || S.nodes.length > 0), await J(p, () => JSON.stringify(S.gantt.header).slice(0, 200)));
      ck(name + ': Ctrl+Z で、前の工程表の設定が戻らない', await (async () => { for (let i = 0; i < 5; i++) await key(p, 'z', 'Control'); await sleep(150); return J(p, () => !JSON.stringify(S.gantt).includes('みほん')); })());
    }
    // 工程表 → 新しい工程表
    await ganttWithSecrets(p); await J(p, () => MDM.run('doc.new', { type: 'gantt', force: true })); ck('新しい工程表にも、前の工程表の見出し欄・タスクを持ち越さない', found(await saved(p)).length === 0 && await J(p, () => S.diagramType) === 'gantt', found(await saved(p)));
    // 前の図＝スイムレーン図（レーン名）
    await setup(p, 'swimlane', [node('a', 'rect', '足場の組立', 60, 120)], ['人事部長（内示前）', '株式会社みほん物流']); await J(p, () => { uiPane('lane', true); markSaved(); }); await sleep(200);
    ck('試験の前提: スイムレーン図のレーンの一覧に、レーン名がある', await J(p, () => [...document.querySelectorAll('#lane-list .lname')].map(i => i.value).join()) === '人事部長（内示前）,株式会社みほん物流');
    await menuTo(p, 'フローチャート'); let html = await saved(p);
    ck('スイムレーン図 → フローチャート: 保存したファイルに、前の図のレーン名・シェイプの文字が 1 つも無い', await J(p, () => S.diagramType) === 'flowchart' && found(html).length === 0, found(html));
    ck('レーンを使わない図種では、画面のレーンの一覧も空にする', await J(p, () => document.getElementById('lane-list').children.length) === 0);
    // 検索の欄・テキスト作図の欄に残した文字
    await setup(p, 'swimlane', [node('a', 'rect', '足場の組立', 60, 120)], ['人事部長（内示前）']); await key(p, 'f', 'Control'); await sleep(200); await p.click('#search-input', { count: 3 }); await p.keyboard.type('佐藤 一郎'); await J(p, () => { closeSearch(); openText2Diagram(); }); await press(p, '#t2d-input'); await p.keyboard.type('山田専務預かり'); await J(p, () => closeText2Diagram());
    await J(p, () => MDM.run('doc.new', { type: 'flowchart', force: true })); html = await saved(p);
    ck('検索の欄・テキスト作図の欄に残した文字も、次の図の保存ファイルに入らない', found(html).length === 0, found(html));
    // 同じ図を保存した時: 図のデータには入り、画面の部品（一覧）には入らない
    await setup(p, 'swimlane', [node('a', 'rect', '足場の組立', 60, 120)], ['人事部長（内示前）', '経理課']); await J(p, () => uiPane('lane', true)); html = await saved(p);
    const TAG = '<script id="swimlane-state">', a = html.lastIndexOf(TAG), e = html.indexOf('</scr' + 'ipt>', a), outside = html.slice(0, a) + html.slice(e);
    ck('開いている図のレーン名は、図のデータにだけ入る（画面の一覧の写しには入れない）', html.slice(a, e).includes('人事部長（内示前）') && /id="lane-list"[^>]*><\/div>/.test(outside) && /id="gantt-row-list"[^>]*><\/div>/.test(outside), [(outside.match(/id="lane-list"[^>]*>.{0,80}/) || [''])[0], (outside.match(/id="gantt-row-list"[^>]*>.{0,80}/) || [''])[0]]);
    ck('保存の後も、画面のレーンの一覧は残る', await J(p, () => document.querySelectorAll('#lane-list .lname').length) === 2);
    // 保存したファイルを直接開く（一覧が作り直される）
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdm-audit8-')), f1 = path.join(dir, 'swim.html'), f2 = path.join(dir, 'gantt.html'); fs.writeFileSync(f1, html);
    await ganttWithSecrets(p); fs.writeFileSync(f2, await saved(p));
    const openFile = async (f, fn) => { const q = await p.browser().newPage(); try { await q.goto(pathToFileURL(f).href); await q.waitForFunction(() => window.MDM && typeof S === 'object' && S.hist && S.hist.length > 0, { timeout: 20000 }); await sleep(600); return await q.evaluate(fn); } finally { await q.close(); } };
    const o1 = await openFile(f1, () => ({ lanes: [...document.querySelectorAll('#lane-list .lname')].map(i => i.value).join(), dirty: isDirty(), n: S.nodes.length }));
    ck('保存したスイムレーン図を直接開くと、レーンの一覧が作り直される（未保存にならない）', o1.lanes === '人事部長（内示前）,経理課' && o1.dirty === false && o1.n === 1, o1);
    const o2 = await openFile(f2, () => ({ rows: document.querySelectorAll('#gantt-row-list .lr').length, title: S.gantt.header.title, who: S.gantt.header.rows[1].value, dirty: isDirty() }));
    ck('保存した工程表を直接開くと、タスクの一覧が作り直され、見出し欄はそのまま', o2.rows >= 2 && o2.title === '第二倉庫 改修工事' && o2.who === '株式会社みほん物流' && o2.dirty === false, o2);
    // ［ファイルを開く］と同じ読み込み
    await setup(p, 'flowchart'); const r1 = await J(p, h => { importStateFromHtml(h, true); return { lanes: [...document.querySelectorAll('#lane-list .lname')].map(i => i.value).join(), dirty: isDirty() }; }, html);
    ck('保存したスイムレーン図を読み込むと、レーンの一覧が作り直される', r1.lanes === '人事部長（内示前）,経理課' && r1.dirty === false, r1);
    const r2 = await J(p, h => { importStateFromHtml(h, true); return { rows: document.querySelectorAll('#gantt-row-list .lr').length, title: S.gantt.header.title, dirty: isDirty() }; }, fs.readFileSync(f2, 'utf8'));
    ck('保存した工程表を読み込むと、タスクの一覧と見出し欄がそのまま戻る', r2.rows >= 2 && r2.title === '第二倉庫 改修工事' && r2.dirty === false, r2);
    // 既に保存したファイル（ガントチャートでない図のデータに、前の工程表の見出し欄が入っている）
    const leaked = await J(p, () => { const st = JSON.parse(JSON.stringify(docState())); return st; });
    const r3 = await J(p, () => { const g = JSON.parse(JSON.stringify(S.gantt)); const st = { diagramType: 'flowchart', orientation: 'vertical', lanes: [], nodes: [{ id: 'e1', type: 'rect', x: 100, y: 100, w: 120, h: 37, text: '受付' }], edges: [], uid: 5, gantt: g }; importState(st, true); return { type: S.diagramType, title: S.gantt.header.title, dirty: isDirty(), n: S.nodes.length }; });
    html = await saved(p);
    ck('ガントチャートでない図のファイルに入っていた前の工程表の見出し欄は、読み込まない（保存し直すと消える）', r3.type === 'flowchart' && r3.title === '' && r3.n === 1 && found(html).length === 0 && !!leaked, [r3, found(html)]);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  // ── D-3: 代わりの読み込みの後の上書き先 ──
  group('監査の修正8: 代わりの読み込みの後の上書き先', async (p, ck) => {
    await setup(p, 'flowchart', [node('a', 'rect', '読み込む図', 100, 120)]); const html = await J(p, () => { const i = document.getElementById('diagram-name'); i.value = '読み込む図'; onDiagramNameInput(i.value); return buildSaveHtml('B').html; });
    await setup(p, 'swimlane', FLOW); await J(p, () => { fileHandle = { name: 'A.html', kind: 'file' }; fileHandleTried = false; markSaved(); });
    await J(p, h => new Promise(ok => { importFromFile({ target: { files: [new File([h], 'B.html', { type: 'text/html' })], value: '' } }); setTimeout(ok, 800); }), html);
    const r = await J(p, () => ({ type: S.diagramType, text: S.nodes[0] && S.nodes[0].text, fh: fileHandle, tried: fileHandleTried, name: S_diagramName, known: saveKnown != null, docId: !!S.docId }));
    ck('試験の前提: 代わりの読み込み（入力欄のファイル）で、図を読み込める', r.type === 'flowchart' && r.text === '読み込む図', r);
    ck('読み込んだ後は、前のファイルを上書き先にしない（次の Ctrl+S は保存画面）', r.fh === null && r.tried === true, r);
    ck('読み込んだ図の名称と、上書き保存の前の確認の基準は残す（docDetach は呼ばない）', r.name === 'B' && r.known === true, r);
  });

  // ── D-4: 同じ図種のテキスト作図の案内 ──
  group('監査の修正8: 同じ図種のテキスト作図の案内', async (p, ck) => {
    const make = async text => { await J(p, () => { document.getElementById('t2d-input').value = ''; uiPane('file', true); }); await press(p, '#sidebar .sbtn[onclick="openText2Diagram()"]'); await sleep(200); const warn = await J(p, () => { const w = document.getElementById('t2d-warn'); return w && w.offsetParent ? w.textContent : ''; }); await press(p, '#t2d-input'); await p.keyboard.type(text); await key(p, 'Enter', 'Control'); await sleep(500); return warn; };
    await setup(p, 'flowchart', [node('a', 'rect', '元の図の工程', 100, 120)]); const hi0 = (await st(p)).hi;
    const warn = await make('flowchart TD\nA[受付] --> B[確認]'); let h = await hintOf(p);
    ck('テキスト作図の窓に、今の図が置き換わることを表示する', /今の図は、入力した内容の図に置き換わります/.test(warn), warn);
    ck('同じ図種で図を置き換えた時は、案内の先頭で、元の図を置き換えたことと Ctrl+Z で戻せることを知らせる', h.startsWith('元の図は置き換えました（Ctrl+Z で戻せます） ／ 生成しました: シェイプ2 / 接続線1'), h);
    ck('確認の窓は出さない・履歴は 1 回', await J(p, () => !uiModalOpen()) && (await st(p)).hi === hi0 + 1, await st(p));
    await key(p, 'z', 'Control'); await sleep(200); ck('Ctrl+Z 1 回で、元の図に戻る', await J(p, () => S.nodes.map(n => n.text).join()) === '元の図の工程');
    await J(p, () => { fileHandle = { name: 'A.html', kind: 'file' }; }); await make('flowchart TD\nA[受付] --> B[確認]'); h = await hintOf(p);
    ck('ファイルを開いている時は、上書き保存でファイルも置き換わることを知らせる（保存先は切り離さない）', h.startsWith('元の図は置き換えました（Ctrl+Z で戻せます。上書き保存すると、開いているファイルもこの図に置き換わります） ／ 生成しました') && await J(p, () => fileHandle && fileHandle.name) === 'A.html', h);
    await J(p, () => { fileHandle = null; });
    await setup(p, 'swimlane'); await J(p, () => { document.getElementById('t2d-input').value = ''; openText2Diagram(); document.getElementById('t2d-format').value = 'mermaid-flowchart'; t2dFormatChanged(); }); await press(p, '#t2d-input'); await p.keyboard.type('flowchart TD\nA[受付] --> B[確認]'); await key(p, 'Enter', 'Control'); await yes(p); await sleep(300); h = await hintOf(p);
    ck('別の図種になる時の案内は、これまでどおり（Ctrl+Z で戻せないので、文を足さない）', await J(p, () => S.diagramType) === 'flowchart' && h.startsWith('生成しました: シェイプ2'), h);
    await setup(p, 'mindmap'); await J(p, () => uiPane('shape', true)); await press(p, '#btn-mind-outline'); await sleep(200);
    ck('［箇条書きから作り直す］から開いた窓にも、同じ表示がある', /今の図は、入力した内容の図に置き換わります/.test(await J(p, () => { const w = document.getElementById('t2d-warn'); return w.offsetParent ? w.textContent : ''; })));
    await J(p, () => closeText2Diagram());
  });

  // ── D-6: 同じ id と、行き先のない接続線 ──
  group('監査の修正8: 読み込みの時の id と接続線の確認', async (p, ck) => {
    await setup(p, 'flowchart');
    const bad = { diagramType: 'flowchart', orientation: 'vertical', lanes: [], uid: 3, appVer: await J(p, () => APP_VER), nodes: [{ id: 'e1', type: 'rect', x: 100, y: 100, w: 120, h: 37, text: '受付' }, { id: 'e2', type: 'rect', x: 100, y: 240, w: 120, h: 37, text: '確認' }, { id: 'e1', type: 'rect', x: 400, y: 380, w: 120, h: 37, text: '同じidの2つ目' }],
      edges: [{ id: 'e3', from: 'e1', to: 'e2', label: '' }, { id: 'e4', from: 'e2', to: 'e99', label: '' }, { id: 'e5', from: 'zz', to: 'e1', label: '' }] };
    const r = await J(p, st => { importState(st, true); return { ids: S.nodes.map(n => n.id), e: S.edges.map(e => e.from + '>' + e.to), uid: S.uid, dirty: isDirty() }; }, bad); let h = await hintOf(p);
    ck('同じ id のシェイプは、2 つ目に新しい id を振る（1 つ目と接続線はそのまま）', new Set(r.ids).size === 3 && r.ids[0] === 'e1' && r.ids[1] === 'e2' && !['e1', 'e2', 'e3', 'e4', 'e5'].includes(r.ids[2]), r);
    ck('行き先のない接続線は捨てる（行き先のある線は残す）', r.e.join() === 'e1>e2', r);
    ck('捨てた数・振り直した数を、案内に出す', /行き先のない接続線 2 本を取り除きました・同じ id のシェイプ・レーン 1 個に、新しい id を振りました/.test(h), h);
    await tap(p, '同じidの2つ目'); await key(p, 'Delete'); await sleep(250);
    ck('2 つ目を押して Delete を押すと、2 つ目だけが消える（改修の前は 2 つとも消えた）', await J(p, () => S.nodes.map(n => n.text).join()) === '受付,確認', await J(p, () => S.nodes.map(n => n.text)));
    await key(p, 'z', 'Control'); await sleep(200); const c = await at(p, '同じidの2つ目'), x0 = (await nodeOf(p, '受付')).x;
    await p.mouse.move(c[0], c[1]); await p.mouse.down(); await p.mouse.move(c[0] + 30, c[1] + 10, { steps: 4 }); await p.mouse.move(c[0] + 100, c[1] + 20, { steps: 5 }); await p.mouse.up(); await sleep(250);
    ck('2 つ目をドラッグしても、1 つ目は動かない', (await nodeOf(p, '受付')).x === x0 && (await nodeOf(p, '同じidの2つ目')).x > 400, [await nodeOf(p, '受付'), await nodeOf(p, '同じidの2つ目')]);
    // 同じ id のレーン
    const r2 = await J(p, () => { importState({ diagramType: 'swimlane', orientation: 'vertical', uid: 9, lanes: [{ id: 'e1', name: '総務課', w: 220, hd: '#dbeafe', bg: '#f8fafc' }, { id: 'e1', name: '経理課', w: 220, hd: '#dcfce7', bg: '#f8fafc' }], nodes: [{ id: 'e5', type: 'rect', x: 50, y: 120, w: 120, h: 37, text: '受付', lid: 'e1' }], edges: [] }, true); return { l: S.lanes.map(l => l.id), lid: S.nodes[0].lid, names: [...document.querySelectorAll('#lane-list .lname')].map(i => i.value).join() }; });
    ck('同じ id のレーンも、2 つ目に新しい id を振る（シェイプの所属は 1 つ目のまま）', r2.l[0] === 'e1' && r2.l[1] !== 'e1' && r2.lid === 'e1' && r2.names === '総務課,経理課', r2);
    // 正しいファイル
    await setup(p, 'swimlane', FLOW, ['総務課', '経理課']); const good = await J(p, () => JSON.parse(JSON.stringify(Object.assign({ uid: S.uid, appVer: APP_VER }, docState())))); const before = await J(p, () => JSON.stringify([S.nodes, S.edges, S.lanes, S.uid]));
    const r3 = await J(p, st => { importState(st, true); return JSON.stringify([S.nodes, S.edges, S.lanes, S.uid]); }, good); h = await hintOf(p);
    ck('正しいファイルの結果は変わらない（id・接続線・案内）', r3 === before && !/取り除きました|振りました/.test(h) && /^インポート完了/.test(h), h);
  });

  // ── D-7: Excel のファイル名 ──
  group('監査の修正8: Excel のファイル名', async (p, ck) => {
    await setup(p, 'gantt'); await J(p, async () => { const r = await MDM.run('ops.apply', { ops: [{ op: 'node.add', type: 'gantt_task', text: '設計', props: { startDate: S.gantt.startDate, endDate: S.gantt.startDate } }] }); if (!r.ok) throw new Error(r.error); window._dls = []; window._aclick = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { window._dls.push(this.download); }; });
    const xl = async name => { await J(p, async n => { const i = document.getElementById('diagram-name'); i.value = n; onDiagramNameInput(i.value); window._dls = []; await expExcel(); }, name); await sleep(300); return [await J(p, () => window._dls.join('｜')), await hintOf(p)]; };
    let r = await xl('A棟:改修/2027?');
    ck('工程表の Excel のファイル名は、使えない文字を _ に置き換える（PNG と同じ）', r[0] === 'A棟_改修_2027_.xlsx' && r[1] === 'Excel を出力しました（A棟_改修_2027_.xlsx）' && await J(p, () => exportFileBase()) === 'A棟_改修_2027_', r);
    r = await xl(''); ck('名称が空の時は、これまでどおり「工程表.xlsx」', r[0] === '工程表.xlsx', r);
    r = await xl('倉庫の改修'); ck('ふつうの名称は、これまでどおり', r[0] === '倉庫の改修.xlsx', r);
    await J(p, () => { HTMLAnchorElement.prototype.click = window._aclick; });
  });
};
