// 図種ごとの確認: 図を作る → 全シェイプと接続線を置く → 取得 → Ctrl+Z 1 回で戻る → 整列。作った文書（図種 → session）を返す。
'use strict';

async function checkDiagramTypes({ check, call, J, run }, types) {
  const sess = {};
  for (const t of types) {
    const r = await call('mdm_new', { type: t, name: 'テスト ' + t, lanes: ['営業', '経理', '倉庫'] });
    const nw = J(r);
    check(t + ': mdm_new', !r.isError && nw.session, nw);
    const s = sess[t] = nw.session;
    const shapes = await run(s, 'catalog.shapes');
    const n0 = J(await call('mdm_get_document', { session: s, compact: true })).nodes.length;
    const ops = [];
    let k = 0;
    for (const sh of shapes) {
      const ref = 'n' + (k++);
      if (sh.type === 'mind_root') continue;
      if (t === 'gantt' && sh.type === 'gantt_summary') { ops.push({ op: 'node.add', type: sh.type, text: 'フェーズ', members: ['@n0'] }); continue; }
      if (t === 'sequence' && sh.type === 'activation') { ops.push({ op: 'node.add', ref, type: sh.type, lifeline: '@n0' }); continue; }
      if (t === 'mindmap') { ops.push({ op: 'node.add', ref, type: sh.type, text: sh.label, parent: k > 1 ? '@n0' : undefined }); continue; }
      ops.push({ op: 'node.add', ref, type: sh.type, text: sh.label, lane: ['swimlane', 'bpmn'].includes(t) ? (k % 3) : undefined });
    }
    ops.forEach(o => Object.keys(o).forEach(key => o[key] === undefined && delete o[key]));
    if (t !== 'mindmap' && t !== 'gantt') {
      const firstTwo = shapes.map((x, i) => ({ x, i })).filter(o => !/group|org_group|doc|supplement|activation|gantt_summary|mind_root/.test(o.x.type)).slice(0, 2);
      if (firstTwo.length === 2) ops.push({ op: 'edge.add', from: '@n' + firstTwo[0].i, to: '@n' + firstTwo[1].i, label: 'つなぐ' });
    }
    const ap = await call('mdm_apply', { session: s, ops });
    check(t + ': mdm_apply（' + ops.length + ' 件）', !ap.isError, ap.content[0].text);
    const doc = J(await call('mdm_get_document', { session: s }));
    const added = doc.nodes.length - n0;
    check(t + ': 置いたシェイプが図にある', added >= ops.filter(o => o.op === 'node.add').length, { added, n0, ops: ops.length });
    check(t + ': 未保存になる', doc.dirty === true);
    const u = await run(s, 'edit.undo');
    const doc2 = J(await call('mdm_get_document', { session: s, compact: true }));
    check(t + ': Ctrl+Z 1 回で置く前に戻る', u && u.undone && doc2.nodes.length === n0, { u, n: doc2.nodes.length, n0 });
    await run(s, 'edit.redo');
    const lay = await run(s, 'layout.auto');
    check(t + ': 整列', lay === null || (lay && !lay.error), lay);
  }
  return sess;
}
module.exports = { checkDiagramTypes };
