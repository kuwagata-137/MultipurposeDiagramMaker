// 監査用の架空の図を 5 本作る（screenshots/audit_v924/data/）。
//   実行: リポジトリのルートで node 開発資料/監査/台本/make-data.js [swim|mid|gantt|org|mind …]（省くと 5 本とも）
//   ブラウザは 1 つだけ。画面に表示しない別のデスクトップで動く（test-browser.js を読み込むだけで働く）。
'use strict';
const path = require('path'), fs = require('fs');
const { pathToFileURL } = require('url');
const R = path.resolve(__dirname, '..', '..', '..');
const { launchChrome, killChrome, cleanUp, exitNow } = require(path.join(R, 'MCPサーバー/test/test-browser'));
const { appPath } = require(path.join(R, 'MCPサーバー/lib/app'));
const TMP = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mdm-audit-'));
const OUT = path.join(R, 'screenshots', 'audit_v924', 'data');
const ONLY = process.argv.slice(2);
const want = k => !ONLY.length || ONLY.includes(k);
const notes = [];   // 気づいたこと
let p;

const J = (f, ...a) => p.evaluate(f, ...a);
const run = async (command, args, soft) => {
  const r = await J((c, a) => MDM.run(c, a), command, args || {});
  if (!r.ok) { const m = '命令が失敗: ' + command + ' → ' + r.error; if (soft) { notes.push(m); console.log('  ! ' + m); return null; } throw new Error(m + '\n' + JSON.stringify(args).slice(0, 400)); }
  return r.result;
};
const apply = async ops => { const r = await run('ops.apply', { ops }); return r.refs || r; };
const nodes = () => J(() => S.nodes.map(n => ({ id: n.id, type: n.type, text: n.text, x: n.x, y: n.y, w: n.w, h: n.h, lid: n.lid })));
const stat = () => J(() => { const c = {}; S.nodes.forEach(n => { c[n.type] = (c[n.type] || 0) + 1; }); return { type: S.diagramType, nodes: S.nodes.length, edges: S.edges.length, lanes: S.lanes.length, byType: c, w: SVG_W, h: SVG_H }; });

// 保存 → 別の図にしてから読み込み直す → 件数を比べる → PNG と確認用の縮小画像
async function saveCheck(file, name) {
  const before = await stat();
  const html = await run('doc.saveHtml', { name, markSaved: true });
  const text = typeof html === 'string' ? html : html.html;
  fs.writeFileSync(path.join(OUT, file + '.html'), text);
  await run('doc.new', { type: 'flowchart', force: true });
  await run('doc.importHtml', { html: text, force: true });
  const after = await stat();
  const same = JSON.stringify(before) === JSON.stringify(after);
  // シェイプどうしの重なり（グループ枠・複数レーン系・ガントを除く。重ね置きと工程は 4px 以上の重なりだけ）
  after.overlaps = await J(() => { if (S.diagramType === 'gantt') return []; const ns = S.nodes.filter(n => !/group|crosslane/.test(n.type)), out = []; for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) { const a = ns[i], b = ns[j]; if (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 4 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 4) out.push(a.text + ' × ' + b.text); } return out; });
  after.outside = await J(() => S.nodes.filter(n => n.x < 0 || n.y < 0 || n.x + n.w > SVG_W || n.y + n.h > SVG_H).map(n => n.text));
  if (!same) notes.push(file + ': 読み込み直すと件数が違う ' + JSON.stringify(before) + ' → ' + JSON.stringify(after));
  const png = await run('export.png', {}, true);
  let tiles = 0;
  if (png) {
    const b64 = typeof png === 'string' ? png : (png.base64 || png.data || png.png);
    fs.writeFileSync(path.join(OUT, file + '.png'), Buffer.from(b64.replace(/^data:image\/png;base64,/, ''), 'base64'));
    // 確認用: 幅 1500px に縮め、縦 1900px ごとに切る
    const parts = await J(async b => {
      const img = new Image(); await new Promise((ok, ng) => { img.onload = ok; img.onerror = () => ng(new Error('PNG を読めません')); img.src = b.startsWith('data:') ? b : 'data:image/png;base64,' + b; });
      const sc = Math.min(1, 1500 / img.width), out = [], th = 1900;
      for (let y = 0; y < img.height * sc; y += th) { const c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.min(th, Math.ceil(img.height * sc - y)); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, y / sc, img.width, c.height / sc, 0, 0, c.width, c.height); out.push(c.toDataURL('image/png').split(',')[1]); }
      return { size: [img.width, img.height], out };
    }, b64);
    parts.out.forEach((t, i) => fs.writeFileSync(path.join(OUT, file + '_view' + (i + 1) + '.png'), Buffer.from(t, 'base64')));
    tiles = parts.out.length; after.png = parts.size;
  }
  console.log('■ ' + file + '.html  ' + (same ? '読み込み直しても件数が同じ' : '★件数が違う') + '  ' + JSON.stringify(after) + '  確認用の画像 ' + tiles + ' 枚  ' + Math.round(text.length / 1024) + 'KB');
  return after;
}

