// 4 図種（スイムレーン図・フローチャート・ガント・マインドマップ）と、その図を使う書き出し・書式・保存と読み込み・テキスト作図・誤りの扱い。
'use strict';
const path = require('path');
const fs = require('fs');
const { REPO } = require('../../lib/app');
const { checkDiagramTypes } = require('./shape-roundtrip');

async function checkExport({ check, call, J, run, tmp: TMP }, sess) {
  console.log('■ 書き出し');
  const sw = sess.swimlane;
  const png = await call('mdm_export', { session: sw, format: 'png', path: path.join(TMP, 'swim') });
  const pj = J(png);
  check('PNG: ファイルと画像', !png.isError && fs.readFileSync(pj.path).slice(1, 4).toString() === 'PNG' && png.content[1] && png.content[1].type === 'image', png.content[0].text);
  const svg = await call('mdm_export', { session: sw, format: 'svg' });
  check('SVG: 文字列', !svg.isError && /^<\?xml/.test(svg.content[0].text) && /<svg/.test(svg.content[0].text));
  const pdf = await call('mdm_export', { session: sw, format: 'pdf', path: path.join(TMP, 'swim.pdf') });
  const pdj = J(pdf);
  check('PDF: ファイルとページ数', !pdf.isError && pdj.pages >= 1 && fs.readFileSync(pdj.path).slice(0, 4).toString() === '%PDF', pdf.content[0].text);
  await run(sw, 'doc.set', { printPaper: 'A3', printOrient: 'landscape', printFitTall: 1, printFitWide: 1 });
  const pdf2 = J(await call('mdm_export', { session: sw, format: 'pdf', path: path.join(TMP, 'swim_a3.pdf') }));
  check('PDF: ページ数の指定（縦1×横1）', pdf2.pages === 1 && pdf2.paper && pdf2.paper.name === 'A3', pdf2);
  const xlsx = await call('mdm_export', { session: sess.gantt, format: 'xlsx', path: path.join(TMP, 'gantt.xlsx') });
  check('Excel（ガント）', !xlsx.isError && fs.readFileSync(J(xlsx).path).slice(0, 2).toString() === 'PK', xlsx.content[0].text);
  const xlsxNg = await call('mdm_export', { session: sw, format: 'xlsx', path: path.join(TMP, 'x.xlsx') });
  check('Excel はガント以外では誤り', xlsxNg.isError);
  for (const f of ['md', 'opml', 'mm']) {
    const r = await call('mdm_export', { session: sess.mindmap, format: f });
    check('マインドマップ ' + f, !r.isError && r.content[0].text.length > 10 && (f !== 'md' || /^- /.test(r.content[0].text)), r.content[0].text.slice(0, 80));
  }
}

async function checkFormat({ check, call, J, run }, sess) {
  const sw = sess.swimlane;
  console.log('■ v8.33・v8.34 で増えた操作');
  {
    const d = J(await call('mdm_get_document', { session: sw }));
    const nid = d.nodes.find(n => n.type === 'rect').id, eid = d.edges[0].id;
    await run(sw, 'edit.setFormat', { ids: [nid], fill: '#FFEEDD', fillAlpha: 40, stroke: '#112233', weight: 3, font: '#C00000', gradient: { dir: 'r', color: '#FFFFFF' } });
    await run(sw, 'edit.setFormat', { ids: [eid], stroke: '#00AA00', weight: 2.25 });
    const d2 = J(await call('mdm_get_document', { session: sw }));
    const n = d2.nodes.find(x => x.id === nid), e = d2.edges.find(x => x.id === eid);
    check('書式: 塗り・枠線・太さ・文字の色・グラデーション', n.color === '#FFEEDD' && n.stroke === '#112233' && n.sw === 3 && n.textColor === '#C00000' && n.grad && n.grad.dir === 'r', n);
    check('書式: 接続線の色と太さ', e.color === '#00AA00' && e.sw === 2.25, e);
    await run(sw, 'edit.undo');
    const d3 = J(await call('mdm_get_document', { session: sw }));
    check('書式: Ctrl+Z 1 回で 1 命令ぶん戻る', d3.edges.find(x => x.id === eid).color == null && d3.nodes.find(x => x.id === nid).textColor === '#C00000');
    const bad = await call('mdm_run', { session: sw, command: 'edit.setFormat', args: { ids: [nid], fill: 'url(#x)' } });
    check('書式: 色でない値は誤り', bad.isError);
    const ds = await run(sw, 'doc.set', { printDate: false, printNamePt: 16, printDatePt: 10 });
    check('印刷のタイトル欄: 日付と文字サイズ', ds.print.date === false && ds.print.namePt === 16 && ds.print.datePt === 10, ds.print);
    const g = sess.gantt, gd = J(await call('mdm_get_document', { session: g }));
    const task = gd.nodes.find(x => x.type === 'gantt_task');
    const r = await run(g, 'gantt.addRow');
    await run(g, 'gantt.setCell', { task: task.id, row: r.id, value: '3 行目の本文', label: '工区' });
    await run(g, 'gantt.set', { nameLabel: '工事名' });
    const gd2 = J(await call('mdm_get_document', { session: g }));
    check('ガント: 情報欄の行を足して書く・タスク名の項目名', gd2.gantt.infoRows.includes(r.id) && gd2.gantt.nameLabel === '工事名' && JSON.stringify(gd2.nodes.find(x => x.id === task.id).cells || {}).includes('3 行目の本文'), gd2.gantt.infoRows);
    const del = await run(g, 'gantt.deleteRow', { row: r.id });
    check('ガント: 行を消す', del && !del.rows.includes(r.id), del);
  }
  const shot = await call('mdm_screenshot', { session: sess.flowchart });
  check('mdm_screenshot は画像', !shot.isError && shot.content[0].type === 'image' && shot.content[0].data.length > 1000);
}

