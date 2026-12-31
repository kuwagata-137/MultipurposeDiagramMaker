// T2: 保存した業務フロー（data/mid_swimlane.html）を開き、途中に工程を 1 つ足して名前を付け、印刷する（印刷のウィンドウを開く呼び出しまで）
const { main, R } = require('./lib');
const fs = require('fs'), path = require('path');
const f = async A => {
  const { J } = A;
  const edgeMid = (a, b) => J((a, b) => { const id = x => S.nodes.find(n => n.text === x).id, ed = S.edges.find(q => q.from === id(a) && q.to === id(b)), m = polyAt(_edgeRouteCache[ed.id].wps, .5), r = document.getElementById('diagram-svg').getBoundingClientRect(); return [r.left + m[0] * zoomLevel, r.top + m[1] * zoomLevel]; }, a, b);
  const nodeAt = text => J(t => { const r = flowClient(S.nodes.find(n => n.text === t)); return [(r.left + r.right) / 2, (r.top + r.bottom) / 2]; }, text);
  await A.click('#new-modal button[onclick="openImportFile()"]', '開始画面［ファイルを開く］');
  A.ops.push({ n: A.ops.length + 1, kind: 'クリック', label: '（Windows の選択画面）mid_swimlane.html を選んで開く ※本物の画面は開けないので、ファイルを渡して 1 回と数えた' });
  await A.p.waitForFunction(() => S.nodes.length === 13, { timeout: 20000 }); await A.sleep(400);
  await A.drag('#ps-rect', await edgeMid('発注先の選定', '発注'), 'パレットの［プロセス］を「発注先の選定→発注」の線の上へ（途中に挿入）', { steps: 8, hold: 200 });
  await A.dbl(await nodeAt('プロセス'), '挿入した工程（文字の編集）'); await A.type('相見積の取得', '名称'); await A.key('Enter', '名称を確定');
  await A.click('#btn-out', '見出しバー［出力］');
  const [, ms] = await A.timed('印刷', async () => { await A.click('#menu-out button[onclick*="expPDF"]', '［印刷 (PDF)］'); await A.p.waitForFunction(() => __calls.some(c => c.k === 'window.open' && c.len > 2000), { timeout: 60000 }); });
  await A.sleep(300); await A.shot('T2_end');
  const res = await J(() => ({ nodes: S.nodes.length, edges: S.edges.map(e => { const t = id => S.nodes.find(n => n.id === id).text; return t(e.from) + '→' + t(e.to); }), calls: __calls, hint: document.getElementById('hint').textContent }));
  const ok = res.nodes === 14 && res.edges.includes('発注先の選定→相見積の取得') && res.edges.includes('相見積の取得→発注') && res.calls.some(c => c.k === 'window.open' && c.len > 2000);
  console.log(JSON.stringify(res), '印刷まで ' + ms + 'ms', '完了の状態: ' + (ok ? '満たした' : '満たしていない'));
  A.write('T2', { result: res, ok, printMs: ms });
};
f.opt = { openFile: { name: 'mid_swimlane.html', html: fs.readFileSync(path.join(R, 'screenshots/audit_v924/data/mid_swimlane.html'), 'utf8') } };
main(f);
