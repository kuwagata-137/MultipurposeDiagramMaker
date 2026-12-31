// T4: 樹状図で組織図を作る（一覧編集に 10 人分の表を貼り付ける）→ PNG 出力（ダウンロードの呼び出しまで）
//   表は Excel でコピー済みとする（コピーはアプリの外の操作なので数えない）。氏名は架空。
const { main } = require('./lib');
const TABLE = [['氏名', '役職', '上司', '部門'],
  ['青木 一郎', '部長', '', '総務部'], ['石田 二葉', '課長', '青木 一郎', '総務課'], ['上野 三奈', '課長', '青木 一郎', '経理課'],
  ['江川 四郎', '係長', '石田 二葉', '総務課'], ['大森 五月', '主任', '江川 四郎', '総務課'], ['加藤 六花', '担当', '江川 四郎', '総務課'], ['木下 七海', '担当', '石田 二葉', '総務課'],
  ['久保 八重', '係長', '上野 三奈', '経理課'], ['小林 九郎', '担当', '久保 八重', '経理課'], ['佐野 十和', '担当', '久保 八重', '経理課']].map(r => r.join('\t')).join('\r\n');
main(async A => {
  const { J } = A;
  await A.click('.dtype-card[onclick*="orgchart"]', '開始画面［樹状図］'); await A.sleep(400);
  await A.click('#btn-org-sheet', 'サイドバー［一覧編集］'); await A.sleep(300);
  await A.text('Excel から貼り付け', '一覧編集［Excel から貼り付け］', '#sheet-head'); await A.sleep(300);
  await A.paste(TABLE, '貼り付け欄に 10 人分の表（見出し 1 行＋10 行・4 列）'); await A.sleep(300);
  await A.shot('T4_preview');
  console.log(await J(() => document.querySelector('.org-paste').innerText.slice(0, 600)));
  await A.text('反映', '［反映］', '.org-paste, #dlg-modal, body'); await A.sleep(600);
  await A.shot('T4_done');
  await A.click('#btn-out', '見出しバー［出力］');
  const [, ms] = await A.timed('PNG 出力', async () => { await A.click('#menu-out button[onclick*="expPNG"]', '［PNG］'); await A.p.waitForFunction(() => __calls.some(c => c.k === 'download'), { timeout: 60000 }); });
  const res = await J(() => ({ rows: orgRows().map(r => [r.name, r.title, r.up ? orgRows().find(x => x.id === r.up || x === r.up) && 1 : 0, r.dept]), n: S.nodes.length, e: S.edges.length, calls: __calls, hint: document.getElementById('hint').textContent, overlap: (() => { const r = S.nodes.filter(n => !isGroupType(n.type)); let c = 0; r.forEach((a, i) => r.slice(i + 1).forEach(b => { if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) c++; })); return c; })(), size: [SVG_W, SVG_H] }));
  const ok = res.rows.length === 10 && res.e === 9 && res.overlap === 0 && res.calls.some(c => c.k === 'download' && /\.png$/.test(c.name));
  console.log(JSON.stringify(res), 'PNG まで ' + ms + 'ms', '完了の状態: ' + (ok ? '満たした' : '満たしていない'));
  A.write('T4', { result: res, ok, pngMs: ms });
});