// ───────── 1. 大きいスイムレーン図 ─────────
const LANES = ['営業課', '営業事務', '工事課', '資材課', '総務課', '経理課', '部長', '社長'];
const TY = { r: 'rect', n: 'note', d: 'diamond', s: 'sys_input', t: 'terminal', sn: 'sys_input_desc' };
// [キー, レーン, 種類, 文字, {f:['前のキー:ラベル'…]（省くと 1 つ前）, b:'戻り先:ラベル', n:説明}]
const PH = [
  { name: '① 引合・見積・受注', steps: [
    ['a1', 0, 't', '開始', { f: [] }], ['a2', 0, 'r', '引合の受付'], ['a3', 0, 's', '顧客情報の登録'], ['a4', 1, 'n', '案件台帳の起票', { n: '案件番号を採番する' }],
    ['a5', 2, 'r', '現地調査', { f: ['a4'] }], ['a6', 3, 'r', '資材の概算見積', { f: ['a4'] }], ['a7', 2, 'n', '工事費の積算', { f: ['a5', 'a6'], n: '積算基準書に基づく' }],
    ['a8', 1, 'r', '見積書の作成'], ['a9', 0, 'r', '見積内容の確認'], ['a10', 6, 'd', '300万円以上か'],
    ['a11', 7, 'r', '社長決裁', { f: ['a10:はい'] }], ['a12', 6, 'r', '部長承認', { f: ['a10:いいえ'] }], ['a13', 6, 'd', '承認されたか', { f: ['a11', 'a12'], b: 'a8:差戻し' }],
    ['a14', 1, 's', '見積書の発行登録', { f: ['a13:承認'] }], ['a15', 0, 'r', '見積書の提出'], ['a16', 0, 'd', '受注できたか'],
    ['a17', 0, 'r', '失注理由の記録', { f: ['a16:いいえ'] }], ['a18', 1, 'r', '案件台帳の更新（失注）'],
    ['a19', 0, 'r', '注文書の受領', { f: ['a16:はい'] }], ['a20', 1, 's', '受注登録'], ['a21', 1, 'r', '受注確認書の送付'],
    ['a22', 4, 'r', '与信情報の確認', { f: ['a20'] }], ['a23', 5, 'r', '取引先口座の登録'], ['a24', 1, 'n', '受注案件の引継ぎ', { f: ['a21', 'a23'], n: '工事課・資材課へ' }]],
    x: ['a3:a8:顧客情報', 'a4:a9:案件番号', 'a7:a10:積算額', 'a9:a14', 'a15:a19', 'a20:a24:受注情報', 'a6:a8'] },
  { name: '② 契約・社内申請', steps: [
    ['b1', 1, 'r', '契約書案の作成', { f: [] }], ['b2', 4, 'r', '契約条項の確認'], ['b3', 4, 'd', '標準の契約か'],
    ['b4', 4, 'n', '法務確認の依頼', { f: ['b3:いいえ'], n: '顧問弁護士へ送付' }], ['b5', 1, 'r', '契約書の修正'], ['b6', 1, 'r', '稟議書の起票', { f: ['b3:はい', 'b5'] }],
    ['b7', 1, 's', 'ワークフロー申請'], ['b8', 6, 'r', '部長審査'], ['b9', 6, 'd', '承認か', { b: 'b6:差戻し' }],
    ['b10', 5, 'r', '予算の確認', { f: ['b9:承認'] }], ['b11', 5, 'd', '予算内か', { b: 'b6:予算超過' }], ['b12', 7, 'r', '社長決裁', { f: ['b11:はい'] }],
    ['b13', 7, 'd', '決裁されたか', { b: 'b8:再審査' }], ['b14', 4, 'r', '契約書の押印', { f: ['b13:決裁'] }], ['b15', 4, 's', '押印台帳の記録'],
    ['b16', 1, 'r', '契約書の送付'], ['b17', 0, 'r', '顧客の押印を回収'], ['b18', 4, 'n', '契約書の保管', { n: '原本は金庫・写しを共有' }],
    ['b19', 1, 's', '契約情報の登録', { f: ['b17'] }], ['b20', 5, 'r', '前受金の請求準備', { f: ['b19'] }], ['b21', 2, 'r', '工事担当者の決定', { f: ['b19'] }],
    ['b22', 3, 'r', '資材手配の予告', { f: ['b19'] }], ['b23', 2, 'n', '着工準備の開始', { f: ['b18', 'b20', 'b21', 'b22'], n: '工程表の作成へ' }]],
    x: ['b1:b6:契約書案', 'b2:b14', 'b7:b10', 'b8:b12', 'b14:b16:押印済み', 'b16:b19', 'b15:b18'] },
  { name: '③ 工事手配・施工', steps: [
    ['c1', 2, 'n', '実行予算の作成', { f: [], n: '原価管理表に入力' }], ['c2', 6, 'd', '予算は承認か', { b: 'c1:差戻し' }], ['c3', 2, 'r', '工程表の作成', { f: ['c2:承認'] }],
    ['c4', 3, 'r', '資材の発注依頼'], ['c5', 3, 's', '発注登録'], ['c6', 3, 'd', '10万円以上か'], ['c7', 6, 'r', '発注の承認', { f: ['c6:はい'] }],
    ['c8', 3, 'r', '注文書の発行', { f: ['c6:いいえ', 'c7'] }], ['c9', 2, 'r', '協力会社の手配', { f: ['c3'] }], ['c10', 4, 'r', '安全書類の確認'],
    ['c11', 4, 'd', '書類に不備はないか', { b: 'c9:不備あり' }], ['c12', 2, 'r', '着工前打合せ', { f: ['c11:なし', 'c8'] }], ['c13', 0, 'r', '顧客へ着工日の連絡'],
    ['c14', 2, 'r', '着工', { f: ['c12'] }], ['c15', 3, 'r', '資材の納品・検品'], ['c16', 3, 'd', '数量・品質は合格か', { b: 'c5:再発注' }],
    ['c17', 3, 's', '入庫登録', { f: ['c16:合格'] }], ['c18', 2, 'n', '施工', { f: ['c14', 'c17'], n: '日報を毎日記録' }], ['c19', 2, 's', '工事日報の入力'],
    ['c20', 2, 'd', '追加工事はあるか'], ['c21', 0, 'r', '追加見積の提示', { f: ['c20:あり'] }], ['c22', 0, 'd', '顧客は了承か', { b: 'c18:了承' }],
    ['c23', 2, 'r', '社内検査', { f: ['c20:なし', 'c22:見送り'] }], ['c24', 2, 'd', '検査は合格か', { b: 'c18:手直し' }], ['c25', 0, 'r', '顧客立会い検査', { f: ['c24:合格'] }],
    ['c26', 2, 'r', '完了報告書の作成', { f: ['c25', 'c13'] }]],
    x: ['c1:c3', 'c3:c12:工程表', 'c5:c8', 'c9:c14', 'c10:c12', 'c15:c18', 'c19:c23:日報', 'c12:c15'] },
  { name: '④ 検収・請求・支払', steps: [
    ['d1', 0, 'r', '引渡し・検収書の受領', { f: [] }], ['d2', 1, 's', '売上計上の登録'], ['d3', 2, 'r', '原価の集計', { f: ['d1'] }], ['d4', 3, 'r', '残資材の返品処理', { f: ['d1'] }],
    ['d5', 5, 'n', '原価の確定', { f: ['d3', 'd4'], n: '実行予算と比較する' }], ['d6', 5, 'd', '原価超過か'], ['d7', 6, 'r', '超過理由の確認', { f: ['d6:はい'] }],
    ['d8', 1, 'r', '請求書の作成', { f: ['d2', 'd6:いいえ', 'd7'] }], ['d9', 1, 's', '請求データの登録'], ['d10', 5, 'r', '請求内容の確認'],
    ['d11', 5, 'd', '内容は正しいか', { b: 'd8:修正' }], ['d12', 6, 'r', '請求書の承認', { f: ['d11:はい'] }], ['d13', 4, 'r', '請求書の押印'], ['d14', 1, 'r', '請求書の送付'],
    ['d15', 0, 'r', '顧客へ送付の連絡'], ['d16', 5, 's', '売掛金の計上', { f: ['d14'] }], ['d17', 3, 'r', '仕入請求書の受領', { f: ['d4'] }], ['d18', 5, 'r', '仕入請求書の照合'],
    ['d19', 5, 'd', '発注と一致するか', { b: 'd17:問合せ' }], ['d20', 5, 's', '買掛金の計上', { f: ['d19:一致'] }], ['d21', 6, 'r', '支払の承認'], ['d22', 5, 'r', '振込データの作成'],
    ['d23', 7, 'r', '支払の最終承認'], ['d24', 5, 'n', '支払の実行', { n: '毎月25日' }], ['d25', 1, 'r', '請求台帳の更新', { f: ['d15', 'd16', 'd24'] }]],
    x: ['d2:d9', 'd5:d8:確定原価', 'd9:d14', 'd10:d12', 'd13:d16', 'd18:d21', 'd20:d22', 'd3:d6'] },
  { name: '⑤ 入金・完了・月次', steps: [
    ['e1', 5, 'r', '入金の確認', { f: [] }], ['e2', 5, 'd', '入金はあったか'], ['e3', 0, 'r', '顧客へ督促', { f: ['e2:なし'], b: 'e1:再確認' }], ['e4', 5, 's', '入金消込', { f: ['e2:あり'] }],
    ['e5', 5, 'd', '差額はあるか'], ['e6', 1, 'r', '差額の原因調査', { f: ['e5:あり'] }], ['e7', 6, 'r', '差額処理の承認'], ['e8', 5, 'r', '領収書の発行', { f: ['e5:なし', 'e7'] }],
    ['e9', 1, 'r', '領収書の送付'], ['e10', 1, 's', '案件の完了登録'], ['e11', 2, 'r', '工事書類の整理'], ['e12', 4, 'n', '工事書類の保管', { n: '保存年限は10年' }],
    ['e13', 0, 'r', 'アフター点検の予定登録', { f: ['e10'] }], ['e14', 5, 'r', '月次の売上集計', { f: ['e10'] }], ['e15', 5, 'r', '月次の原価集計'], ['e16', 5, 'n', '月次試算表の作成', { n: '翌月5営業日まで' }],
    ['e17', 6, 'r', '月次報告の確認'], ['e18', 6, 'd', '異常値はあるか', { b: 'e15:再集計' }], ['e19', 7, 'r', '月次報告の承認', { f: ['e18:なし'] }], ['e20', 4, 'r', '議事録の作成'],
    ['e21', 4, 's', '文書管理への登録'], ['e22', 0, 'r', '満足度アンケートの送付', { f: ['e13'] }], ['e23', 1, 'r', 'アンケート結果の集計'], ['e24', 1, 't', '終了', { f: ['e21', 'e23', 'e12'] }]],
    x: ['e4:e8', 'e8:e10', 'e11:e14', 'e14:e16:売上', 'e16:e19', 'e10:e12', 'e9:e13'] }
];
// 重ね置き: [種類, 付ける工程, 文字]
const OVER = [
  ['doc', 'a2', '引合票'], ['doc', 'a8', '見積書'], ['doc', 'a19', '注文書'], ['doc', 'a21', '受注確認書'], ['doc', 'b1', '契約書案'], ['doc', 'b6', '稟議書'], ['doc', 'b14', '契約書'], ['doc', 'b17', '契約書'],
  ['doc', 'c3', '工程表'], ['doc', 'c8', '注文書'], ['doc', 'c10', '安全書類'], ['doc', 'c15', '納品書'], ['doc', 'c26', '完了報告書'], ['doc', 'd1', '検収書'], ['doc', 'd8', '請求書'], ['doc', 'd17', '仕入請求書'],
  ['doc', 'd22', '振込依頼書'], ['doc', 'e8', '領収書'], ['doc', 'e16', '試算表'], ['doc', 'e20', '議事録'],
  ['parallelogram', 'a3', '顧客台帳'], ['parallelogram', 'a20', '受注データ'], ['parallelogram', 'c5', '発注データ'], ['parallelogram', 'd9', '請求データ'], ['parallelogram', 'd20', '買掛データ'], ['parallelogram', 'e4', '入金データ'],
  ['supplement', 'a10', '決裁基準は\n職務権限規程による'], ['supplement', 'a17', '失注は月次会議で報告'], ['supplement', 'b4', '回答まで約5営業日'], ['supplement', 'b13', '不在時は代行者が決裁'],
  ['supplement', 'c11', '不備は再提出を依頼'], ['supplement', 'c22', '了承は書面でもらう'], ['supplement', 'd24', '休日の場合は前営業日'], ['supplement', 'e3', '督促は月2回まで']
];
const CROSS = [['crosslane', 0, 3, '受注会議（案件の引継ぎ）'], ['crosslane', 0, 4, '着工前会議'], ['crosslane', 0, 6, '完了報告会'], ['crosslane_sys_input', 1, 5, '基幹システムへ一括連携']];

