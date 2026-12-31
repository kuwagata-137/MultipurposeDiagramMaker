// T1: スイムレーン図を新しく作る（レーン 4 本・開始と終了・工程 10 個・判断 1 個と分岐 2 本のラベル・全部を接続）→ 上書き保存（保存先を選ぶ直前まで）
//   実行: リポジトリのルートで node screenshots/audit_v924/B/T1.js
const { main } = require('./lib');
const LANES = ['申請者', '所属長', '総務課', '経理課'];
main(async A => {
  const { J } = A;
  const st = () => J(() => ({ n: S.nodes.length, e: S.edges.length, top: document.getElementById('canvas-wrap').scrollTop, menu: !!document.querySelector('.flow-menu'), ed: svgEditorActive() }));
  const laneAt = (i, y) => J((i, y) => { const r = document.getElementById('diagram-svg').getBoundingClientRect(); let x = 0; for (let k = 0; k < i; k++) x += S.lanes[k].w; return [r.x + (x + S.lanes[i].w / 2) * zoomLevel, r.y + y * zoomLevel]; }, i, y);
  const plus = async (text, side) => { const r = await J(t => flowClient(S.nodes.find(n => n.text === t)), text), cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
    const at = { bottom: [cx, r.bottom + 12], right: [r.right + 12, cy], left: [r.left - 12, cy] }[side]; await A.p.mouse.move(cx, cy, { steps: 3 }); await A.p.mouse.move(at[0], at[1], { steps: 4 }); await A.sleep(150); return at; };
  const nodeAt = text => J(t => { const r = flowClient(S.nodes.find(n => n.text === t)); return [(r.left + r.right) / 2, (r.top + r.bottom) / 2]; }, text);
  const edgeMid = (a, b) => J((a, b) => { const id = x => S.nodes.find(n => n.text === x).id, ed = S.edges.find(q => q.from === id(a) && q.to === id(b)), m = polyAt(_edgeRouteCache[ed.id].wps, .5), r = document.getElementById('diagram-svg').getBoundingClientRect(); return [r.left + m[0] * zoomLevel, r.top + m[1] * zoomLevel]; }, a, b);
  const step = async (k, name, laneKeys = []) => { for (const lk of laneKeys) await A.key(lk, '作成先レーンを変更'); await A.key(k, '次の工程の種類'); await A.type(name, '名称'); await A.key('Enter', '名称を確定'); };

  // 1. 図種
  await A.click('.dtype-card[onclick*="swimlane"]', '開始画面［スイムレーン図］'); await A.sleep(300);
  // 2. レーン 4 本に名前
  await A.click('.nv[data-pane="lane"]', '縦メニュー［レーン］');
  await A.click('#add-lane-btn', '［＋ レーンを追加］');
  for (let i = 0; i < 4; i++) { await A.click('#lane-list .lr:nth-child(' + (i + 1) + ') .lname', 'レーン' + (i + 1) + ' の名前の欄（3 回押して全部選ぶ）', { count: 3 }); await A.type(LANES[i], 'レーン名'); }
  // 3. 開始
  await A.click('.nv[data-pane="shape"]', '縦メニュー［シェイプ］');
  await A.drag('#ps-terminal', await laneAt(0, 120), 'パレットの［開始/終了］を「申請者」へ');
  A.note('迷った', '置いた直後に名称を「開始」に直すと、シェイプが選択されたままになり ○＋ が出ない（何もない所を押して選択を外す 1 回が要る）。最短の手順では、名称の変更を最後に回した');
  // 4. 連続作図（○＋ → 種類 → 名称 → Enter）
  await A.click(await plus('開始/終了', 'bottom'), '開始/終了の下の ○＋');
  await step('1', '申請書を作成'); await step('1', '所属長に提出');
  await step('1', '内容を確認', ['ArrowRight']); await step('3', '承認するか');
  await step('1', '承認を記録'); await step('1', '申請を受付', ['ArrowRight']); await step('1', '見積を取得'); await step('1', '発注');
  await step('1', '請求書を確認', ['ArrowRight']); await step('1', '支払処理'); await step('4', '終了'); await A.shot('T1_a');
  console.log('連続作図の後', JSON.stringify(await st()));
  await A.key('Escape', '連続作図を終了');
  await A.shot('T1_b');
  // 5. 分岐（いいえ → 差し戻し → 申請書を作成 へ戻る）
  const top = (await st()).top;
  if (top > 0 || (await nodeAt('承認するか'))[1] < 120) { await A.scroll([700, 400], -3000, '図を上へ戻す（判断を表示）'); }
  await A.click(await plus('承認するか', 'left'), '判断の左の ○＋');
  await step('1', '差し戻しを連絡', ['ArrowLeft']);
  await A.shot('T1_c');
  await A.click('.flow-menu [data-act="link"]', '［既存シェイプに接続］');
  await A.click(await nodeAt('申請書を作成'), '接続先「申請書を作成」');
  console.log('分岐の後', JSON.stringify(await st()), await J(() => document.getElementById('hint').textContent));
  // 6. 分岐のラベル
  await A.dbl(await edgeMid('承認するか', '承認を記録'), '判断→承認を記録 の線'); await A.type('はい', 'ラベル'); await A.key('Enter', 'ラベルを確定');
  await A.dbl(await edgeMid('承認するか', '差し戻しを連絡'), '判断→差し戻しを連絡 の線'); await A.type('いいえ', 'ラベル'); await A.key('Enter', 'ラベルを確定');
  await A.dbl(await nodeAt('開始/終了'), '最初の開始/終了（文字の編集）'); await A.type('開始', '名称'); await A.key('Enter', '名称を確定');
  await A.shot('T1_d' + (process.env.W || ''));
  // 7. 上書き保存
  await A.click('#btn-save', '見出しバー［保存］'); await A.sleep(500);
  await A.shot('T1_e');
  const calls = await J(() => __calls), res = await J(() => ({ lanes: S.lanes.map(l => l.name), nodes: S.nodes.map(n => n.type + ':' + n.text), edges: S.edges.map(e => { const t = id => S.nodes.find(n => n.id === id).text; return t(e.from) + '→' + t(e.to) + (e.label ? '（' + e.label + '）' : ''); }), check: diagramCheck().map(c => c.kind + ':' + c.message), hint: document.getElementById('hint').textContent, dlg: [...document.querySelectorAll('[id$="modal"],.dlg')].filter(e => e.offsetParent).map(e => e.id) }));
  console.log(JSON.stringify(res, null, 1), JSON.stringify(calls));
  const ok = res.lanes.join() === LANES.join() && res.nodes.length === 13 && res.edges.length === 13 && res.edges.filter(e => /（/.test(e)).length === 2 && calls.some(c => c.k === 'savePicker');
  console.log('完了の状態: ' + (ok ? '満たした' : '満たしていない'));
  A.write(process.env.W ? 'T1_' + process.env.W : 'T1', { result: res, calls, ok });
});