async function checkSaveOpen({ check, call, J, tmp: TMP }, sess) {
  const sw = sess.swimlane;
  console.log('■ 保存と読み込み');
  const save = J(await call('mdm_save', { session: sw, path: path.join(TMP, 'swim_saved') }));
  check('保存（.html が付く）', save.path && save.path.endsWith('.html') && fs.statSync(save.path).size > 100000, save);
  const before = J(await call('mdm_get_document', { session: sw }));
  check('保存すると未保存でなくなる', before.dirty === false);
  const op = J(await call('mdm_open', { path: save.path }));
  const after = J(await call('mdm_get_document', { session: op.session }));
  const pick = d => JSON.stringify({ t: d.diagramType, o: d.orientation, n: d.name, l: d.lanes.map(x => [x.name, x.w]), nodes: d.nodes.map(x => [x.id, x.type, x.text, Math.round(x.x), Math.round(x.y)]), e: d.edges.map(x => [x.from, x.to, x.label]) });
  check('開き直すと同じ中身', pick(before) === pick(after), [pick(before).slice(0, 200), pick(after).slice(0, 200)]);
  const sv2 = J(await call('mdm_save', { session: op.session }));
  check('path を省くと開いたファイルへ上書き', sv2.path === save.path, sv2);
  // v9.2.5（監査 D-4）: 開いた文書を別の図に置き換えた後は、path を省いた保存で、開いたファイルを書き換えない
  const orig = fs.readFileSync(save.path, 'utf8'), same = () => fs.readFileSync(save.path, 'utf8') === orig;
  const refused = (r, name) => check(name, r.isError && /path）を指定してください/.test(r.content[0].text) && same(), r.content[0].text.slice(0, 200));
  await call('mdm_new', { session: op.session, type: 'flowchart', name: '別の図', force: true });
  refused(await call('mdm_save', { session: op.session }), 'mdm_new で置き換えた後は、path を省いた保存を断り、開いたファイルは変わらない');
  const listed = J(await call('mdm_sessions', {})).documents.find(x => x.session === op.session);
  check('文書の一覧からも、開いたファイルの場所が消える', listed && !listed.filePath, listed);
  for (const [command, args] of [['doc.new', { type: 'er', force: true }], ['import.text', { format: 'mermaid-flowchart', text: 'flowchart TD\nA[受付]-->B[登録]', force: true }], ['doc.load', { state: { diagramType: 'flowchart', lanes: [], nodes: [], edges: [] }, force: true }]]) {
    const o2 = J(await call('mdm_open', { path: save.path, session: op.session, force: true }));
    check('同じ文書で開き直すと、また上書き先になる（' + command + ' の前）', o2.path === save.path && J(await call('mdm_save', { session: op.session })).path === save.path);
    const before2 = fs.readFileSync(save.path, 'utf8'), rr = await call('mdm_run', { session: op.session, command, args });
    const sv = await call('mdm_save', { session: op.session });
    check('mdm_run の ' + command + ' で置き換えた後も、path を省いた保存を断る', !rr.isError && sv.isError && /path）を指定してください/.test(sv.content[0].text) && fs.readFileSync(save.path, 'utf8') === before2, [rr.content[0].text.slice(0, 120), sv.content[0].text.slice(0, 120)]);
  }
  const other = J(await call('mdm_save', { session: op.session, path: path.join(TMP, 'replaced_saved') }));
  check('別の名前で保存すると、以後はそのファイルへ上書きする', other.path && other.path !== save.path && J(await call('mdm_save', { session: op.session })).path === other.path, other);
  const keep = J(await call('mdm_run', { session: op.session, command: 'layout.auto', args: {} })); check('図を置き換えない命令の後は、上書き先を忘れない', keep && J(await call('mdm_save', { session: op.session })).path === other.path);
}