async function makeSwim() {
  await run('doc.new', { type: 'swimlane', name: '受注から入金までの業務フロー（全社）', lanes: LANES, force: true });
  await apply(LANES.map((n, i) => ({ op: 'lane.update', id: i, w: 260 })));
  const ops = [], linkRef = [];
  PH.forEach((ph, pi) => {
    ph.steps.forEach((s, i) => {
      const [k, lane, t, text, o = {}] = s;
      ops.push(Object.assign({ op: 'node.add', ref: k, type: TY[t], text, lane }, o.n ? { props: { note: o.n } } : {}));
    });
  });
  PH.forEach((ph, pi) => {
    ph.steps.forEach((s, i) => {
      const [k, , , , o = {}] = s;
      let from = o.f || [ph.steps[i - 1][0]];
      if (i === 0 && pi > 0) { const prev = PH[pi - 1].steps; ops.push({ op: 'edge.add', ref: 'lk' + pi, from: '@' + prev[prev.length - 1][0], to: '@' + k }); linkRef.push('lk' + pi); }
      from.forEach(f => { const [fk, lab] = f.split(':'); ops.push(Object.assign({ op: 'edge.add', from: '@' + fk, to: '@' + k }, lab ? { label: lab } : {})); });
      if (o.b) { const [bk, lab] = o.b.split(':'); ops.push({ op: 'edge.add', from: '@' + k, to: '@' + bk, label: lab }); }
    });
    ph.x.forEach(x => { const [a, b, lab] = x.split(':'); ops.push(Object.assign({ op: 'edge.add', from: '@' + a, to: '@' + b }, lab ? { label: lab } : {})); });
  });
  const refs = await apply(ops);
  await run('layout.auto');
  // 段階の間にスペースを入れ、複数レーン系の帯を置く（下の段階から）
  const GAP = 240;
  for (let pi = PH.length - 1; pi >= 1; pi--) {
    const ns = await nodes(), by = id => ns.find(n => n.id === id);
    const prevIds = PH[pi - 1].steps.map(s => refs[s[0]]), curIds = PH[pi].steps.map(s => refs[s[0]]);
    const bottom = Math.max(...prevIds.map(id => by(id).y + by(id).h)), top = Math.min(...curIds.map(id => by(id).y));
    if (top < bottom) notes.push('大きいスイムレーン図: 整列の後、段階 ' + pi + ' と ' + (pi + 1) + ' の縦の範囲が重なる（下端 ' + bottom + '・上端 ' + top + '）');
    const at = Math.max(bottom, Math.min(top, bottom + 20)) + 2;
    await run('layout.gapInsert', { axis: 'y', at, size: GAP });
    const [type, fl, tl, text] = CROSS[pi - 1];
    const prev = PH[pi - 1].steps, last = prev[prev.length - 1], first = PH[pi].steps[0];
    await apply([{ op: 'node.add', ref: 'cl', type, text, fromLane: fl, toLane: tl, props: { mainPos: Math.round(at + GAP / 2 - 18) } },
      { op: 'edge.delete', id: refs['lk' + pi] },
      { op: 'edge.add', from: refs[last[0]], to: '@cl', toLane: last[1] },
      { op: 'edge.add', from: '@cl', to: refs[first[0]], fromLane: first[1] }]);
  }
  // 重ね置き（書類・データ・補足情報）: ほかのシェイプに重ならない位置を探して置く
  let ns = await nodes(); const rects = ns.map(n => ({ x: n.x, y: n.y, w: n.w, h: n.h }));
  const SZ = { doc: [60, 40], parallelogram: [100, 37], supplement: [176, 48] }   // 文字の量で広がる分を見込む;
  const hit = (a, b) => a.x < b.x + b.w + 4 && b.x < a.x + a.w + 4 && a.y < b.y + b.h + 4 && b.y < a.y + a.h + 4;
  const oops = [], oref = {}; let skipped = 0;
  OVER.forEach(([type, key, text], i) => {
    const t = ns.find(n => n.id === refs[key]), [w, h] = SZ[type];
    const cand = [[t.x + t.w + 6, t.y + (t.h - h) / 2], [t.x - w - 6, t.y + (t.h - h) / 2], [t.x + t.w + 6, t.y + t.h + 4], [t.x - w - 6, t.y + t.h + 4], [t.x + t.w + 6, t.y - h - 4], [t.x - w - 6, t.y - h - 4], [t.x + t.w + 6, t.y + t.h + 30], [t.x - w - 6, t.y + t.h + 30], [t.x + t.w + 6, t.y - h - 30], [t.x - w - 6, t.y - h - 30], [t.x + t.w - 24, t.y + t.h - 10]];
    const c = cand.map(([x, y]) => ({ x, y, w, h })).find((r, j) => r.x > 4 && r.x + r.w < LANES.length * 260 - 4 && ((type === 'doc' && j === cand.length - 1) || !rects.some(q => hit(r, q))));
    if (!c) { skipped++; notes.push('大きいスイムレーン図: 「' + text + '」を置く空きが無く、置かなかった'); return; }
    rects.push(c); oref[i] = 'ov' + i;
    oops.push({ op: 'node.add', ref: 'ov' + i, type, text, cx: Math.round(c.x + c.w / 2), cy: Math.round(c.y + c.h / 2) });
    if (type !== 'doc') oops.push({ op: 'edge.add', from: '@ov' + i, to: t.id, dashed: type === 'supplement' });
  });
  const orefs = await apply(oops);
  // グループ枠（段階ごと）
  const gops = PH.map((ph, pi) => ({ op: 'node.add', type: 'group_box', text: ph.name, around: ph.steps.map(s => refs[s[0]]).concat(OVER.map((o, i) => o[1][0] === ph.steps[0][0][0] && orefs['ov' + i]).filter(Boolean)) }));
  await apply(gops);
  await J(() => { S.sel = []; render(); });
  return saveCheck('large_swimlane', '受注から入金までの業務フロー（全社）');
}

