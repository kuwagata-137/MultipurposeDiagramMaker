// T5: マインドマップで論点を 15 個並べ（3 階層）、対策 3 件から工程表を作る（工程表が表示されるまで）
//   実行: node screenshots/audit_v924/B/T5.js        … 画面に表示されている操作（パレットからドラッグ）だけ
//         node screenshots/audit_v924/B/T5.js keys   … Tab（子を追加）と Enter（同じ階層に追加）を使う（縦メニュー［操作一覧］を開かないと分からない）
const { main } = require('./lib');
const KEYS = process.argv[2] === 'keys';
const ROOT = '残業の削減';
// [名称, 上位, 種類]
const TREE = [['業務量', ROOT, 't'], ['定例会議が多い', '業務量', 't'], ['会議を隔週にする', '定例会議が多い', 'a'], ['手入力が多い', '業務量', 't'], ['入力を自動化する', '手入力が多い', 'a'],
  ['人員', ROOT, 't'], ['欠員が出ている', '人員', 't'], ['担当が偏っている', '人員', 't'], ['業務を分担し直す', '担当が偏っている', 'a'],
  ['進め方', ROOT, 't'], ['手戻りが多い', '進め方', 't'], ['承認に時間がかかる', '進め方', 't'],
  ['環境', ROOT, 't'], ['パソコンが遅い', '環境', 't'], ['資料が探しにくい', '環境', 't']];
main(async A => {
  const { J } = A;
  const pal = t => '#palette .ps[data-type="' + (t === 'a' ? 'mind_action' : 'mind_topic') + '"]';
  const nodeAt = text => J(t => { const n = S.nodes.find(x => x.text === t); const r = document.querySelector('#g-nodes [data-nid="' + n.id + '"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, text);
  const sel = () => J(() => S.sel.length === 1 ? S.nodes.find(n => n.id === S.sel[0]).text : null);
  const parentOf = t => J(t => { const n = S.nodes.find(x => x.text === t), e = S.edges.find(e => e.to === n.id); return e ? S.nodes.find(x => x.id === e.from).text : (n.parentId ? S.nodes.find(x => x.id === n.parentId).text : null); }, t);
  await A.click('.dtype-card[onclick*="mindmap"]', '開始画面［マインドマップ］'); await A.sleep(400);
  await A.dbl(await A.mid('#g-nodes [data-nid]'), '中心トピック（文字の編集）'); await A.type(ROOT, '名称'); await A.key('Enter', '名称を確定');
  let i = 0, last = ROOT;
  for (const [name, up, kind] of TREE) {
    if (KEYS) {
      const cur = await sel();
      if (cur === up) await A.key('Tab', '子を追加');
      else if (cur && await parentOf(cur) === up) await A.key('Enter', '同じ階層に追加');
      else { await A.click(await nodeAt(up), '上位「' + up + '」を選択'); await A.key('Tab', '子を追加'); }
      await A.type(name, '名称'); await A.key('Enter', '名称を確定');
      if (kind === 'a') { await A.click('.quick-fmt [data-q="type"]', '簡易書式［種類変更］'); await A.text('対策', '［対策］', '.uimenu.ui-dyn'); }
    } else {
      if (await sel() !== up) await A.click(await nodeAt(up), '上位「' + up + '」を選択');
      const before = await J(() => S.nodes.map(n => n.id));
      const to = [230 + (i % 2) * 190, 110 + Math.floor(i / 2) * 84]; i++;
      await A.drag(pal(kind), to, 'パレットの［' + (kind === 'a' ? '対策' : '問題') + '］を図の空いている所へ', { steps: 8, hold: 150 });
      const nb = await J(b => { const n = S.nodes.find(n => !b.includes(n.id)); const r = document.querySelector('#g-nodes [data-nid="' + n.id + '"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, before);
      await A.dbl(nb, '置いたノード（文字の編集）'); await A.type(name, '名称'); await A.key('Enter', '名称を確定');
    }
  }
  await A.shot('T5_tree' + (KEYS ? '_keys' : ''));
  if (!KEYS) { await A.click('#btn-arrange', '見出しバー［整列］'); await A.sleep(400); await A.shot('T5_arranged'); }
  const tree = await J(() => S.nodes.map(n => { const e = S.edges.find(e => e.to === n.id); return [n.type.slice(5), n.text, e ? S.nodes.find(x => x.id === e.from).text : (n.parentId ? S.nodes.find(x => x.id === n.parentId).text : '')]; }));
  // 対策一覧 → 工程表
  await A.click('#dock-tabs [data-tab="task"]', '右側の欄［対策一覧］'); await A.sleep(300);
  await A.text('工程表を作成', '対策一覧［工程表を作成］', '#task-pane'); await A.sleep(500); await A.shot('T5_plan');
  await A.click('#mind-plan-modal [data-b="工程表を作成"]', '窓［工程表を作成］'); await A.sleep(700); await A.shot('T5_after');
  let s = await J(() => ({ type: S.diagramType, msg: (document.querySelector('#mind-plan-modal .msg') || {}).textContent, dlg: [...document.querySelectorAll('[id$=modal]')].filter(e => getComputedStyle(e).display !== 'none' && e.offsetWidth).map(e => e.id + ':' + e.innerText.slice(0, 300)) }));
  console.log(JSON.stringify(s));
  if (s.dlg.some(d => d.startsWith('save4'))) { await A.click('#save4-discard', '確認の窓［保存しない］'); await A.sleep(700); }
  await A.shot('T5_gantt' + (KEYS ? '_keys' : ''));
  const res = await J(() => ({ type: S.diagramType, nodes: S.nodes.map(n => [n.type, n.text, n.startDate || '', n.endDate || '']), name: S_diagramName, hint: document.getElementById('hint').textContent }));
  const want = TREE.every(([n, u, k]) => tree.some(t => t[1] === n && t[2] === u && t[0] === (k === 'a' ? 'action' : 'topic')));
  const ok = want && tree.length === 16 && res.type === 'gantt' && res.nodes.filter(n => n[0] === 'gantt_task').length === 3;
  console.log(JSON.stringify(tree), JSON.stringify(res), '完了の状態: ' + (ok ? '満たした' : '満たしていない'));
  A.write(KEYS ? 'T5_keys' : 'T5', { tree, result: res, ok });
});
