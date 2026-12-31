// T3: 工程表を作る（フェーズ 3・タスク 10 に名前と日付・マイルストーン 1）→ Excel 出力（ダウンロードの呼び出しまで）
//   新しい工程表には見本（フェーズ 3・タスク 6）が入っているので、見本を書き換え、足りないタスク 4 とマイルストーン 1 を足す。
const { main } = require('./lib');
const PH = [['企画・要件定義', '準備'], ['設計・開発', '構築'], ['テスト・リリース', '展開']];
// [今の名称（null＝パレットから足す）, 新しい名称, 開始日, 終了日]
const PLAN = [
  [0, [['要件ヒアリング', '現状調査', '2026/12/02', '2026/12/04'], ['要件定義書作成', '要件整理', '2026/12/07', '2026/12/11'], [null, '業者選定', '2026/12/14', '2026/12/18']]],
  [1, [['基本設計', '設計', '2026/12/21', '2026/12/25'], ['実装', '機器設定', '2027/01/05', '2027/01/08'], [null, 'データ移行', '2027/01/12', '2027/01/15'], [null, '動作確認', '2027/01/18', '2027/01/22']]],
  [2, [['テスト', '操作説明会', '2027/01/25', '2027/01/26'], ['リリース準備', '切り替え', '2027/01/27', '2027/01/28'], [null, '運用開始後の確認', '2027/01/29', '2027/01/30']]]
];
const MS = ['本番切り替え', '2027/01/28'];
main(async A => {
  const { J } = A;
  // 行の中の押す位置（画面の座標）。part: 'name'＝左の欄のタスク名、'low'＝行の下半分（この行の後に入れる）
  const rowPos = (text, part) => J((t, part) => { const w = document.getElementById('canvas-wrap').getBoundingClientRect();
    const c = [...document.querySelectorAll('svg text')].filter(e => e.textContent === t).map(e => e.getBoundingClientRect()).filter(r => r.width > r.height && r.x < w.x + 330 && r.x > w.x).sort((p, q) => q.y - p.y)[0];   // 左の欄の名称（固定表示の写しがあれば下の方＝本体）
    if (!c) return null; return { x: c.x + Math.min(20, c.width / 2), y: part === 'low' ? c.y + c.height / 2 + 42 : c.y + c.height / 2 }; }, text, part);
  const stickyBottom = () => J(() => { const w = document.getElementById('canvas-wrap').getBoundingClientRect(); return w.y + (ganttTopH ? 0 : 0) + (typeof ganttHeadH === 'function' ? 0 : 0); });
  const TOP = await 0;
  // 目的の行が見えていなければスクロールする（一連のスクロール＝1 回）
  const see = async (text, part) => { let q = await rowPos(text, part); if (!q) throw new Error('名称が見つかりません: ' + text); const top = await J(() => { const e = document.getElementById('gstick-top'); const s = e && e.querySelector('svg'); const hd = [...document.querySelectorAll('#g-gantt-top *')].map(x => x.getBoundingClientRect().bottom).filter(b => b > 0); return hd.length ? Math.max(...hd) : 300; });
    if (q.y < top + 8 || q.y > 800) { const dy = q.y - (top + 120); await A.scroll([900, 600], dy, '「' + text + '」の行を表示'); q = await rowPos(text, part); if (q.y < top + 8 || q.y > 800) throw new Error('行を表示できません: ' + text + ' ' + JSON.stringify(q) + ' top=' + top); } return [q.x, q.y]; };
  const date = async (id, v, label) => { const c = await A.pos(id), b = await J(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + 18, r.y + r.height / 2]; }, id); await A.click(b, label + 'の欄'); await A.type(v, label); const got = await J(s => document.querySelector(s).value, id); if (got !== v.replace(/\//g, '-')) throw new Error(label + ' の入力が違う: ' + got + ' ≠ ' + v); };
  const modal = () => J(() => getComputedStyle(document.getElementById('gantt-modal')).display !== 'none');
  const rename = async (cur, name) => { await A.dbl(await see(cur, 'name'), '「' + cur + '」（編集の窓を開く）'); if (!await modal()) throw new Error('窓が開かない: ' + cur); await A.key('a', '名称を全部選ぶ', 'Control'); await A.type(name, '名称'); };

  await A.click('.dtype-card[onclick*="gantt"]', '開始画面［ガントチャート］'); await A.sleep(400);
  for (const [pi, tasks] of PLAN) {
    await rename(PH[pi][0], PH[pi][1]); await A.key('Enter', '［適用］');
    let prev = null;
    for (const [cur, name, s, e] of tasks) {
      if (!cur) { await A.drag('#palette .ps[data-type="gantt_task"]', await see(prev, 'low'), 'パレットの［タスク］を「' + prev + '」の行の下半分へ', { steps: 8, hold: 250 }); }
      await rename(cur || '新規タスク', name); await date('#gm-start', s, '開始日'); await date('#gm-end', e, '終了日'); await A.key('Enter', '［適用］');
      if (await modal()) throw new Error('適用できない: ' + name + ' ' + await J(() => document.getElementById('hint').textContent));
      prev = name;
    }
  }
  // マイルストーン（「切り替え」の後）
  await A.drag('#palette .ps[data-type="gantt_milestone"]', await see('切り替え', 'low'), 'パレットの［マイルストーン］を「切り替え」の行の下半分へ', { steps: 8, hold: 250 });
  await A.shot('T3_ms');
  const msName = await J(() => S.nodes.find(n => n.type === 'gantt_milestone').text);
  await A.dbl(await see(msName, 'name'), '「' + msName + '」（編集の窓を開く）'); await A.shot('T3_msmodal');
  console.log(await J(() => document.getElementById('gantt-modal-fields').innerHTML.replace(/<svg.*?<\/svg>/g, '').slice(0, 1500)));
  await A.key('a', '名称を全部選ぶ', 'Control'); await A.type(MS[0], '名称');
  const did = await J(() => (document.querySelector('#gantt-modal input[type=date]') || {}).id); await date('#' + did, MS[1], '日付'); await A.key('Enter', '［適用］');
  await A.shot('T3_done');
  // Excel
  await A.click('#btn-out', '見出しバー［出力］');
  const [, ms] = await A.timed('Excel 出力', async () => { await A.click('#btn-excel', '［Excel］'); await A.p.waitForFunction(() => __calls.some(c => c.k === 'download'), { timeout: 60000 }); });
  const res = await J(() => ({ nodes: S.nodes.map(n => [n.type.slice(6), n.text, n.startDate || n.date || '', n.endDate || '', n.phaseId ? S.nodes.find(p => p.id === n.phaseId).text : '']), calls: __calls, hint: document.getElementById('hint').textContent }));
  const t = res.nodes.filter(n => n[0] === 'task'), ok = t.length === 10 && t.every(n => PLAN.some(([pi, ts]) => ts.some(x => x[1] === n[1] && x[2].replace(/\//g, '-') === n[2] && x[3].replace(/\//g, '-') === n[3] && PH[pi][1] === n[4]))) && res.nodes.filter(n => n[0] === 'summary').map(n => n[1]).join() === '準備,構築,展開' && res.nodes.some(n => n[0] === 'milestone' && n[1] === MS[0]) && res.calls.some(c => c.k === 'download' && /\.xlsx$/.test(c.name));
  console.log(JSON.stringify(res), 'Excel まで ' + ms + 'ms', '完了の状態: ' + (ok ? '満たした' : '満たしていない'));
  A.write('T3', { result: res, ok, excelMs: ms });
});