// ───────── 2. 中くらいのスイムレーン図 ─────────
async function makeMid() {
  await run('doc.new', { type: 'swimlane', name: '備品購入の申請・承認フロー', lanes: ['申請者', '上長', '総務課', '経理課'], force: true });
  const N = (ref, lane, type, text) => ({ op: 'node.add', ref, type, text, lane }), E = (a, b, label) => Object.assign({ op: 'edge.add', from: '@' + a, to: '@' + b }, label ? { label } : {});
  await apply([N('s', 0, 'terminal', '開始'), N('p1', 0, 'rect', '購入申請書の作成'), N('p2', 0, 'rect', '見積書の添付'), N('p3', 1, 'rect', '申請内容の確認'), N('d', 1, 'diamond', '承認するか'),
    N('p4', 0, 'rect', '申請書の修正'), N('p5', 2, 'rect', '発注先の選定'), N('p6', 2, 'rect', '発注'), N('p7', 2, 'rect', '納品・検収'), N('p8', 0, 'rect', '備品の受領'),
    N('p9', 3, 'rect', '請求書の照合'), N('p10', 3, 'rect', '支払処理'), N('e', 3, 'terminal', '終了'),
    E('s', 'p1'), E('p1', 'p2'), E('p2', 'p3'), E('p3', 'd'), E('d', 'p4', '差戻し'), E('p4', 'p3'), E('d', 'p5', '承認'), E('p5', 'p6'), E('p6', 'p7'), E('p7', 'p8'), E('p7', 'p9'), E('p9', 'p10'), E('p10', 'e')]);
  await run('layout.auto');
  await J(() => { S.sel = []; render(); });
  return saveCheck('mid_swimlane', '備品購入の申請・承認フロー');
}

