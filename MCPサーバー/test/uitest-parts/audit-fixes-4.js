// 監査で見つけた不具合（v9.2.4）の画面の試験。uitest.js から読み込む
'use strict';

module.exports = function registerAuditFixGroups4({ group, setup, node, link, key, idOf, J, sleep }) {
  const FLOW = [node('a', 'rect', '申請', 60, 120), node('b', 'rect', '承認', 60, 260), link('a', 'b')];
  const run = async (p, name, args) => { const r = await J(p, (n, a) => MDM.run(n, a), name, args || {}); if (!r.ok) console.log('    （' + name + ': ' + r.error + '）'); return r; };
  const edit = async (p, t) => { await J(p, id => editText(id), await idOf(p, t)); await sleep(150); };
  const active = p => J(p, () => svgEditorActive());
  const text = (p, id) => J(p, id => (S.nodes.find(n => n.id === id) || {}).text, id);
  const canRedo = p => J(p, () => S.hi < S.hist.length - 1);
  const overlap = p => J(p, () => { let k = 0; const a = S.nodes.filter(n => !isGroupType(n.type)); a.forEach((m, i) => a.slice(i + 1).forEach(n => { if (m.x < n.x + n.w && n.x < m.x + m.w && m.y < n.y + n.h && n.y < m.y + m.h) k++; })); return k; });
  // 保存先の代役。window._wait を設定すると、書き込みに時間がかかる
  const file = p => J(p, () => { window._saved = 0; window._wait = 0; const h = { name: 'a.html', kind: 'file', getFile: async () => new File([''], 'a.html'), queryPermission: async () => 'granted', requestPermission: async () => 'granted', isSameEntry: async () => true,
    createWritable: async () => ({ write: async () => { if (window._wait) await new Promise(r => setTimeout(r, window._wait)); window._saved++; }, close: async () => {}, abort: async () => {} }) }; window.showSaveFilePicker = async () => h; fileHandle = h; fileHandleTried = true; });

  group('監査の修正4: 編集中の保存', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await file(p); await J(p, () => { window._wait = 400; }); const id = await idOf(p, '申請'), h0 = await J(p, () => S.hi);
    await edit(p, '申請'); await key(p, 'a', 'Control'); await p.keyboard.type('変更'); await key(p, 's', 'Control'); await p.keyboard.type('cvX'); await sleep(800);
    ck('保存を待つ間に打った文字も欄に入り、モードは変わらない', await active(p) && await J(p, () => S.mode) === 'select' && await J(p, () => window._saved) === 1, await J(p, () => [S.mode, window._saved]));
    await key(p, 'Enter'); ck('確定すると、保存を挟んでも履歴は 1 件', await text(p, id) === '変更cvX' && await J(p, () => S.hi) === h0 + 1, [await text(p, id), await J(p, () => S.hi) - h0]);
    await J(p, () => undo()); ck('Ctrl+Z 1 回で、編集の前に戻る', await text(p, id) === '申請');
    await J(p, () => redo()); await edit(p, '承認'); const id2 = await idOf(p, '承認'); await key(p, 'a', 'Control'); await p.keyboard.type('確認'); await key(p, 's', 'Control'); await sleep(600); await p.keyboard.type('済'); await key(p, 'Escape');
    ck('保存の後の Esc は、保存した文字に戻す（未保存にしない）', await text(p, id2) === '確認' && !await J(p, () => isDirty()), [await text(p, id2), await J(p, () => isDirty())]);
    await edit(p, '確認'); await p.keyboard.type('中'); const html = await J(p, () => { const f = uiEl('svg-editor'); f._keepOpen = true; const r = buildSaveHtml('t'); f._keepOpen = false; return typeof r === 'string' ? r : r.html; });
    ck('保存するファイルに、編集欄が入らない', !/id="svg-editor"/.test(html) && await active(p)); await key(p, 'Escape');
    await J(p, () => { window._wait = 300; editLaneName(S.lanes[0].id); }); await sleep(150); await p.keyboard.type('甲'); await key(p, 's', 'Control'); await sleep(600); ck('レーン名の編集中に保存しても、欄が開いたまま', await active(p)); await key(p, 'Escape');
    await edit(p, '変更cvX'); await J(p, () => { window._wait = 600; }); await key(p, 's', 'Control'); const c = await J(p, id => { const r = document.querySelector('#g-nodes [data-nid="' + id + '"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, id2);
    await p.mouse.click(c[0], c[1]); await sleep(900); ck('待つ間に別のシェイプを押すと、編集を確定して閉じ、開き直さない', !await active(p) && await text(p, id) === '変更cvX');
    await edit(p, '変更cvX'); const g = await J(p, () => { window._saved = 0; const i = uiEl('svg-editor').querySelector('textarea,input'), ev = new KeyboardEvent('keydown', { key: 's', code: 'KeyS', ctrlKey: true, isComposing: true, bubbles: true, cancelable: true }); i.dispatchEvent(ev); return ev.defaultPrevented; }); await sleep(300);
    ck('変換中の Ctrl+S は、ブラウザの保存を止め、保存もしない', g && await J(p, () => window._saved) === 0 && await active(p)); await key(p, 'Escape');
  });

  group('監査の修正4: 変えずに閉じた時の履歴', async (p, ck) => {
    await setup(p, 'gantt', [node('t', 'gantt_task', '設計', undefined, undefined, { props: { startDate: '2026-12-07', endDate: '2026-12-18' } })]);
    const tid = await J(p, () => S.nodes.find(n => n.type === 'gantt_task').id), redoable = () => J(p, () => { S.gantt.title = '仮'; snap(); undo(); });
    await redoable(); await J(p, t => { openGanttEditor(t); confirmGanttEdit(); }, tid); await sleep(100); ck('タスクの編集画面を変えずに適用しても、Ctrl+Y が効く', await canRedo(p));
    await redoable(); await J(p, () => { openGanttHeadEditor(); closeGanttHeadEditor(true); }); await sleep(100); ck('見出しの編集を変えずに閉じても、Ctrl+Y が効く', await canRedo(p));
    await J(p, t => { openGanttEditor(t); document.getElementById('gm-name').value = '設計A'; confirmGanttEdit(); }, tid); ck('変えて適用すると、図に入る', await J(p, () => S.nodes.some(n => n.text === '設計A')));
    await setup(p, 'orgchart', [node('o', 'org_node', '本部', 200, 80)]); const oid = await J(p, () => S.nodes[0].id); await J(p, () => { S.nodes[0].x += 1; snap(); undo(); });
    await J(p, o => { openOrgEditor(o); confirmOrgEdit(); }, oid); await sleep(100); ck('樹状図のノードの編集を変えずに閉じても、Ctrl+Y が効く', await canRedo(p));
  });

  group('監査の修正4: 編集中の文字サイズと揃え', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); const id = await idOf(p, '申請'), h0 = await J(p, () => S.hi), st = () => J(p, id => { const n = S.nodes.find(n => n.id === id); return [n.text, n.fontSize || 12, n.textAlign || ''].join('|'); }, id), s0 = await st();
    await edit(p, '申請'); await p.keyboard.type('書'); await J(p, () => { stepFontSize(1); setTextAlign('left'); }); await sleep(150); await p.keyboard.type('類'); await key(p, 'Escape');
    ck('Esc で、文字も文字サイズも揃えも編集の前に戻り、履歴も増えない', await st() === s0 && await J(p, () => S.hi) === h0, [await st(), await J(p, () => S.hi) - h0]);
    await edit(p, '申請'); await p.keyboard.type('書'); await J(p, () => { stepFontSize(1); setTextAlign('left'); }); await sleep(150); await key(p, 'Enter');
    ck('Enter では残り、履歴は 1 件', (await st()).endsWith('|left') && await J(p, () => S.hi) === h0 + 1); await J(p, () => undo()); ck('Ctrl+Z 1 回で、まとめて戻る', await st() === s0);
    await edit(p, '申請'); await J(p, () => setTextAlign('right')); await sleep(150); await key(p, 'Enter'); ck('揃えだけ変えて Enter でも残る', (await st()).endsWith('|right'));
  });

  group('監査の修正4: 整列と配置', async (p, ck) => {
    await J(p, () => { hideNewModal(); }); await run(p, 'doc.new', { template: 'inquiry', force: true });
    for (const o of ['vertical', 'horizontal']) {
      if (o === 'horizontal') await J(p, () => toggleOrientation()); await run(p, 'layout.auto'); await sleep(200);
      const r = await J(p, () => { const e = S.edges.find(x => x.label === '未解決'), g = e && _edgeLabelGeom[e.id]; if (!g) return null; return S.nodes.filter(n => !isGroupType(n.type)).filter(n => Math.abs(g.mx - (n.x + n.w / 2)) < (g.w + n.w) / 2 && Math.abs(g.my - (n.y + n.h / 2)) < (g.h + n.h) / 2).map(n => n.text); });
      ck(o + ': 整列しても、戻り線のラベル「未解決」がシェイプに重ならない', Array.isArray(r) && r.length === 0, r);
    }
    await setup(p, 'mindmap'); await run(p, 'import.text', { format: 'outline-mindmap', text: '中心\n  甲\n    甲1\n    甲2\n  乙\n    乙1\n  丙', force: true }); await run(p, 'doc.set', { mindLayout: 'tree' }); await run(p, 'layout.auto');
    const o0 = await overlap(p), side = await J(p, () => { const r = mindRoot(), k = mindChildren(r.id); mindAddChild(r.id); const n = mindChildren(r.id).find(c => !k.includes(c)); render(); return [n.x, Math.min(...k.map(c => c.x))]; });
    ck('樹形: 中心に足した子は、右の列に置く', side[0] >= side[1] - 30 && await overlap(p) <= o0, side);
    await J(p, () => { mindAddChild(S.nodes.find(n => n.text === '甲').id); render(); }); ck('樹形: 中心以外に足した子も、ほかに重ならない', await overlap(p) <= o0, await overlap(p));
    for (const [t, top] of [['swimlane', 40], ['flowchart', 30]]) {
      await setup(p, t, [node('a', 'rect', '受付', 60, 140), node('b', 'rect', '確認', 60, 260)]);
      const g = () => J(p, () => { const n = S.nodes.find(n => n.type === 'group_box'); return [n.x, n.y, n.w, n.h].map(Math.round).join(); });
      await J(p, top => { const a = S.nodes.filter(n => n.type === 'rect'), x0 = Math.min(...a.map(n => n.x)) - 12, y0 = Math.min(...a.map(n => n.y)) - top, x1 = Math.max(...a.map(n => n.x + n.w)) + 12, y1 = Math.max(...a.map(n => n.y + n.h)) + 12; S.nodes.unshift({ id: uid(), type: 'group_box', text: 'グループ', x: x0, y: y0, w: x1 - x0, h: y1 - y0 }); snap(); render(); }, top);
      const g0 = await g(); await J(p, () => toggleOrientation()); const st = await J(p, () => JSON.stringify(docState())); await J(p, st => importState(JSON.parse(st), true), st); await sleep(200); await J(p, () => toggleOrientation());
      ck(t + ': 縦横を往復すると（途中で保存して開き直しても）、グループ枠が元の大きさに戻る', await g() === g0, [g0, await g()]);
    }
  });
};
