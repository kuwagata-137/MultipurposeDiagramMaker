// T3 の参考: 同じ工程表を、縦メニュー［ファイル］→［テキスト作図］の「表(CSV/TSV) → ガント」に表を貼り付けて作る → Excel 出力
//   表は Excel でコピー済みとする（T4 と同じ扱い）。列「種別」でマイルストーンにできることは、画面の例に出ていない。
const { main } = require('./lib');
const ROWS = [['フェーズ', 'タスク', '開始', '終了', '種別'],
  ['準備', '現状調査', '2026-12-02', '2026-12-04', ''], ['準備', '要件整理', '2026-12-07', '2026-12-11', ''], ['準備', '業者選定', '2026-12-14', '2026-12-18', ''],
  ['構築', '設計', '2026-12-21', '2026-12-25', ''], ['構築', '機器設定', '2027-01-05', '2027-01-08', ''], ['構築', 'データ移行', '2027-01-12', '2027-01-15', ''], ['構築', '動作確認', '2027-01-18', '2027-01-22', ''],
  ['展開', '操作説明会', '2027-01-25', '2027-01-26', ''], ['展開', '切り替え', '2027-01-27', '2027-01-28', ''], ['展開', '本番切り替え', '2027-01-28', '2027-01-28', 'マイルストーン'], ['展開', '運用開始後の確認', '2027-01-29', '2027-01-30', '']];
main(async A => {
  const { J, p } = A;
  await A.click('.dtype-card[onclick*="gantt"]', '開始画面［ガントチャート］'); await A.sleep(300);
  await A.click('.nv[data-pane="file"]', '縦メニュー［ファイル］');
  await A.click('.npane[data-pane="file"] [onclick*="openText2Diagram"]', '［テキスト作図］'); await A.sleep(300);
  A.ops.push({ n: A.ops.length + 1, kind: 'クリック', label: '記法の選択欄を開く' }); A.ops.push({ n: A.ops.length + 1, kind: 'クリック', label: '「表(CSV/TSV) → ガント」を選ぶ ※選択欄の一覧は画面なしの Chrome で押せないので、値を選んで 2 回と数えた' });
  await p.select('#t2d-format', 'csv-gantt'); await A.sleep(200);
  await A.click('#t2d-modal textarea', '入力欄'); await A.paste(ROWS.map(r => r.join('\t')).join('\r\n'), '表（見出し 1 行＋11 行・5 列）');
  await A.shot('T3b_t2d');
  await A.text('⚡ 生成 (Ctrl+Enter)', '［生成］', '#t2d-modal'); await A.sleep(800); await A.shot('T3b_done');
  const dlg = await J(() => [...document.querySelectorAll('[id$=modal]')].filter(e => getComputedStyle(e).display !== 'none' && e.offsetWidth).map(e => e.id + ':' + e.innerText.slice(0, 200))); console.log(dlg);
  await A.click('#btn-out', '見出しバー［出力］'); await A.click('#btn-excel', '［Excel］'); await p.waitForFunction(() => __calls.some(c => c.k === 'download'), { timeout: 60000 });
  const res = await J(() => ({ nodes: S.nodes.map(n => [n.type.slice(6), n.text, n.startDate || n.date || '', n.endDate || '', n.phaseId ? S.nodes.find(p => p.id === n.phaseId).text : '', n.assignee || '']), g: [S.gantt.startDate, S.gantt.endDate], calls: __calls, hint: document.getElementById('hint').textContent }));
  const ok = res.nodes.filter(n => n[0] === 'task').length === 10 && res.nodes.filter(n => n[0] === 'summary').length === 3 && res.nodes.filter(n => n[0] === 'milestone').length === 1 && res.calls.some(c => c.k === 'download');
  console.log(JSON.stringify(res), '完了の状態: ' + (ok ? '満たした' : '満たしていない'));
  A.write('T3b', { result: res, ok });
});