// ───────── 3. 大きいガントチャート ─────────
const GP = [
  ['準備・仮設工事', ['着工前の近隣挨拶', '工事事務所の設置', '仮囲いの設置', '仮設電気・給水の引込', '足場の組立', '資材置場の整備', '施工図の作成', '施工計画書の提出', '安全教育の実施', '搬入経路の養生']],
  ['解体・基礎工事', ['内装の解体', '屋根材の撤去', '外壁材の撤去', '産業廃棄物の搬出', '床コンクリートのはつり', '基礎の補強配筋', '基礎コンクリートの打設', '養生期間', '土間の配筋', '土間コンクリートの打設']],
  ['躯体・屋根工事', ['鉄骨柱の補強', '梁の補強', 'ブレースの取付', '高力ボルトの本締め', '錆止め塗装', '母屋の取付', '屋根下地の施工', '屋根材の葺き替え', '雨樋の取付', '屋根の防水処理']],
  ['外装・建具工事', ['外壁下地の施工', '外壁パネルの取付', 'シーリング', '外壁塗装（下塗り）', '外壁塗装（上塗り）', 'シャッターの取付', '搬入口の扉の取付', '窓サッシの取付', 'ガラスのはめ込み', '庇の取付']],
  ['内装・設備工事', ['間仕切壁の施工', '天井下地の施工', '断熱材の充填', '電気配線', '照明器具の取付', '空調機の設置', '給排水の配管', '消火設備の設置', '床の塗装', '事務室の内装仕上げ']],
  ['検査・引渡し', ['足場の解体', '場内の清掃', '社内検査', '手直し工事', '消防検査', '完了検査', '取扱説明の実施', '完成図書の作成', '鍵・書類の引渡し', '工事事務所の撤去']]
];
const GMS = ['着工', '基礎完了', '上棟', '外装完了', '設備完了', '引渡し'];
const GWHO = ['佐藤 一郎', '鈴木 健', '高橋 誠', '田中 実', '伊藤 博', '渡辺 茂'];
const GCO = ['丸山建設', '北町電設', '東和設備', '南部塗装', '西川鉄工', '中央解体'];   // 架空の協力会社
const day = (base, add) => { const d = new Date(base + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + add); return d.toISOString().slice(0, 10); };