async function checkText({ check, call, J, run }, sess) {
  console.log('■ テキスト作図');
  const t2 = await run(sess.flowchart, 'import.text', { format: 'mermaid-flowchart', text: 'flowchart LR\nA[受付]-->B{在庫あり？}\nB-->|はい|C[出荷]\nB-->|いいえ|D[発注]' });
  check('Mermaid から作図', t2 && t2.nodeCount === 4 && t2.edgeCount === 3, t2);
  const t2d = J(await call('mdm_get_document', { session: sess.flowchart, compact: true }));
  check('作図後の向き＝横', t2d.orientation === 'horizontal');
}

async function checkErrors({ check, call, J }, sess) {
  const sw = sess.swimlane;
  console.log('■ 誤りの扱い');
  const e1 = await call('mdm_new', { type: 'nope' });
  check('知らない図種は誤り', e1.isError);
  const e2 = await call('mdm_apply', { session: sw, ops: [{ op: 'node.update', id: 'zzz', text: 'x' }] });
  check('無い id は誤り', e2.isError && /見つかりません/.test(e2.content[0].text), e2.content[0].text);
  const e3 = await call('mdm_apply', { session: sw, ops: [{ op: 'node.add', type: 'rect', props: { foo: 1 } }] });
  check('知らないプロパティは誤り', e3.isError && /foo/.test(e3.content[0].text), e3.content[0].text);
  const nb = J(await call('mdm_get_document', { session: sw, compact: true })).nodes.length;
  const e4 = await call('mdm_apply', { session: sw, ops: [{ op: 'node.add', type: 'rect', text: 'a' }, { op: 'edge.add', from: '@zz', to: '@a' }] });
  const na = J(await call('mdm_get_document', { session: sw, compact: true })).nodes.length;
  check('途中で失敗したら全部取り消し', e4.isError && na === nb, { nb, na });
  const outside = process.platform === 'win32' ? 'C:\\Windows\\mdm-test.html' : '/etc/mdm-test.html';
  const e5 = await call('mdm_save', { session: sw, path: outside });
  check('許可外の場所へは保存しない', e5.isError && /読み書きできません/.test(e5.content[0].text), e5.content[0].text);
  const e6 = await call('mdm_open', { path: path.join(REPO, '..', 'nothing.html') });
  check('許可外の場所は開かない', e6.isError);
  const e7 = await call('mdm_run', { session: sw, command: 'no.such' });
  check('知らない命令は誤り', e7.isError);
  const e8 = await call('mdm_run', { session: sw, command: 'doc.set', args: { bogus: 1 } });
  check('知らない引数は誤り', e8.isError && /bogus/.test(e8.content[0].text));
}

module.exports = async function files(ctx) {
  console.log('■ 4 図種: 作る → 置く → 取得 → Ctrl+Z 1 回');
  const sess = await checkDiagramTypes(ctx, ['swimlane', 'flowchart', 'gantt', 'mindmap']);
  await checkExport(ctx, sess);
  await checkFormat(ctx, sess);
  await checkSaveOpen(ctx, sess);
  await checkText(ctx, sess);
  await checkErrors(ctx, sess);
  for (const id of Object.values(sess)) await ctx.call('mdm_close', { session: id });
};
