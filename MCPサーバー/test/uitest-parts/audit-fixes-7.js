// 全体監査（v9.2.6）の指摘の修正（v9.2.7）の画面の試験。uitest.js から読み込む
//   第 1 回（監査役 A）: A-1 接続モードの Esc・A-2 接続の途中の選択欄の Esc・A-3 シーケンス図の案内・A-5 機能検索の検索語・
//   A-7 レーンの外に置こうとした時の案内・A-8 押せない［発表表示］の理由
//   第 2 回（監査役 B）: B-1 工程表の複数のドラッグ・B-2 配置待ちの間の編集の確定・B-4 箇条書きからマインドマップ・B-5 接続の直後のラベル・
//   B-6 全置換の対象外の案内・B-7 レーン名の欄の全選択・B-8 機能検索（色・グループ化）
'use strict';

module.exports = function registerAuditFixGroups7({ group, setup, node, link, idOf, mid, at, key, st, J, sleep }) {
  const FLOW = [node('a', 'rect', '申請', 60, 120), node('b', 'rect', '承認', 60, 260), link('a', 'b')];
  const task = (ref, text, s, e) => node(ref, 'gantt_task', text, undefined, undefined, { props: { startDate: s, endDate: e } });
  const press = async (p, sel, o) => { const c = await mid(p, sel); if (!c) throw new Error('見つかりません: ' + sel); await p.mouse.click(c[0], c[1], o); await sleep(200); };
  const tap = async (p, text) => { const c = await at(p, text); if (!c) throw new Error('シェイプがありません: ' + text); await p.mouse.click(c[0], c[1]); await sleep(300); };
  const tapN = async (p, i) => { const c = await mid(p, '#g-nodes [data-nid="' + await J(p, i => S.nodes[i].id, i) + '"]'); await p.mouse.click(c[0], c[1]); await sleep(300); };   // i 番目のシェイプ（区画のあるシェイプは text を持たない）
  // 工程表に、画面に見える位置（開始日の少し後）のタスクを 2 つ置く
  const gantt2 = async p => { await setup(p, 'gantt'); await J(p, async () => { const d = k => { const t = new Date(S.gantt.startDate + 'T00:00:00'); t.setDate(t.getDate() + k); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
    const r = await MDM.run('ops.apply', { ops: [{ op: 'node.add', type: 'gantt_task', text: '設計', props: { startDate: d(2), endDate: d(6) } }, { op: 'node.add', type: 'gantt_task', text: '製作', props: { startDate: d(8), endDate: d(12) } }] }); if (!r.ok) throw new Error(r.error); S.sel = []; render(); }); await sleep(150); };
  const esc = async p => { await key(p, 'Escape'); await sleep(150); };
  const hintOf = p => J(p, () => { const h = document.getElementById('hint'); return h.style.display === 'none' ? '' : h.textContent; });
  // 接続の状態。choice＝接続の途中に出る選択欄の題名（出ていなければ空）
  const cs = p => J(p, () => { const c = document.getElementById('lane-choice'); return { mode: S.mode, conn: !!S.conn, e: S.edges.length, sel: S.sel.length, on: document.getElementById('btn-select').classList.contains('on'),
    choice: c && c.getBoundingClientRect().width ? c.querySelector('.lc-title').textContent : '', cancel: !!(c && c.querySelector('.lc-cancel')) }; });
  // 図の外の灰色の所（レーンの右）と、レーンの見出しの位置
  const spots = p => J(p, () => { const w = document.getElementById('canvas-wrap'), wr = w.getBoundingClientRect(), s = document.getElementById('diagram-svg').getBoundingClientRect();
    const x = Math.min(wr.left + w.clientWidth - 30, s.right + 60), y = wr.top + 300, t = document.elementFromPoint(x, y);
    return { out: [x, y], outOk: !!t && t.id === 'canvas-wrap' && x > s.right, head: [s.left + 60 * zoomLevel, s.top + headerSize() * zoomLevel / 2], lane: [s.left + 110 * zoomLevel, s.top + 430 * zoomLevel] }; });
  const LANE_MSG = 'シェイプは、レーンの中に置いてください';

  // ── A-1: 接続モードは、接続元を選ぶ前の Esc で終わる ──
  group('監査の修正7: 接続モードの Esc', async (p, ck) => {
    await setup(p, 'swimlane', FLOW);
    await press(p, '#btn-connect'); let s = await cs(p), h = await hintOf(p);
    ck('［接続］を押すと、案内に「Esc で接続を終了」を出す', s.mode === 'connect' && /接続元のシェイプをクリック/.test(h) && /Esc で接続を終了/.test(h), [s, h]);
    await esc(p); s = await cs(p);
    ck('接続元を選ぶ前の Esc で、選択モードに戻る（［選択］が点灯する）', s.mode === 'select' && s.on, s);
    const c = await at(p, '申請'), y0 = await J(p, () => S.nodes.find(n => n.text === '申請').y);
    await p.mouse.move(c[0], c[1]); await p.mouse.down(); await p.mouse.move(c[0], c[1] + 40, { steps: 4 }); await p.mouse.move(c[0], c[1] + 160, { steps: 6 }); await p.mouse.up(); await sleep(250);
    ck('Esc の後は、シェイプをドラッグで動かせる', await J(p, () => S.nodes.find(n => n.text === '申請').y) > y0 + 60, [y0, await J(p, () => S.nodes.find(n => n.text === '申請').y)]);
    await key(p, 'z', 'Control'); await tap(p, '申請'); await key(p, 'c'); s = await cs(p);
    ck('試験の前提: キー c で接続モードに入る', s.mode === 'connect', s);
    await esc(p); s = await cs(p); ck('キー c から入った時も、Esc で選択モードに戻る', s.mode === 'select' && s.on, s);
    // 接続元を選んだ後の Esc は、接続元の取り消しだけ
    await press(p, '#btn-connect'); await tap(p, '承認'); s = await cs(p); h = await hintOf(p);
    ck('試験の前提: 接続元を選ぶと、接続先を待つ', s.mode === 'connect' && s.conn && /接続先/.test(h), [s, h]);
    await esc(p); s = await cs(p); h = await hintOf(p);
    ck('接続元を選んだ後の Esc は、接続元の取り消しだけ（接続モードは続く）', s.mode === 'connect' && !s.conn && s.sel === 0 && /Esc で接続を終了/.test(h), [s, h]);
    await esc(p); s = await cs(p); ck('もう一度 Esc を押すと、選択モードに戻る', s.mode === 'select', s);
    // 右クリックの動きは変えない
    await press(p, '#btn-connect'); const sp = await spots(p); await p.mouse.click(sp.lane[0], sp.lane[1], { button: 'right' }); await sleep(200); s = await cs(p);
    ck('接続元を選ぶ前の右クリックでは、接続モードのまま（動きは変えない）', s.mode === 'connect', s);
    await tap(p, '承認'); await p.mouse.click(sp.lane[0], sp.lane[1], { button: 'right' }); await sleep(200); s = await cs(p);
    ck('接続元を選んだ後の右クリックは、接続元の取り消しだけ（動きは変えない）', s.mode === 'connect' && !s.conn, s);
    // 線を 1 本引いた後
    await J(p, () => { S.edges = []; snap(); render(); }); await tap(p, '申請'); await tap(p, '承認'); s = await cs(p);
    ck('試験の前提: 接続モードで線を 1 本引ける', s.e === 1 && s.mode === 'connect' && !s.conn, s);
    await esc(p); s = await cs(p); ck('線を引き終えた後の Esc で、選択モードに戻る（線は残る）', s.mode === 'select' && s.e === 1, s);
    // ハンドツールと配置待ちの Esc は、これまでどおり
    await press(p, '#btn-hand'); await esc(p); ck('ハンドツールの Esc は、これまでどおり選択モードに戻る', (await cs(p)).mode === 'select');
    await press(p, '#ps-rect'); await esc(p); ck('配置待ちの Esc は、これまでどおり配置待ちをやめる', await J(p, () => activePal === null && S.mode === 'select'));
    // 工程表
    await gantt2(p);
    await press(p, '#btn-connect'); h = await hintOf(p);
    ck('工程表の接続の案内は、タスクの言い方で「Esc で接続を終了」を出す', /接続元タスクをクリック/.test(h) && /Esc で接続を終了/.test(h), h);
    await tap(p, '設計'); s = await cs(p); h = await hintOf(p); ck('工程表で接続元のタスクを押すと、依存先を待つ案内を出す', s.conn && /依存先タスクをクリック/.test(h) && /Esc/.test(h), [s, h]);
    await esc(p); s = await cs(p); h = await hintOf(p); ck('工程表でも、接続元を選んだ後の Esc は、接続元の取り消しだけ', s.mode === 'connect' && !s.conn && /Esc で接続を終了/.test(h), [s, h]);
    await esc(p); ck('工程表でも、接続元を選ぶ前の Esc で選択モードに戻る', (await cs(p)).mode === 'select');
  });

  // ── A-2: 接続の途中に出る選択欄は、Esc で［キャンセル］と同じ動き ──
  group('監査の修正7: 接続の途中の選択欄の Esc', async (p, ck) => {
    // スイムレーン図: 複数レーンプロセス（接続するレーンを選ぶ欄）
    await setup(p, 'swimlane', [{ op: 'node.add', ref: 'k', type: 'crosslane', text: '共同作業', fromLane: 0, toLane: 2, props: { mainPos: 160 } }, node('a', 'rect', '申請', 60, 320)]);
    await press(p, '#btn-connect'); await tap(p, '共同作業'); let s = await cs(p);
    ck('試験の前提: 複数レーンプロセスを接続元に押すと、レーンを選ぶ欄が出る', /レーン/.test(s.choice) && s.cancel, s);
    await esc(p); s = await cs(p);
    ck('レーンを選ぶ欄は、Esc で閉じる（接続元は選ばれない・接続モードは続く）', !s.choice && !s.conn && s.mode === 'connect' && s.e === 0, s);
    await esc(p); s = await cs(p); ck('次の Esc で、選択モードに戻る（1 回の Esc で戻すのは 1 段）', s.mode === 'select', s);
    await press(p, '#btn-connect'); await tap(p, '申請'); await tap(p, '共同作業'); s = await cs(p);
    ck('試験の前提: 複数レーンプロセスを接続先に押すと、レーンを選ぶ欄が出る', /レーン/.test(s.choice) && s.conn, s);
    await esc(p); s = await cs(p);
    ck('接続先のレーンを選ぶ欄の Esc は、［キャンセル］と同じ（欄を閉じ、接続を取り消す。線はできない）', !s.choice && !s.conn && s.e === 0 && s.mode === 'connect', s);
    await esc(p);
    // シーケンス図: Esc の後に欄が残って、メッセージが作られることがない
    await setup(p, 'sequence', [node('x', 'lifeline', '利用者', 200, 40), node('y', 'lifeline', '受付', 500, 40)]);
    await press(p, '#btn-connect'); await tap(p, '利用者'); await tap(p, '受付'); s = await cs(p);
    ck('試験の前提: シーケンス図で接続先を押すと、メッセージの種類の欄が出る', /メッセージ/.test(s.choice) && s.e === 0, s);
    await esc(p); s = await cs(p);
    ck('メッセージの種類の欄は、Esc で閉じる（メッセージはできない・欄が残らない）', !s.choice && s.e === 0 && s.mode === 'connect' && await J(p, () => !document.getElementById('lane-choice')), s);
    ck('メッセージの種類の欄の Esc は、［キャンセル］と同じ（接続元は選ばれたまま）', s.conn, s);
    await esc(p); s = await cs(p); ck('次の Esc で、接続元を取り消す', !s.conn && s.mode === 'connect', s);
    await esc(p); s = await cs(p); ck('その次の Esc で、選択モードに戻る', s.mode === 'select' && s.e === 0, s);
    // ER 図・UML クラス図: 線は先に引かれる。欄だけを閉じる
    for (const [t, ty, re] of [['er', 'entity', /カーディナリティ|多重度/], ['uml', 'uml_class', /関連|関係/]]) {
      await setup(p, t, [node('a', ty, 'A', 100, 120), node('b', ty, 'B', 480, 320)]);
      await press(p, '#btn-connect'); await tapN(p, 0); await tapN(p, 1); await sleep(200); s = await cs(p);
      ck(t + ' 試験の前提: 接続先を押すと、線ができて、種類を選ぶ欄が出る', re.test(s.choice) && s.cancel && s.e === 1, s);
      await esc(p); s = await cs(p);
      ck(t + ': 種類を選ぶ欄は、Esc で閉じる（線は残る・接続モードは続く）', !s.choice && s.e === 1 && s.mode === 'connect', s);
    }
    // 工程表: 依存の種類
    await gantt2(p);
    await press(p, '#btn-connect'); await tap(p, '設計'); await tap(p, '製作'); s = await cs(p);
    ck('試験の前提: 工程表で依存先を押すと、依存の種類の欄が出る', !!s.choice && s.cancel && s.e === 0, s);
    await esc(p); s = await cs(p); ck('依存の種類の欄は、Esc で閉じる（依存線はできない・接続モードは続く）', !s.choice && s.e === 0 && s.mode === 'connect', s);
    // BPMN: イベントの種類
    await setup(p, 'bpmn'); await press(p, '#ps-event'); const sp = await spots(p); await p.mouse.click(sp.lane[0], sp.lane[1]); await sleep(300); s = await cs(p); const n0 = (await st(p)).n;
    ck('試験の前提: BPMN でイベントを置くと、イベントの種類の欄が出る', /イベント/.test(s.choice) && s.cancel, [s, n0]);
    await esc(p); s = await cs(p); ck('イベントの種類の欄は、Esc で閉じる（置いたシェイプの数は、［キャンセル］と同じで変わらない）', !s.choice && (await st(p)).n === n0, [s, await st(p)]);
    // ［キャンセル］の無い一覧と、色の一覧は、これまでどおり
    await setup(p, 'swimlane', FLOW); await tap(p, '申請'); await J(p, () => { uiDock('fmt'); }); await sleep(150);
    await J(p, () => showFontSizeMenu({ stopPropagation() {}, preventDefault() {}, currentTarget: document.getElementById('font-size-input'), target: document.getElementById('font-size-input') })); await sleep(150);
    const fs0 = await J(p, () => { const c = document.getElementById('lane-choice'); return !!c && !c.querySelector('.lc-cancel'); }); await esc(p);
    ck('文字サイズの一覧（［キャンセル］が無い）の Esc は、これまでどおり（選択を外す）', fs0 && (await st(p)).sel === 0, [fs0, await st(p)]);
  });

  // ── A-3: シーケンス図の接続の案内 ──
  group('監査の修正7: シーケンス図の接続の案内', async (p, ck) => {
    await setup(p, 'sequence', [node('x', 'lifeline', '利用者', 200, 40), node('y', 'lifeline', '受付', 500, 40)]);
    await press(p, '#btn-connect'); let h = await hintOf(p);
    ck('接続モードの案内に、ライフラインは見出しの箱を押すことを出す', /ライフラインは、見出しの箱をクリック/.test(h) && /Esc で接続を終了/.test(h), h);
    const a = await at(p, '利用者'), b = await at(p, '受付');
    await p.mouse.click(a[0], a[1] + 220); await sleep(250); let s = await cs(p); h = await hintOf(p);
    ck('点線を押しても接続元にならない（当たり判定は変えない）。案内は残る', !s.conn && s.sel === 0 && /見出しの箱/.test(h), [s, h]);
    await tap(p, '利用者'); h = await hintOf(p); s = await cs(p);
    ck('接続元を選んだ後の案内にも、見出しの箱を押すことを出す', s.conn && /接続先/.test(h) && /ライフラインは、見出しの箱をクリック/.test(h), [s, h]);
    await p.mouse.click(b[0], b[1]); await sleep(300); s = await cs(p);
    ck('見出しの箱を押すと、これまでどおりメッセージの種類の欄が出る', /メッセージ/.test(s.choice), s); await esc(p); await esc(p); await esc(p);
    await setup(p, 'swimlane', FLOW); await press(p, '#btn-connect'); h = await hintOf(p);
    ck('ほかの図種の案内には、ライフラインの文を出さない', !/ライフライン/.test(h) && /接続元のシェイプ/.test(h), h); await tap(p, '申請');
    ck('ほかの図種の、接続先を待つ案内は、これまでどおり', await hintOf(p) === '接続先のシェイプをクリック（辺の○＋でその辺に接続／Esc・右クリックで取消）', await hintOf(p));
  });

  // ── A-5: 機能検索の検索語 ──
  group('監査の修正7: 機能検索の検索語', async (p, ck) => {
    const find = (p, q) => J(p, q => { const ws = cmdNorm(q).split(/\s+/).filter(Boolean); return cmdItems().filter(i => ws.every(w => i.key.includes(w))).map(i => i.text + '｜' + i.where); }, q);
    // 画面の検索欄に実際に打って、出た行を読む
    const type = async (p, q) => { await key(p, 'k', 'Control'); await sleep(150); await p.keyboard.type(q); await sleep(200); return J(p, () => { const out = []; let cap = ''; document.querySelectorAll('#cmd-list>*').forEach(e => { if (e.className === 'cmd-cap') cap = e.textContent; else if (cap === '操作') out.push([...e.querySelectorAll('span')].map(x => x.textContent).join('｜')); }); return out; }); };
    await setup(p, 'swimlane');
    const WANT = { 'やり直し': /^やり直す/, 'A3': /^用紙サイズ/, 'A4': /^用紙サイズ/, 'B4': /^用紙サイズ/, 'レーン追加': /レーンを追加/, '組織図': /^樹状図を新規作成/, 'ひな形': /^新規作成｜/, '大きく': /拡大/, '小さく': /縮小/, '点線': /^点線にするしかた｜案内/, '凡例': /^凡例の入れ方｜案内/ };
    const miss = []; for (const w of Object.keys(WANT)) { const r = await find(p, w); if (!r.some(t => WANT[w].test(t))) miss.push([w, r]); }
    ck('やり直し・A3/A4/B4・レーン追加・組織図・ひな形・大きく/小さく・点線・凡例 で、目的の項目が見つかる（スイムレーン図）', miss.length === 0, miss);
    let rows = await type(p, '点線');
    ck('「点線」と打つと、点線にするしかたが 1 番目に出る', rows[0] === '点線にするしかた｜案内', rows); await key(p, 'Enter'); await sleep(200);
    ck('Enter を押すと、点線にするやり方を案内に出す', /［書式］の［点線］/.test(await hintOf(p)), await hintOf(p));
    rows = await type(p, 'やり直し'); ck('「やり直し」と打つと、［やり直す］が出る', rows.some(t => /^やり直す/.test(t)), rows); await esc(p);
    rows = await type(p, 'A3'); ck('「A3」と打つと、用紙サイズが出る', rows.some(t => /^用紙サイズ｜印刷設定/.test(t)), rows); await esc(p);
    rows = await type(p, '凡例'); await key(p, 'Enter'); await sleep(200);
    ck('「凡例」で Enter を押すと、凡例は印刷と PNG に自動で入ることを案内に出す', rows[0] === '凡例の入れ方｜案内' && /印刷と PNG/.test(await hintOf(p)), [rows, await hintOf(p)]);
    // その図種で使えない出力
    rows = await type(p, 'Excel');
    ck('スイムレーン図で「Excel」と打つと、Excel の行に使えない理由を出す', rows.some(t => t === 'Excel｜Excel出力はガント/工程表のみ対応'), rows); await key(p, 'Enter'); await sleep(200);
    ck('その行で Enter を押すと、使えない理由を案内に出す（出力はしない）', await hintOf(p) === 'Excel出力はガント/工程表のみ対応', await hintOf(p));
    rows = await type(p, 'エクセル'); ck('「エクセル」でも、同じ行が出る', rows.some(t => /^Excel｜Excel出力は/.test(t)), rows); await esc(p);
    rows = await type(p, 'テキスト'); ck('「テキスト」と打つと、テキスト出力の使えない理由を出す', rows.some(t => t === 'テキスト｜テキスト出力はマインドマップのみ対応'), rows); await esc(p);
    rows = await type(p, '発表表示'); ck('工程が無い図で「発表表示」と打つと、使えない理由を出す', rows.some(t => t === '発表表示｜工程を配置すると、発表表示を使用できます'), rows); await esc(p);
    rows = await type(p, 'スライド'); ck('「スライド」でも、同じ行が出る', rows.some(t => /^発表表示｜工程を配置すると/.test(t)), rows); await esc(p);
    // 使える時・選択がある時は、案内の項目を出さない
    await setup(p, 'swimlane', FLOW); let r = await find(p, '発表表示');
    ck('工程がある図では、［発表表示］は押せる項目として 1 つだけ出る', r.filter(t => /^発表表示｜/.test(t)).join() === '発表表示｜出力', r);
    await tap(p, '申請'); await J(p, () => uiDock('fmt')); await sleep(150); r = await find(p, '点線');
    ck('シェイプを選択している時は、［点線］そのものが出る（案内の項目は出さない）', r.includes('点線｜書式') && !r.some(t => /しかた/.test(t)), r);
    await setup(p, 'gantt', [task('t', '設計', '2027-01-04', '2027-01-15')]); r = await find(p, 'Excel');
    ck('工程表では、Excel は押せる項目として出る（理由の行は出さない）', r.includes('Excel｜出力') && r.filter(t => /^Excel｜/.test(t)).length === 1, r);
    ck('工程表では「凡例」で［凡例を表示］が出る（案内の項目は出さない）', (await find(p, '凡例')).join() === '凡例を表示｜工程表', await find(p, '凡例'));
    await setup(p, 'swimlane', FLOW); const names = await J(p, () => cmdItems().map(i => i.text)), keys = await J(p, () => cmdItems().map(i => i.text + '｜' + i.where));
    ck('既存の項目の表示名は変えない・同じ項目を重ねない', ['やり直す', '用紙サイズ', '＋ レーンを追加', '樹状図を新規作成', '新規作成', '拡大', '縮小', 'インポート', '削除のしかた'].every(t => names.includes(t)) && new Set(keys).size === keys.length, names.length);
  });

  // ── A-7: レーンの外・レーンの見出しに置こうとした時の案内 ──
  group('監査の修正7: レーンの外に置こうとした時の案内', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await J(p, () => uiPane('shape', true)); await sleep(100); const sp = await spots(p);
    ck('試験の前提: レーンの外に、灰色の所がある', sp.outOk, sp);
    await press(p, '#ps-rect'); await p.mouse.click(sp.out[0], sp.out[1]); await sleep(200); let s = await st(p);
    ck('配置待ちでレーンの外の灰色の所を押すと、案内を出す（置かない・配置待ちは続く）', await hintOf(p) === LANE_MSG && s.n === 2 && await J(p, () => activePal) === 'rect', [await hintOf(p), s]);
    await p.mouse.click(sp.lane[0], sp.lane[1]); await sleep(250); s = await st(p);
    ck('その後にレーンの中を押すと、これまでどおり置ける', s.n === 3 && await hintOf(p) !== LANE_MSG, [s, await hintOf(p)]);
    await p.mouse.click(sp.head[0], sp.head[1]); await sleep(250); s = await st(p);
    ck('配置待ちでレーンの見出しを押すと、案内を出す（置かない・配置待ちは続く）', await hintOf(p) === LANE_MSG && s.n === 3 && await J(p, () => activePal) === 'rect', [await hintOf(p), s]);
    await esc(p);
    // パレットからのドラッグ
    const ps = await mid(p, '#ps-rect'), drag = async to => { await p.mouse.move(ps[0], ps[1]); await p.mouse.down(); await p.mouse.move(ps[0] + 30, ps[1] + 10, { steps: 3 }); await p.mouse.move(to[0], to[1], { steps: 8 }); await p.mouse.up(); await sleep(250); };
    await drag(sp.out); s = await st(p);
    ck('パレットからレーンの外の灰色の所へドラッグして離すと、案内を出す（置かない）', await hintOf(p) === LANE_MSG && s.n === 3, [await hintOf(p), s]);
    await drag(sp.head); s = await st(p);
    ck('パレットからレーンの見出しへドラッグして離すと、案内を出す（置かない）', await hintOf(p) === LANE_MSG && s.n === 3, [await hintOf(p), s]);
    await J(p, () => hint('')); await drag([ps[0] + 6, ps[1] + 70]); s = await st(p);
    ck('サイドバーへ戻して離した時（やめた時）は、案内を出さない', await hintOf(p) !== LANE_MSG && s.n === 3, [await hintOf(p), s]);
    await drag([sp.lane[0] + 20, sp.lane[1] + 120]); s = await st(p);
    ck('レーンの中へドラッグして離すと、これまでどおり置ける', s.n === 4 && await hintOf(p) !== LANE_MSG, [s, await hintOf(p)]);
    // 選択と、配置待ちでない時の動きは変えない
    await tap(p, '申請'); await press(p, '#ps-rect'); const armed = await J(p, () => [activePal, S.sel.length]); await p.mouse.click(sp.out[0], sp.out[1]); await sleep(200); s = await st(p);
    ck('シェイプを選択した配置待ちで灰色の所を押しても、選択と配置待ちは変わらない', armed[0] === 'rect' && s.sel === armed[1] && await J(p, () => activePal) === 'rect' && s.n === 4, [armed, s]); await esc(p);
    await J(p, () => hint('')); await tap(p, '申請'); await p.mouse.click(sp.out[0], sp.out[1]); await sleep(200); s = await st(p);
    ck('配置待ちでない時に灰色の所を押すと、これまでどおり選択を外すだけ（案内は出さない）', s.sel === 0 && await hintOf(p) !== LANE_MSG, [s, await hintOf(p)]);
    // レーンの無い図種
    await setup(p, 'flowchart', FLOW); await J(p, () => uiPane('shape', true)); await sleep(100); const fo = await J(p, () => { const w = document.getElementById('canvas-wrap'), wr = w.getBoundingClientRect(); for (const [x, y] of [[wr.left + w.clientWidth - 20, wr.top + w.clientHeight - 20], [wr.left + w.clientWidth - 20, wr.top + 300]]) { const t = document.elementFromPoint(x, y); if (t && (t.id === 'canvas-wrap' || t.id === 'zoom-spacer')) return [x, y]; } return null; });
    if (fo) { await press(p, '#ps-rect'); await p.mouse.click(fo[0], fo[1]); await sleep(200); }
    ck('レーンの無い図種（フローチャート）では、この案内を出さない', await hintOf(p) !== LANE_MSG, [fo, await hintOf(p)]);
  });

  // ── A-8: 押せない［発表表示］の理由 ──
  group('監査の修正7: 押せない発表表示の理由', async (p, ck) => {
    const open = async p => { await press(p, '#app-title-bar .ab[onclick*="menu-out"]'); return J(p, () => { const b = document.getElementById('btn-show'); return { shown: !!b.offsetParent, dis: b.disabled, title: b.title }; }); };
    await setup(p, 'swimlane'); let b = await open(p);
    ck('工程が無いスイムレーン図の［出力 ▾］の［発表表示］は、押せない理由を説明に出す', b.shown && b.dis && b.title === '工程を配置すると、発表表示を使用できます', b); await esc(p);
    await setup(p, 'swimlane', [node('s', 'terminal', '開始', 60, 120)]); b = await open(p);
    ck('開始/終了だけの図でも、同じ理由を出す', b.dis && b.title === '工程を配置すると、発表表示を使用できます', b); await esc(p);
    await setup(p, 'swimlane', FLOW); b = await open(p);
    ck('工程がある図では押せて、説明は機能の説明のまま', b.shown && !b.dis && b.title === '工程を 1 つずつ大きく表示する（← → キーで移動）', b); await esc(p);
    await setup(p, 'orgchart'); b = await open(p);
    ck('ほかの図種の理由は、これまでどおり', b.dis && b.title === '発表表示は、スイムレーン図とフローチャートだけで使用できます', b); await esc(p);
  });

  // ══ 第 2 回（監査役 B）══
  const box = (p, text) => J(p, t => { const n = S.nodes.find(x => x.text === t), e = n && document.querySelector('#g-nodes [data-nid="' + n.id + '"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; }, text);
  const drag = async (p, from, dx, o) => { await p.mouse.move(from[0], from[1]); await p.mouse.down(); await p.mouse.move(from[0] + dx / 3, from[1], { steps: 3 }); await p.mouse.move(from[0] + dx, from[1], { steps: 6 }); if (o && o.hold) return; await p.mouse.up(); await sleep(350); };
  const dates = p => J(p, () => Object.fromEntries(S.nodes.filter(n => n.type !== 'gantt_summary').map(n => [n.text, n.type === 'gantt_milestone' ? [n.date] : [n.startDate, n.endDate]])));
  const dayDiff = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
  const shifts = (d0, d1) => Object.fromEntries(Object.keys(d0).map(k => [k, d0[k].map((v, i) => dayDiff(v, d1[k][i])).join('/')]));
  const selNames = p => J(p, () => S.sel.map(i => (S.nodes.find(n => n.id === i) || {}).text).sort().join());
  const selSet = (p, names) => J(p, ns => { S.sel = S.nodes.filter(n => ns.includes(n.text)).map(n => n.id); render(); }, names);

  // ── B-1: 工程表で、選択した複数のタスク・マイルストーンをドラッグでまとめて動かす ──
  group('監査の修正7: 工程表の複数のドラッグ', async (p, ck) => {
    await setup(p, 'gantt'); await J(p, async () => { const d = k => { const t = new Date(S.gantt.startDate + 'T00:00:00'); t.setDate(t.getDate() + k); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
      const r = await MDM.run('ops.apply', { ops: [{ op: 'node.add', type: 'gantt_task', text: '設計', props: { startDate: d(3), endDate: d(6) } }, { op: 'node.add', type: 'gantt_task', text: '製作', props: { startDate: d(8), endDate: d(12) } },
        { op: 'node.add', type: 'gantt_milestone', text: '検査', props: { date: d(14) } }, { op: 'node.add', type: 'gantt_task', text: '引渡', props: { startDate: d(15), endDate: d(17) } }] }); if (!r.ok) throw new Error(r.error); S.sel = []; render();
      window._mc = 0; const o = window.ganttMoveCheck; window.ganttMoveCheck = function (b) { window._mc++; return o(b); }; }); await sleep(150);
    const d0 = await dates(p), hi0 = (await st(p)).hi; let b = await box(p, '設計');
    // 全部を選択して、選択中のバーを右へドラッグ
    await p.mouse.click(b.cx, b.cy); await sleep(300); await key(p, 'a', 'Control'); await sleep(150);
    ck('試験の前提: Ctrl+A で 4 件を選択する', (await st(p)).sel === 4, await st(p));
    await drag(p, [b.cx, b.cy], 130); let d1 = await dates(p), sh = shifts(d0, d1), s = await st(p), h = await hintOf(p);
    const k = Number(sh['設計'].split('/')[0]);
    ck('複数を選択して、選択中のバーをドラッグすると、選択した全部が同じ日数だけ動く（期間の長さは変わらない）', k > 0 && sh['設計'] === k + '/' + k && sh['製作'] === k + '/' + k && sh['検査'] === String(k) && sh['引渡'] === k + '/' + k, sh);
    ck('履歴は 1 回・選択は保つ・案内は ← → キーと同じ「4件を動かしました」・日程の確認は 1 回', s.hi === hi0 + 1 && s.sel === 4 && h === '4件を動かしました' && await J(p, () => window._mc) === 1, [s, h, await J(p, () => window._mc)]);
    await key(p, 'z', 'Control'); await sleep(200); ck('Ctrl+Z 1 回で、全部が元の日付に戻る', JSON.stringify(await dates(p)) === JSON.stringify(d0), await dates(p));
    // ← → キーと同じ結果
    await selSet(p, ['設計', '製作', '検査', '引渡']); for (let i = 0; i < k; i++) await key(p, 'ArrowRight'); await sleep(900);
    ck('同じ日数を → キーで動かした結果と一致する', JSON.stringify(await dates(p)) === JSON.stringify(d1), [await dates(p), d1]);
    await J(p, hi => { while (S.hi > hi) undo(); }, hi0); await sleep(150);
    // Shift（目盛りごと）
    await selSet(p, ['設計', '製作', '検査']); b = await box(p, '製作'); await p.keyboard.down('Shift'); await drag(p, [b.cx, b.cy], -70); await p.keyboard.up('Shift'); sh = shifts(d0, await dates(p));
    ck('Shift を押しながらのドラッグでも、選択した全部が同じだけ動く（選択していないタスクは動かない）', Number(sh['製作'].split('/')[0]) < 0 && sh['設計'] === sh['製作'] && sh['検査'] === sh['製作'].split('/')[0] && sh['引渡'] === '0/0', sh);
    await key(p, 'z', 'Control'); await sleep(200);
    // 選択していないバーを掴む
    await selSet(p, ['製作', '検査']); b = await box(p, '設計'); await drag(p, [b.cx, b.cy], 100); sh = shifts(d0, await dates(p));
    ck('選択していないバーを掴んだ時は、これまでどおりその 1 本だけが動く（選択もその 1 本になる）', Number(sh['設計'].split('/')[0]) > 0 && sh['製作'] === '0/0' && sh['検査'] === '0' && await selNames(p) === '設計', [sh, await selNames(p)]);
    await key(p, 'z', 'Control'); await sleep(200);
    // 両端のつまみ
    await selSet(p, ['設計', '製作', '検査']); b = await box(p, '設計'); await drag(p, [b.r - 1, b.cy], 64); sh = shifts(d0, await dates(p));
    ck('複数を選択していても、端のつまみでの伸縮は 1 本だけ', /^0\/[1-9]/.test(sh['設計']) && sh['製作'] === '0/0' && sh['検査'] === '0', sh);
    await key(p, 'z', 'Control'); await sleep(200);
    // 動かさずに離す
    await selSet(p, ['設計', '製作', '検査']); b = await box(p, '製作'); const hi1 = (await st(p)).hi; await p.mouse.click(b.cx, b.cy); await sleep(400);
    ck('複数の選択の中の 1 本を、動かさずに離すと、これまでどおりその 1 本だけの選択になる（履歴は増えない）', await selNames(p) === '製作' && (await st(p)).hi === hi1 && JSON.stringify(await dates(p)) === JSON.stringify(d0), [await selNames(p), await st(p)]);
    // ドラッグの途中の同時押し（中止）
    await selSet(p, ['設計', '製作', '検査']); b = await box(p, '設計'); await drag(p, [b.cx, b.cy], 120, { hold: true }); const mid1 = shifts(d0, await dates(p));
    await p.mouse.down({ button: 'right' }); await p.mouse.up({ button: 'right' }); await p.mouse.up(); await sleep(300);
    ck('ドラッグの途中で左右同時押しをすると、全部が元に戻る（履歴は増えない）', mid1['製作'] !== '0/0' && JSON.stringify(await dates(p)) === JSON.stringify(d0) && (await st(p)).hi === hi1, [mid1, await dates(p)]);
    await J(p, () => { if (S.mode !== 'select') setMode('select'); });
    // 1 本だけの時は、これまでどおり
    await selSet(p, []); b = await box(p, '設計'); await drag(p, [b.cx, b.cy], 64, { hold: true }); h = await hintOf(p); await p.mouse.up(); await sleep(300); sh = shifts(d0, await dates(p));
    ck('1 本だけのドラッグは、これまでどおり（その 1 本が動く・途中の案内は期間）', sh['設計'] === '2/2' && sh['製作'] === '0/0' && /^期間: .*（離すと確定・Shift で目盛りごと）$/.test(h), [sh, h]);
  });

  // ── B-2: 配置待ちの間に文字の編集を確定・取りやめした後は、次の 1 回のクリックで置ける ──
  group('監査の修正7: 配置待ちの間の編集の確定', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); const sp = await spots(p), last = () => J(p, () => { const n = S.nodes[S.nodes.length - 1], e = document.querySelector('#g-nodes [data-nid="' + n.id + '"]').getBoundingClientRect(); return [e.x + e.width / 2, e.y + e.height / 2]; });
    const edit = async (txt, end) => { const c = await last(); await p.mouse.click(c[0], c[1], { count: 2, delay: 40 }); await sleep(400); if (txt) { await key(p, 'a', 'Control'); await p.keyboard.type(txt); } await key(p, end); await sleep(250); };
    await press(p, '#ps-rect'); await p.mouse.click(sp.lane[0], sp.lane[1]); await sleep(250); let s = await st(p);
    ck('試験の前提: 配置待ちで、レーンの中を押すと置ける', s.n === 3 && s.sel === 0, s);
    await edit('受付', 'Enter'); s = await st(p);
    ck('配置待ちの間に名称を確定すると、選択を外す（名称は入る・配置待ちは続く）', s.sel === 0 && await J(p, () => S.nodes[2].text === '受付' && activePal === 'rect' && !svgEditorActive()), [s, await J(p, () => [S.nodes[2].text, activePal])]);
    await p.mouse.click(sp.lane[0], sp.lane[1] + 110); await sleep(250); s = await st(p);
    ck('確定の後は、次の 1 回のクリックで置ける', s.n === 4, s);
    await edit('取りやめる文字', 'Escape'); s = await st(p);
    ck('配置待ちの間に編集を Esc で取りやめた時も、選択を外す（文字は戻る・配置待ちは続く）', s.sel === 0 && await J(p, () => S.nodes[3].text !== '取りやめる文字' && activePal === 'rect'), [s, await J(p, () => [S.nodes[3].text, activePal])]);
    await p.mouse.click(sp.lane[0], sp.lane[1] + 220); await sleep(250); s = await st(p);
    ck('取りやめの後も、次の 1 回のクリックで置ける', s.n === 5, s);
    // v8.05: 自分で選択した時の「解除だけ」は変えない
    const c = await at(p, '受付'); await p.mouse.click(c[0], c[1]); await sleep(350); s = await st(p);
    ck('試験の前提: 配置待ちの間に、シェイプを押して選択できる', s.sel === 1 && s.n === 5, s);
    await p.mouse.click(sp.lane[0] + 440, sp.lane[1] + 100); await sleep(250); s = await st(p);
    ck('選択中に何もない所を押した時は、これまでどおり選択を外すだけ（置かない）', s.sel === 0 && s.n === 5, s);
    await p.mouse.click(sp.lane[0] + 440, sp.lane[1] + 100); await sleep(250); ck('その次のクリックで置ける（これまでどおり）', (await st(p)).n === 6, await st(p));
    await key(p, 'Escape');
    // 配置待ちでない時は、これまでどおり選択を残す
    await edit('点検', 'Enter'); s = await st(p);
    ck('配置待ちでない時の確定は、これまでどおり選択を残す', s.sel === 1 && await J(p, () => S.nodes[S.nodes.length - 1].text) === '点検', s);
    // マインドマップは対象外（選択＝次の親）
    await setup(p, 'mindmap'); await press(p, '#ps-mind_topic'); const r = await J(p, () => { const n = S.nodes[0], e = document.querySelector('[data-nid="' + n.id + '"]').getBoundingClientRect(); return [e.x + e.width / 2, e.y + e.height / 2]; });
    await p.mouse.click(r[0], r[1], { count: 2, delay: 40 }); await sleep(400); await p.keyboard.type('課題'); await key(p, 'Enter'); await sleep(250); s = await st(p);
    ck('マインドマップは対象外（配置待ちの間に確定しても、選択を残す）', s.sel === 1 && await J(p, () => activePal) === 'mind_topic', [s, await J(p, () => activePal)]);
  });

  // ── B-4: マインドマップを箇条書きから作る入口 ──
  group('監査の修正7: 箇条書きからマインドマップ', async (p, ck) => {
    const t2d = p => J(p, () => ({ open: document.getElementById('t2d-modal').style.display === 'block', fmt: document.getElementById('t2d-format').value, text: document.getElementById('t2d-input').value, msg: document.getElementById('t2d-msg').textContent }));
    const shownBtn = p => J(p, () => { const b = document.getElementById('btn-mind-outline'); return !!b.offsetParent; });
    await setup(p, 'mindmap'); await J(p, () => uiPane('shape', true)); await sleep(100);
    ck('マインドマップのサイドバーに［箇条書きから作り直す］がある', await shownBtn(p) && await J(p, () => document.getElementById('btn-mind-outline').textContent.trim()) === '箇条書きから作り直す');
    await press(p, '#btn-mind-outline'); await sleep(150); let t = await t2d(p);
    ck('押すと、テキスト作図の窓が「アウトライン → マインドマップ」の記法で開き、例が入る', t.open && t.fmt === 'outline-mindmap' && /プロジェクト計画/.test(t.text), t);
    ck('今のマインドマップを作り直す操作であることと、Ctrl+Z で戻せることを表示する', /今のマインドマップを.*作り直します/.test(t.msg) && /Ctrl\+Z で戻せます/.test(t.msg), t.msg);
    await key(p, 'a', 'Control'); await p.keyboard.type('新商品\n  価格\n  販路'); await key(p, 'Enter', 'Control'); await sleep(500); let s = await st(p);
    ck('箇条書きを打って Ctrl+Enter を押すと、マインドマップができる', s.n === 3 && await J(p, () => S.diagramType === 'mindmap' && S.nodes.map(n => n.text).join() === '新商品,価格,販路'), [s, await J(p, () => S.nodes.map(n => n.text))]);
    await J(p, () => closeText2Diagram()); await key(p, 'z', 'Control'); await sleep(250); ck('Ctrl+Z 1 回で、作り直す前のマインドマップに戻る', (await st(p)).n === 1, await st(p));
    // ［ファイル］→［テキスト作図］: 入力欄が空の時だけ、今の図種に合う記法を選ぶ
    const fromFile = async p => { await J(p, () => uiPane('file', true)); await sleep(100); await press(p, '#sidebar .sbtn[onclick="openText2Diagram()"]'); await sleep(120); const r = await t2d(p); await J(p, () => closeText2Diagram()); return r; };
    await J(p, () => { document.getElementById('t2d-input').value = ''; document.getElementById('t2d-format').value = 'mermaid-flowchart'; }); t = await fromFile(p);
    ck('マインドマップで［ファイル］→［テキスト作図］を開くと、入力欄が空なら「アウトライン → マインドマップ」を選ぶ', t.open && t.fmt === 'outline-mindmap' && t.text === '', t);
    await J(p, () => { document.getElementById('t2d-format').value = 'mermaid-gantt'; document.getElementById('t2d-input').value = 'gantt\n  title 計画'; }); t = await fromFile(p);
    ck('入力欄に文字が残っている時は、記法も入力も変えない', t.fmt === 'mermaid-gantt' && t.text === 'gantt\n  title 計画', t);
    await J(p, () => { document.getElementById('t2d-input').value = ''; });
    await setup(p, 'gantt'); ck('工程表では、表の記法を選ぶ', (await fromFile(p)).fmt === 'csv-gantt'); ck('工程表には［箇条書きから作り直す］を出さない', !(await J(p, () => { uiPane('shape', true); return document.getElementById('btn-mind-outline').offsetParent; })));
    await setup(p, 'orgchart'); ck('樹状図では、表 → 樹状図の記法を選ぶ', (await fromFile(p)).fmt === 'csv-orgchart');
    await setup(p, 'swimlane'); await J(p, () => { document.getElementById('t2d-format').value = 'mermaid-gantt'; }); ck('合う記法が無い図種（スイムレーン図）では、前の記法のまま', (await fromFile(p)).fmt === 'mermaid-gantt');
    ck('新しい入口の関数は、命令との対応表（MDM_COVERAGE）に入っている', await J(p, () => JSON.stringify(MDM_COVERAGE).includes('mindFromOutline')));
    await setup(p, 'mindmap'); await sleep(200); ck('機能検索で「箇条書き」と打つと、［箇条書きから作り直す］が見つかる', await J(p, () => cmdItems().filter(i => i.key.includes('箇条書き')).map(i => i.text).includes('箇条書きから作り直す')));
  });

  // ── B-5: 接続の直後に自動で開いたラベルの欄を閉じた後は、線の選択を外す ──
  group('監査の修正7: 接続の直後のラベル', async (p, ck) => {
    await setup(p, 'statechart', [node('a', 'state', '待機', 120, 120), node('b', 'state', '実行', 420, 320)]);
    const plus = async text => { const c = await at(p, text); await p.mouse.move(c[0] - 5, c[1] - 3); await p.mouse.move(c[0], c[1], { steps: 3 }); await sleep(250); return J(p, () => { const e = document.querySelector('#g-nodes .qc-icon[opacity="1"] circle'); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); };
    const editing = p => J(p, () => svgEditorActive());
    let ic = await plus('待機'); ck('試験の前提: 状態にマウスを載せると、○＋が出る', !!ic, ic);
    await p.mouse.click(ic[0], ic[1]); await sleep(200); await tap(p, '実行'); await sleep(200); const hi0 = (await st(p)).hi;
    ck('試験の前提: ○＋で接続すると、ラベルの欄が自動で開く', await editing(p) && (await st(p)).e === 1, await st(p));
    await p.keyboard.type('開始'); await key(p, 'Enter'); await sleep(250); let s = await st(p);
    ck('自動で開いたラベルの欄を確定すると、線の選択を外す（ラベルは入る・履歴は 1 回）', s.sel === 0 && s.hi === hi0 + 1 && await J(p, () => S.edges[0].label) === '開始', [s, hi0]);
    ic = await plus('実行'); ck('確定の後は、続けて○＋が出る', !!ic, ic);
    await p.mouse.click(ic[0], ic[1]); await sleep(200); await tap(p, '待機'); await sleep(200); const hi1 = (await st(p)).hi; await key(p, 'Escape'); await sleep(250); s = await st(p);
    ck('自動で開いたラベルの欄を Esc で取りやめた時も、線の選択を外す（線は残る・履歴は増えない）', s.sel === 0 && s.e === 2 && s.hi === hi1 && !(await editing(p)), [s, hi1]);
    // 手で開いた時は、これまでどおり
    const lp = await J(p, () => { const g = _edgeLabelGeom[S.edges[0].id], r = document.getElementById('diagram-svg').getBoundingClientRect(); return [r.left + g.mx * zoomLevel, r.top + g.my * zoomLevel]; });
    await p.mouse.move(40, 400); await p.mouse.click(lp[0], lp[1], { count: 2, delay: 40 }); await sleep(400);
    ck('試験の前提: ラベルをダブルクリックすると、欄が開く', await editing(p));
    await p.keyboard.type('再開'); await key(p, 'Enter'); await sleep(250); s = await st(p);
    ck('手で開いたラベルの欄の確定は、これまでどおり線の選択を残す', s.sel === 1 && /再開/.test(await J(p, () => S.edges[0].label)), [s, await J(p, () => S.edges[0].label)]);
    // シーケンス図
    await setup(p, 'sequence', [node('x', 'lifeline', '利用者', 200, 40), node('y', 'lifeline', '受付', 500, 40)]);
    await press(p, '#btn-connect'); await tap(p, '利用者'); await tap(p, '受付'); await press(p, '#lane-choice button'); await sleep(250);
    ck('試験の前提: シーケンス図でメッセージの種類を選ぶと、ラベルの欄が自動で開く', await editing(p) && (await st(p)).e === 1, await st(p));
    await p.keyboard.type('申込'); await key(p, 'Enter'); await sleep(250); s = await st(p);
    ck('シーケンス図でも、自動で開いたラベルの欄を確定すると、線の選択を外す', s.sel === 0 && await J(p, () => S.edges[0].label) === '申込', s);
  });

  // ── B-6: 全置換の後の案内（レーン名・図の名称は対象外） ──
  group('監査の修正7: 全置換の対象外の案内', async (p, ck) => {
    const repl = async (q, to) => { await key(p, 'f', 'Control'); await sleep(200); await p.click('#search-input', { count: 3 }); await p.keyboard.type(q); await p.click('#replace-input', { count: 3 }); await p.keyboard.type(to); await sleep(150); await press(p, 'button[onclick="replaceAll()"]'); await sleep(250); const h = await hintOf(p); await J(p, () => closeSearch()); return h; };
    await setup(p, 'swimlane', [node('a', 'rect', '総務課で受付', 60, 120), node('b', 'rect', '承認', 60, 260), link('a', 'b', '総務課へ')], ['総務課', '経理課']);
    await J(p, () => { const i = document.getElementById('diagram-name'); i.value = '総務課の手順'; onDiagramNameInput(i.value); });
    let h = await repl('総務課', '総務部');
    ck('レーン名と図の名称に検索語がある時は、全置換の後の案内に、対象外であることを足す', h === '2 件を置換しました（レーン名・図の名称は対象外です）', h);
    ck('置換の対象は変えない（シェイプと接続線は置き換え、レーン名と図の名称はそのまま）', await J(p, () => S.nodes[0].text === '総務部で受付' && S.edges[0].label === '総務部へ' && S.lanes[0].name === '総務課' && S_diagramName === '総務課の手順'), await J(p, () => [S.nodes[0].text, S.edges[0].label, S.lanes[0].name, S_diagramName]));
    h = await repl('承認', '決裁'); ck('レーン名にも図の名称にも検索語が無い時は、文を足さない', h === '1 件を置換しました', h);
    h = await repl('経理課', '経理部'); ck('レーン名だけに検索語がある時（シェイプに無い時）も、対象外であることを知らせる', /レーン名は対象外です/.test(h) && await J(p, () => S.lanes[1].name) === '経理課', h);
    await setup(p, 'flowchart', [node('a', 'rect', '月次の締め', 60, 120)]); await J(p, () => { const i = document.getElementById('diagram-name'); i.value = '月次の手順'; onDiagramNameInput(i.value); });
    h = await repl('月次', '年次'); ck('レーンの無い図種では、図の名称だけを対象外として知らせる', h === '1 件を置換しました（図の名称は対象外です）', h);
  });

  // ── B-7: サイドバーのレーン名の欄 ──
  group('監査の修正7: レーン名の欄の全選択', async (p, ck) => {
    await setup(p, 'swimlane', FLOW, ['総務課', '経理課', '営業課']); await J(p, () => uiPane('lane', true)); await sleep(150);
    const inp = i => J(p, i => { const e = document.querySelectorAll('#lane-list .lname')[i], r = e.getBoundingClientRect(); return { x: r.x, w: r.width, cy: r.y + r.height / 2, focus: document.activeElement === e, s: e.selectionStart, e: e.selectionEnd, v: e.value }; }, i);
    let a = await inp(1); await p.mouse.click(a.x + 18, a.cy); await sleep(150); a = await inp(1);
    ck('レーン名の欄を押して入ると、名前の全部を選択する', a.focus && a.s === 0 && a.e === a.v.length && a.v === '経理課', a);
    await p.keyboard.type('財務課'); await sleep(150); a = await inp(1);
    ck('そのまま打つと、名前が書き換わる', a.v === '財務課' && await J(p, () => S.lanes[1].name) === '財務課', [a, await J(p, () => S.lanes[1].name)]);
    await p.mouse.click(a.x + 18, a.cy); await sleep(150); a = await inp(1);
    ck('既にフォーカスがある欄をもう一度押すと、押した位置にカーソルを置ける（全選択にしない）', a.focus && a.s === a.e, a);
    await p.keyboard.type('第一'); await sleep(100); a = await inp(1); ck('カーソルの位置に文字が入る（名前の残りは消えない）', a.v.length === 5 && /財|務|課/.test(a.v) && a.v.includes('第一'), a);
    await key(p, 'Tab'); await key(p, 'Tab', 'Shift'); a = await inp(1); ck('Tab で入った時は、これまでどおり全部を選択する', a.focus && a.s === 0 && a.e === a.v.length, a);
    let c = await inp(2); await p.mouse.click(c.x + 18, c.cy); await sleep(150); c = await inp(2);
    ck('別のレーン名の欄を押すと、その欄の全部を選択する', c.focus && c.s === 0 && c.e === c.v.length, c);
  });

  // ── B-8: 機能検索（色・グループ化） ──
  group('監査の修正7: 機能検索の色とグループ化', async (p, ck) => {
    const find = (p, q) => J(p, q => { const ws = cmdNorm(q).split(/\s+/).filter(Boolean); return cmdItems().filter(i => ws.every(w => i.key.includes(w))).map(i => i.text + '｜' + i.where); }, q);
    await setup(p, 'swimlane', FLOW);
    const none = []; for (const w of ['塗りつぶし', '枠線', 'フォントの色']) { const r = await find(p, w); if (!r.includes('色の変え方｜案内')) none.push([w, r]); }
    ck('選択が無い時に「塗りつぶし」「枠線」「フォントの色」で、色の変え方の案内が見つかる', none.length === 0, none);
    ck('選択が無い時に「グループ化」「グループ解除」で、使えない理由のある行が見つかる', (await find(p, 'グループ化')).includes('グループ化｜シェイプを 2 個以上選択すると使えます') && (await find(p, 'グループ解除')).includes('グループ解除｜グループ化したシェイプを選択すると使えます'), [await find(p, 'グループ化'), await find(p, 'グループ解除')]);
    ck('「点線」も見つかる（A-5 と同じ項目）', (await find(p, '点線')).includes('点線にするしかた｜案内'));
    await key(p, 'k', 'Control'); await sleep(150); await p.keyboard.type('塗りつぶし'); await sleep(200); await key(p, 'Enter'); await sleep(200);
    ck('「塗りつぶし」と打って Enter を押すと、選択すると使えることを案内に出す', /選択すると、［書式］の欄で、塗りつぶし・枠線・フォントの色を変えられます/.test(await hintOf(p)), await hintOf(p));
    await key(p, 'k', 'Control'); await sleep(150); await p.keyboard.type('グループ化'); await sleep(200); await key(p, 'Enter'); await sleep(200);
    ck('「グループ化」と打って Enter を押すと、使えない理由を案内に出す', await hintOf(p) === 'シェイプを 2 個以上選択すると使えます', await hintOf(p));
    ck('「並べ替え」「入れ替え」の項目は足さない', (await find(p, '並べ替え')).length === 0 && (await find(p, '入れ替え')).length === 0, [await find(p, '並べ替え'), await find(p, '入れ替え')]);
    // 選択がある時は、本物の項目だけ
    await selSet(p, ['申請', '承認']); await sleep(100); const fill = await find(p, '塗りつぶし'), grp = await find(p, 'グループ化');
    ck('シェイプを選択している時は、本物の項目だけが出る（案内の項目は出さない）', fill.includes('図形の塗りつぶし｜書式') && !fill.includes('色の変え方｜案内') && grp.includes('グループ化｜編集') && !grp.some(x => /^グループ化｜シェイプを/.test(x)), [fill, grp]);
    await setup(p, 'gantt'); const g = await find(p, 'グループ化');
    ck('グループ化を使えない図種（工程表）では、グループ化の行を出さない', g.length === 0, g);
  });
};