async function makeGantt() {
  await run('doc.new', { type: 'gantt', name: '第二倉庫 改修工事 工程表', force: true });
  const s0 = await stat(); if (s0.nodes) notes.push('ガント: doc.new（sample なし）の直後にシェイプが ' + s0.nodes + ' 個ある');
  await run('gantt.set', { startDate: '2027-01-04', endDate: '2027-07-11', scale: 'week', holidays: { sat: true, sun: true, jp: true },
    header: { show: true, title: '第二倉庫 改修工事 工程表', showDate: true, rows: [{ label: '工事名', value: '第二倉庫 改修工事' }, { label: '工事場所', value: '架空県みほん市さんぷる町1-2-3' }, { label: '工期', value: '2027年1月12日〜2027年7月9日' }, { label: '発注者', value: '株式会社みほん物流' }, { label: '施工者', value: 'さんぷる建設株式会社' }, { label: '現場代理人', value: '佐藤 一郎' }],
      approval: { show: true, slots: [{ role: '所長', name: '佐藤' }, { role: '工事部長', name: '山田' }, { role: '発注者', name: '' }] } }, legend: { show: true, auto: true } });
  const BASE = '2027-01-12', ops = [];
  GP.forEach(([pn, tasks], pi) => {
    const ps = pi * 30;
    const mem = [];
    tasks.forEach((tn, ti) => {
      const st = ps + ti * (pi === 5 ? 2 : 3), len = Math.min(4 + (ti * 7 + pi * 3) % 9, 176 - st);   // 最後のタスクも工期（7/9）の中で終える
      const prog = pi < 2 ? 100 : pi === 2 ? Math.max(0, 100 - ti * 15) : 0;
      mem.push('@t' + pi + '_' + ti); ops.push({ op: 'node.add', ref: 't' + pi + '_' + ti, type: 'gantt_task', text: tn, props: { startDate: day(BASE, st), endDate: day(BASE, st + len), progress: prog, assignee: GWHO[(pi + ti) % 6], desc: ti % 3 === 0 ? pn + 'の' + (ti / 3 + 1) + '番目の区切り' : '' } });
    });
    ops.push({ op: 'node.add', ref: 'm' + pi, type: 'gantt_milestone', text: GMS[pi], props: { date: pi === 0 ? BASE : day(BASE, pi === 5 ? 178 : ps + 28) } }); mem.push('@m' + pi);
    ops.push({ op: 'node.add', ref: 'ph' + pi, type: 'gantt_summary', text: pn, members: mem });
  });
  // 依存関係（後続）
  [['t0_4', 't1_0'], ['t1_6', 't1_7'], ['t1_7', 't1_8'], ['t1_9', 't2_0'], ['t2_7', 't2_9'], ['t2_9', 't3_0'], ['t3_4', 't4_0'], ['t4_9', 't5_2'], ['t5_2', 't5_3'], ['t5_5', 't5_8']].forEach(([a, b]) => ops.push({ op: 'edge.add', from: '@' + a, to: '@' + b, depType: 'FS' }));
  const refs = await apply(ops);
  const col = await run('gantt.addColumn', { r3Label: '工区', r4Label: '協力会社', width: 120 });
  const row = await run('gantt.addRow', {});
  const colId = typeof col === 'string' ? col : (col.id || col.col), rowId = typeof row === 'string' ? row : (row.id || row.row);
  let cells = 0;
  for (let pi = 0; pi < 6; pi++) for (let ti = 0; ti < 10; ti++) {
    const task = refs['t' + pi + '_' + ti];
    await run('gantt.setCell', { task, col: colId, row: 'r3', value: ['A工区', 'B工区', '全体'][(pi + ti) % 3] });
    await run('gantt.setCell', { task, col: colId, row: 'r4', value: GCO[(pi * 2 + ti) % 6] }); cells += 2;
    if (ti % 4 === 1) { await run('gantt.setCell', { task, col: 'c0', row: rowId, value: '雨天の場合は順延', label: '備考' }); await run('gantt.setCell', { task, col: colId, row: rowId, value: '立会い要', label: '確認' }); cells += 2; }
  }
  const g = await J(() => ({ cols: S.gantt.cols.length, rows: (S.gantt.infoRows || ['r3', 'r4']).length, deps: S.edges.length, phases: S.nodes.filter(n => n.type === 'gantt_summary').length, inPhase: S.nodes.filter(n => n.phaseId).length }));
  console.log('  ガント: 情報欄 ' + JSON.stringify(g) + ' 記入 ' + cells + ' マス');
  await J(() => { S.sel = []; render(); });
  return Object.assign(await saveCheck('large_gantt', '第二倉庫 改修工事 工程表'), g);
}

