// 全体監査（v9.2.6）の指摘の修正（v9.2.7）の画面の試験。uitest.js から読み込む
//   第 1 回（監査役 A）: A-1 接続モードの Esc・A-2 接続の途中の選択欄の Esc・A-3 シーケンス図の案内・A-5 機能検索の検索語・
//   A-7 レーンの外に置こうとした時の案内・A-8 押せない［発表表示］の理由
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
};