// ───────── 4. 大きい樹状図 ─────────
const SEI = ['山田', '佐藤', '鈴木', '高橋', '田中', '伊藤', '渡辺', '中村', '小林', '加藤', '吉田', '山本', '松本', '井上', '木村', '林', '清水', '森', '池田', '橋本'];
const MEI = ['太郎', '花子', '一郎', '美咲', '健', '由美', '誠', '恵子', '博', '直子', '茂', '明美', '実', '久美子', '修', '陽子', '進'];
const ORG = [['総務部', [['総務課', ['庶務係', '施設係']], ['人事課', ['採用係', '労務係']]]], ['営業部', [['営業一課', ['法人係', '官公庁係']], ['営業二課', ['個人係', 'リフォーム係']], ['営業事務課', ['受注係', '見積係']]]],
  ['工事部', [['工事一課', ['建築係', '改修係']], ['工事二課', ['設備係', '電気係']], ['資材課', ['購買係', '倉庫係']]]], ['経理部', [['経理課', ['会計係', '支払係']], ['財務課', ['資金係', '予算係']]]]];
async function makeOrg() {
  await run('doc.new', { type: 'orgchart', name: 'さんぷる建設株式会社 組織図', force: true });
  const s0 = await stat(); if (s0.nodes) { notes.push('樹状図: doc.new の直後にシェイプが ' + s0.nodes + ' 個ある（消してから作成）'); await apply([{ op: 'node.delete', ids: (await nodes()).map(n => n.id) }]); }
  let i = 0; const nm = () => { const s = SEI[i % 20] + ' ' + MEI[i % 17]; i++; return s; };
  const rows = [{ ref: 'top', name: nm(), title: '代表取締役社長', boss: '', dept: '役員' }], kakari = [];
  let extra = 5;
  ORG.forEach(([bu, kas], bi) => {
    rows.push({ ref: 'b' + bi, name: nm(), title: bu + '長', boss: '@top', dept: bu });
    kas.forEach(([ka, kks], ki) => {
      const kr = 'k' + bi + '_' + ki; rows.push({ ref: kr, name: nm(), title: ka + '長', boss: '@b' + bi, dept: bu });
      kks.forEach((kk, ji) => {
        const jr = kr + '_' + ji; rows.push({ ref: jr, name: nm(), title: kk + '長', boss: '@' + kr, dept: bu }); kakari.push(jr);
        const n = 2 + (ji === 0 && extra > 0 ? (extra--, 1) : 0);
        for (let m = 0; m < n; m++) rows.push({ ref: jr + '_' + m, name: nm(), title: kk + ' 担当', boss: '@' + jr, dept: bu });
      });
    });
  });
  if (rows.length !== 80) throw new Error('樹状図の行数 ' + rows.length);
  const r = await run('org.setTable', { rows });
  const ids = r.ids || r; const idOf = {}; rows.forEach((x, k) => { idOf[x.ref] = ids[k]; });
  // 係長の部下は縦に積む（横に 45 人並べない）
  await apply(kakari.map(k => ({ op: 'node.update', id: idOf[k], props: { orgStack: true } })));
  await run('org.treeLayout');
  const t = await run('org.table');
  console.log('  樹状図: org.table total=' + t.total + ' depts=' + JSON.stringify(t.depts).slice(0, 300));
  await J(() => { S.sel = []; render(); });
  return saveCheck('large_org', 'さんぷる建設株式会社 組織図');
}

// ───────── 5. 大きいマインドマップ ─────────
// [大項目, [[問題, 対策, 補足か null, 追加の対策か null] ×5]]
const MM = [
  ['申請・承認が遅い', [['紙の申請書が机で止まる', '申請を電子化する', '月に約120件', '承認の期限を3日に決める'], ['承認者が不在で進まない', '代行者を決める', '出張が多い部長で発生', null], ['差戻しの理由が分からない', '差戻しの理由欄を必須にする', null, '記入例を配る'], ['申請の種類が多すぎる', '申請書を10種類に統合する', '今は34種類', null], ['金額の基準があいまい', '職務権限表を見直す', null, null]]],
  ['受注の処理にミスが多い', [['注文書の転記を間違える', '注文書の読み取りを試す', '転記ミスは月5件', null], ['見積と受注の金額が違う', '見積番号で照合する', null, '差異の一覧を毎週確認する'], ['受注の連絡が工事課に届かない', '受注時に自動で通知する', null, null], ['顧客情報が重複している', '顧客台帳を名寄せする', '重複は約300件', '登録の前に検索する決まりにする'], ['電話の注文が記録されない', '電話受付票を作る', null, null]]],
  ['請求と入金の管理', [['請求漏れが起きる', '検収と請求を突き合わせる', '前期は3件', '月末に未請求の一覧を出す'], ['請求書の発行が遅い', '請求書の様式を統一する', null, null], ['入金の消込に時間がかかる', '振込名義の対応表を作る', '月に2日かかる', null], ['督促の履歴が残らない', '督促の記録を台帳に書く', null, '担当を経理課に決める'], ['支払日を間違える', '支払予定表を共有する', '支払は毎月25日', null]]],
  ['工事の工程が遅れる', [['資材の納期が読めない', '発注の時期を2週間早める', '鋼材は納期6週間', '代わりの仕入先を探す'], ['協力会社の手配が重なる', '月間の手配表を作る', null, null], ['雨で作業が止まる', '予備日を工程に入れる', '梅雨は月5日を見込む', null], ['追加工事の連絡が遅い', '追加は当日中に見積を出す', null, '顧客の了承を書面でもらう'], ['検査の手直しが多い', '社内検査の項目表を作る', '手直しは1件あたり平均4か所', null]]],
  ['組織と人の問題', [['担当者しか分からない仕事がある', '業務手順書を作る', '対象は約40業務', '年に1回、担当を交代する'], ['引継ぎが口頭だけ', '引継ぎ書の様式を決める', null, null], ['新人の教育に時間がかかる', '教育の計画表を作る', null, '指導の担当を決める'], ['残業が特定の人に偏る', '業務量を月ごとに集計する', '月45時間を超える人が4名', null], ['部門の間の連絡が悪い', '週1回の連絡会を開く', null, null]]],
  ['書類とデータの保管', [['書類を探すのに時間がかかる', '保管の決まりを作る', '1回あたり平均15分', 'ファイル名の付け方を統一する'], ['同じ資料が何か所にもある', '保管場所を1か所に決める', null, null], ['古い版を使ってしまう', '版の番号を付ける', null, '最新版だけを共有する'], ['紙の保管場所が足りない', '保存年限を過ぎた書類を廃棄する', '倉庫の8割を使用', null], ['パソコンの故障でデータが消える', '毎日バックアップを取る', null, '復元の手順を確かめる']]]
];
const MWHO = ['総務課', '経理課', '営業事務課', '工事一課', '資材課', '人事課'];
async function makeMind() {
  await run('doc.new', { type: 'mindmap', name: '事務業務の課題整理', force: true });
  const s0 = await nodes(); const root = s0.find(n => n.type === 'mind_root');
  const ops = []; if (root) ops.push({ op: 'node.update', id: root.id, text: '事務業務の課題整理' }); else ops.push({ op: 'node.add', ref: 'root', type: 'mind_root', text: '事務業務の課題整理' });
  const rp = root ? root.id : '@root'; let extra = 0, tk = 0;
  const tasks = [];
  MM.forEach(([big, subs], bi) => {
    ops.push({ op: 'node.add', ref: 'm' + bi, type: 'mind_topic', text: big, parent: rp });
    subs.forEach(([prob, act, note, act2], si) => {
      const pr = 'm' + bi + '_' + si; ops.push({ op: 'node.add', ref: pr, type: 'mind_topic', text: prob, parent: '@m' + bi });
      const withTask = (bi + si) % 3 === 0;
      ops.push(Object.assign({ op: 'node.add', ref: pr + 'a', type: 'mind_action', text: act, parent: '@' + pr }, withTask ? { props: { task: { who: MWHO[(bi + si) % 6], due: day('2027-02-01', (tk++) * 11), pri: ['high', 'mid', 'low'][(bi + si) % 3 === 0 ? tk % 3 : 1] } } } : {}));
      if (note) ops.push({ op: 'node.add', type: 'mind_note', text: note, parent: '@' + pr });
      if (act2) ops.push({ op: 'node.add', type: 'mind_action', text: act2, parent: '@' + pr });
    });
  });
  // ちょうど 100 個にする（不足分は補足情報を足す）
  const count = () => (root ? 1 : 0) + ops.filter(o => o.op === 'node.add').length;
  const pad = ['関係者: 総務課・経理課', '来期の予算に入れる', '他社の事例を調べる', '現場の意見を聞く', '費用は未確認', '4月の会議で決める', '効果は年間約200時間', '規程の改定が必要'];
  for (let k = 0; count() < 100; k++) ops.push({ op: 'node.add', type: 'mind_note', text: pad[k % pad.length], parent: '@m' + (k % 6) + '_' + (4 - (k % 5)) });
  const refs = await apply(ops);
  await run('mind.setAttr', { ids: [refs.m0, refs.m2], key: 'importance', value: 'high' });
  await run('mind.setAttr', { ids: [refs.m1_0, refs.m3_0], key: 'status', value: 'agreed' });
  await run('mind.layout');
  const t = await run('mind.tasks');
  const list = Array.isArray(t) ? t : (t.tasks || t.rows || t.items || []);
  console.log('  マインドマップ: 対策 ' + list.length + ' 件・担当と期限あり ' + list.filter(x => x.who && x.due).length + ' 件');
  await J(() => { S.sel = []; render(); });
  return Object.assign(await saveCheck('large_mind', '事務業務の課題整理'), { actions: list.length, withTask: list.filter(x => x.who && x.due).length });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await launchChrome(TMP, { protocolTimeout: 300000 });
  const errs = []; let code = 0;
  try {
    p = await browser.newPage();
    p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept().catch(() => {}));
    await p.setViewport({ width: 1440, height: 860 });
    await p.goto(pathToFileURL(appPath()).href, { waitUntil: 'load', timeout: 90000 }); await p.waitForFunction(() => window.MDM);
    await J(() => { if (typeof hideNewModal === 'function') hideNewModal(); });
    const res = {};
    for (const [k, f] of [['swim', makeSwim], ['mid', makeMid], ['gantt', makeGantt], ['org', makeOrg], ['mind', makeMind]]) if (want(k)) { const t0 = Date.now(); res[k] = await f(); console.log('  （' + Math.round((Date.now() - t0) / 1000) + ' 秒）'); }
    fs.writeFileSync(path.join(OUT, 'result_' + (ONLY.join('_') || 'all') + '.json'), JSON.stringify({ res, notes, errs }, null, 1));
  } catch (e) { console.error(e); code = 1; }
  console.log('ページのエラー ' + errs.length + ' 件' + (errs.length ? ': ' + JSON.stringify(errs.slice(0, 5)) : ''));
  if (notes.length) console.log('気づいたこと:\n - ' + notes.join('\n - '));
  killChrome(browser); cleanUp(TMP); exitNow(code);
})().catch(e => { console.error(e); cleanUp(TMP); exitNow(1); });
