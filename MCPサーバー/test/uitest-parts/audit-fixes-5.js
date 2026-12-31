// 全体監査（v9.2.4）で見つけた指摘の修正（v9.2.5）の画面の試験。uitest.js から読み込む
'use strict';

module.exports = function registerAuditFixGroups5({ group, setup, node, link, key, click, menuClick, idOf, J, sleep }) {
  const FLOW = [node('a', 'rect', '申請', 60, 120), node('b', 'rect', '承認', 60, 260), link('a', 'b')];
  const run = (p, name, args) => J(p, (n, a) => MDM.run(n, a), name, args || {});
  const task = (ref, text, s, e, more) => node(ref, 'gantt_task', text, undefined, undefined, { props: Object.assign({ startDate: s, endDate: e }, more || {}) });
  const gantt = p => J(p, () => [S.gantt.scale, S.gantt.startDate, S.gantt.endDate || ''].join('|'));
  const shown = (p, id) => J(p, id => { const m = document.getElementById(id); return !!m && getComputedStyle(m).display !== 'none'; }, id);
  const said = p => J(p, () => document.getElementById('toast').textContent + '／' + document.getElementById('hint').textContent);

  // ── D-3: 工程表の目盛りの数の上限 ──
  group('監査の修正5: 工程表の目盛りの上限', async (p, ck) => {
    await setup(p, 'gantt', [task('t', '設計', '2027-01-04', '2027-01-15')]); await run(p, 'gantt.set', { startDate: '2027-01-01', endDate: '2027-03-31', scale: 'hour' }); await J(p, () => { uiPane('gantt', true); }); await sleep(300);
    const g0 = await gantt(p), c = await J(p, () => { const r = document.getElementById('gantt-end-sb').getBoundingClientRect(); return [r.x + 20, r.y + r.height / 2]; });
    await p.mouse.click(c[0], c[1]); await sleep(200); const t0 = Date.now(); for (const ch of '20621231') await p.keyboard.press(ch); await p.keyboard.press('Enter'); await sleep(300);
    ck('目盛りが「時」の時に、完了日の年を 2062 と打つと、変えずに理由を知らせる', await gantt(p) === g0 && /期間が長すぎます.*「時」.*約 2 年/.test(await said(p)) && Date.now() - t0 < 10000, [await gantt(p), await said(p), Date.now() - t0]);
    ck('完了日の欄は、元の日付に戻る', await J(p, () => document.getElementById('gantt-end-sb').value) === '2027-03-31');
    ck('目盛りが「時」で 1 年半の期間は、断らない', (await run(p, 'gantt.set', { endDate: '2028-06-30' })).ok && (await gantt(p)).endsWith('2028-06-30'));
    await run(p, 'gantt.set', { scale: 'day', endDate: '2062-12-31' }); ck('目盛りが「日」で 36 年の期間は、断らない', await gantt(p) === 'day|2027-01-01|2062-12-31', await gantt(p));
    await p.select('#gantt-scale-sb', 'hour'); await sleep(300);
    ck('その期間のまま時間スケールを「時」に変えると、変えずに知らせ、欄も「日」に戻る', await gantt(p) === 'day|2027-01-01|2062-12-31' && await J(p, () => document.getElementById('gantt-scale-sb').value) === 'day' && /時間スケールを変更できません/.test(await said(p)), [await gantt(p), await said(p)]);
    const h = await J(p, () => S.hi), r = await run(p, 'gantt.set', { scale: 'hour' }), r2 = await run(p, 'gantt.set', { scale: 'day', startDate: '1900-01-01', endDate: '2100-12-31' });
    ck('命令 gantt.set も、上限を超える目盛りと期間を誤りにし、図を変えない', !r.ok && /期間が長すぎます/.test(r.error) && !r2.ok && /期間が長すぎます/.test(r2.error) && await gantt(p) === 'day|2027-01-01|2062-12-31' && await J(p, () => S.hi) === h, [r.error, r2.error, await gantt(p)]);
    // 完了日が空（自動）の工程表は、タスクの終了日まで軸が延びる
    await run(p, 'gantt.set', { endDate: '2027-03-31' }); await run(p, 'gantt.set', { scale: 'hour' }); await run(p, 'gantt.set', { endDate: null }); const tid = await idOf(p, '設計');
    const u = await run(p, 'ops.apply', { ops: [{ op: 'node.update', id: tid, props: { endDate: '2062-12-31T00:00' } }] }); ck('完了日が空の時、命令でタスクの終了日を遠い年にすると誤りにする', !u.ok && /期間が長すぎます/.test(u.error), u.error || u.result);
    await J(p, t => { openGanttEditor(t); document.getElementById('gm-end').value = '2062-12-31T00:00'; confirmGanttEdit(); }, tid); await sleep(150);
    ck('完了日が空の時、タスクの編集でも適用せずに欄の下で知らせる', await shown(p, 'gantt-modal') && /期間が長すぎます/.test(await J(p, () => (document.querySelector('#gantt-modal-box .gm-err') || {}).textContent || '')) && await J(p, t => S.nodes.find(n => n.id === t).endDate, tid) === '2027-01-15', await J(p, () => (document.querySelector('#gantt-modal-box .gm-err') || {}).textContent));
    await J(p, () => closeGanttModal());
    // 読み込みは、開けなくせず、目盛りを粗くして開く
    const st = (scale, s, e) => ({ diagramType: 'gantt', lanes: [], edges: [], nodes: [{ id: 'n1', type: 'gantt_task', text: 'T', row: 0, startDate: s, endDate: s }], gantt: { scale, startDate: s, endDate: e, colWidth: 24, wrap: scale === 'hour' ? 'day' : 'off' } });
    let t1 = Date.now(), l = await run(p, 'doc.load', { state: st('hour', '2027-01-01', '2062-12-31'), force: true }); await sleep(200);
    ck('目盛りが「時」で 36 年の図を読み込むと、「日」にして開き、知らせる', l.ok && await J(p, () => [S.gantt.scale, S.gantt.wrap, S.gantt.colWidth].join()) === 'day,off,32' && /時間スケールを「時」から「日」に変更しました/.test(await said(p)) && Date.now() - t1 < 15000, [l.error, await J(p, () => [S.gantt.scale, S.gantt.wrap, S.gantt.colWidth].join()), await said(p), Date.now() - t1]);
    t1 = Date.now(); l = await run(p, 'doc.load', { state: st('hour', '1900-01-01', '2100-12-31'), force: true }); await sleep(200);
    ck('1900〜2100 年の図は、「週」にして開く', l.ok && await J(p, () => S.gantt.scale) === 'week' && Date.now() - t1 < 15000, [l.error, await J(p, () => S.gantt.scale), Date.now() - t1]);
    l = await run(p, 'doc.load', { state: st('hour', '2027-01-01', '2027-12-31'), force: true }); ck('上限に収まる図は、目盛りを変えずに開く', l.ok && await J(p, () => [S.gantt.scale, S.gantt.wrap].join()) === 'hour,day', await J(p, () => [S.gantt.scale, S.gantt.wrap].join()));
  });

  // ── C-7: 命令の値の確認 ──
  group('監査の修正5: 命令で渡す工程表の値', async (p, ck) => {
    await setup(p, 'gantt', [task('t', '設計', '2027-01-04', '2027-01-15')]); const n0 = await J(p, () => S.nodes.length), h0 = await J(p, () => S.hi), tid = await idOf(p, '設計');
    const add = props => run(p, 'ops.apply', { ops: [{ op: 'node.add', type: 'gantt_task', text: '追加', props }] }), upd = props => run(p, 'ops.apply', { ops: [{ op: 'node.update', id: tid, props }] });
    const bad = [['終了日が開始日より前', await add({ startDate: '2027-02-10', endDate: '2027-02-01' }), /endDate.*より前/], ['存在しない日付', await add({ startDate: '2027-02-31', endDate: '2027-03-05' }), /実在する日付/], ['日付でない文字', await add({ startDate: 'abc' }), /実在する日付/],
      ['年が範囲の外', await add({ startDate: '2150-01-01', endDate: '2150-01-05' }), /1900〜2100/], ['進捗 150', await add({ progress: 150 }), /0〜100/], ['進捗 -5', await upd({ progress: -5 }), /0〜100/], ['開始日だけを終了日より後へ', await upd({ startDate: '2027-02-01' }), /endDate.*より前/],
      ['マイルストーンの存在しない日付', await run(p, 'ops.apply', { ops: [{ op: 'node.add', type: 'gantt_milestone', text: '検収', props: { date: '2027-04-31' } }] }), /実在する日付/]];
    bad.forEach(([name, r, re]) => ck('命令は誤りを返す: ' + name, !r.ok && re.test(r.error), r.error || r.result));
    ck('誤りの後は、図も履歴も変わらない', await J(p, () => S.nodes.length) === n0 && await J(p, () => S.hi) === h0);
    const ok = [await add({ startDate: '2027-02-01', endDate: '2027-02-01', progress: 100 }), await upd({ startDate: '2027-01-05', endDate: '2027-01-20', progress: 0 }), await upd({ progress: 35.5 })]; ck('画面で入力できる値は、これまでどおり入る', ok.every(r => r.ok) && await J(p, () => S.nodes.length) === n0 + 1, ok.map(r => r.error));
    const gs = [await run(p, 'gantt.set', { startDate: '2027-02-31' }), await run(p, 'gantt.set', { endDate: '2027-06-31' })]; ck('gantt.set も、存在しない日付を誤りにする', gs.every(r => !r.ok && /実在する日付/.test(r.error)), gs.map(r => r.error));
    const pf = [await run(p, 'doc.set', { printFitTall: 0 }), await run(p, 'doc.set', { printFitTall: 11 }), await run(p, 'doc.set', { printFitWide: -1 })]; ck('doc.set の印刷のページ数は、範囲の外を誤りにする', pf.every(r => !r.ok && /1〜10/.test(r.error)), pf.map(r => r.error || r.result));
    const pk = [await run(p, 'doc.set', { printFitTall: 3 }), await run(p, 'doc.set', { printFitTall: null })]; ck('1〜10 と null は、これまでどおり', pk.every(r => r.ok) && await J(p, () => S.printFitTall) === null, pk.map(r => r.error));
    const l = await run(p, 'doc.load', { force: true, state: { diagramType: 'gantt', lanes: [], edges: [], nodes: [{ id: 'n1', type: 'gantt_task', text: '旧', row: 0, startDate: '2027-02-10', endDate: '2027-02-01', progress: 150 }], gantt: { startDate: '2027-02-01', endDate: '2027-03-31' } } });
    ck('読み込みには掛けない（古い図を開ける）', l.ok && await J(p, () => S.nodes[0].progress) === 150, l.error);
    await setup(p, 'swimlane', [], ['甲', '乙', '丙']); const cl = await run(p, 'ops.apply', { ops: [{ op: 'node.add', type: 'crosslane', text: '会議', props: { y: 300 } }] }); ck('複数レーン系の props の y は、無視せずに誤りにする', !cl.ok && /mainPos/.test(cl.error), cl.error || cl.result);
    ck('複数レーン系の mainPos は、これまでどおり', (await run(p, 'ops.apply', { ops: [{ op: 'node.add', type: 'crosslane', text: '会議', props: { mainPos: 300 } }] })).ok);
  });

  // ── C-3・C-9: 工程表の作図点検 ──
  group('監査の修正5: 工程表の作図点検', async (p, ck) => {
    await setup(p, 'gantt'); const base = await run(p, 'doc.check', {}); ck('新しい工程表の見本に、指摘は出ない', base.ok && base.result.findings.length === 0, base.result && base.result.findings);
    const tpl = await J(p, () => Object.keys(TEMPLATES).filter(k => TEMPLATES[k].type === 'gantt')), tf = []; for (const k of tpl) { await run(p, 'doc.new', { template: k, force: true }); tf.push([k, (await run(p, 'doc.check', {})).result.findings.map(x => x.message)]); }
    ck('工程表のテンプレートに、指摘は出ない', tf.every(x => x[1].length === 0), tf);
    await setup(p, 'gantt'); await J(p, () => { S.nodes = []; S.edges = []; }); await run(p, 'gantt.set', { startDate: '2026-12-01', endDate: '2027-01-31', scale: 'day' });
    await run(p, 'ops.apply', { ops: [task('a', '設計', '2026-12-07', '2026-12-18'), task('b', '製作', '2026-12-10', '2026-12-22'), task('c', '検査', '2026-12-23', '2026-12-24'), link('a', 'b'), link('b', 'c')] });
    const f1 = (await run(p, 'doc.check', {})).result.findings; ck('先行のタスクが終わる前に始まるタスクを「依存」として指摘する', f1.length === 1 && f1[0].kind === '依存' && f1[0].message === '「製作」が、先行の「設計」が終わる前に始まります' && f1[0].id === await idOf(p, '製作'), f1);
    await J(p, () => { uiPane('check', true); }); await sleep(250); const card = await J(p, () => [...document.querySelectorAll('#check-list .ck')].map(x => x.textContent));
    ck('点検の欄にも表示する', card.length === 1 && card[0].includes('先行の「設計」が終わる前に始まります') && await J(p, () => document.getElementById('check-sum').textContent) === '指摘 1 件', card);
    await click(p, '#check-list .ck .m'); await sleep(250); ck('指摘を押すと、2 つのタスクを選択する', await J(p, () => S.sel.length) === 2, await J(p, () => S.sel));
    await run(p, 'gantt.reschedule', {}); const f2 = (await run(p, 'doc.check', {})).result.findings; ck('日程調整の後は、指摘が消える', f2.length === 0, f2);
    await run(p, 'gantt.set', { endDate: '2026-12-24' }); const f3 = (await run(p, 'doc.check', {})).result.findings.map(x => x.kind + ':' + x.message);
    ck('完了日より後に終わるタスク・後に始まるタスクを、別々に指摘する', f3.length === 2 && f3.includes('期間:「製作」が工程表の完了日より後に終わります') && f3.includes('期間:「検査」が工程表の完了日より後に始まります'), f3);
    await run(p, 'gantt.set', { endDate: null }); ck('完了日が空の時は、指摘しない', (await run(p, 'doc.check', {})).result.findings.length === 0);
  });

  // ── D-5: 「保存していない変更があります」の窓のキー ──
  group('監査の修正5: 未保存の確認の窓のキー', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); const guard = async () => { await J(p, () => { S.nodes[0].x += 1; snap(); render(); window._next = 0; document.getElementById('diagram-name').focus(); guardDiscard('試験', () => { window._next++; }); }); await sleep(120); };
    await guard(); ck('窓を開くと、フォーカスは［キャンセル］に入る', await shown(p, 'save4-modal') && await J(p, () => document.activeElement.id) === 'save4-cancel', await J(p, () => document.activeElement.id));
    await key(p, 'Enter'); await sleep(120); ck('開いた直後の Enter は［キャンセル］（図を捨てない）', !await shown(p, 'save4-modal') && await J(p, () => _next) === 0 && await J(p, () => isDirty()), await J(p, () => _next));
    ck('閉じると、フォーカスは窓を開く前の所に戻る', await J(p, () => document.activeElement.id) === 'diagram-name', await J(p, () => document.activeElement.id));
    await guard(); await key(p, 'Escape'); await sleep(120); ck('Esc は［キャンセル］と同じ', !await shown(p, 'save4-modal') && await J(p, () => _next) === 0 && await J(p, () => isDirty()));
    await guard(); const seen = []; for (let i = 0; i < 6; i++) { await key(p, 'Tab'); seen.push(await J(p, () => document.getElementById('save4-modal').contains(document.activeElement) ? document.activeElement.id : '外')); }
    ck('Tab は窓の中のボタンだけを回る', !seen.includes('外') && new Set(seen).size >= 2 && seen.includes('save4-discard'), seen);
    await key(p, 'Tab', 'Shift'); const n1 = await J(p, () => S.nodes.length); await key(p, 'Delete'); await key(p, 'z', 'Control'); ck('窓の表示中のキーは、後ろの図に届かない', await J(p, () => S.nodes.length) === n1 && await shown(p, 'save4-modal'));
    await J(p, () => document.activeElement.blur()); await key(p, 'Escape'); await sleep(120); ck('フォーカスが窓の外にある時の Esc でも閉じる', !await shown(p, 'save4-modal') && await J(p, () => _next) === 0);
    await guard(); await click(p, '#save4-discard'); await sleep(120); ck('［保存しない］を押した時だけ、次へ進む', !await shown(p, 'save4-modal') && await J(p, () => _next) === 1);
  });

  // ── D-6: 窓を開いている間の Ctrl+S ──
  group('監査の修正5: 窓の表示中の Ctrl+S', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await J(p, () => { window._picks = 0; window.showSaveFilePicker = async () => { window._picks++; throw new DOMException('x', 'AbortError'); }; S.nodes[0].x += 1; snap(); render(); });
    await J(p, () => openManual()); await sleep(200); await J(p, () => { toastHide(); hint(''); }); await key(p, 's', 'Control'); await sleep(150);
    ck('業務手順書の窓の表示中の Ctrl+S は、保存せず、保存していないことを知らせる', await J(p, () => _picks) === 0 && /保存していません.*窓を閉じてから保存してください/.test(await said(p)) && await shown(p, 'manual-modal') && await J(p, () => isDirty()), await said(p));
    await key(p, 'Escape'); await sleep(120); await J(p, () => { toastHide(); }); await key(p, 's', 'Control'); await sleep(150); ck('窓を閉じた後の Ctrl+S は、保存画面を開く', await J(p, () => _picks) === 1);
    await setup(p, 'gantt', [task('t', '設計', '2027-01-04', '2027-01-15')]); await J(p, t => { openGanttEditor(t); toastHide(); }, await idOf(p, '設計')); await sleep(150); await key(p, 's', 'Control'); await sleep(150);
    ck('タスクの編集の窓でも、同じ知らせを出す', /窓を閉じてから保存してください/.test(await said(p)) && await shown(p, 'gantt-modal'), await said(p)); await J(p, () => closeGanttModal());
  });

  // ── C-11: PNG・SVG のファイル名 ──
  group('監査の修正5: PNG と SVG のファイル名', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await J(p, () => { window._saved = []; const o = dl; dl = (b, n) => _dlCapture ? o(b, n) : _saved.push([n, b.type]); });
    await click(p, '#btn-out'); const m = await menuClick(p, 'PNG'); await p.waitForFunction(() => _saved.length === 1, { timeout: 10000 }).catch(() => {});
    ck('［出力］→［PNG］のファイル名は、図の名称', m === true && JSON.stringify(await J(p, () => _saved)) === '[["試験図.png","image/png"]]', [m, await J(p, () => _saved)]);
    const names = async () => [(await run(p, 'export.png', {})).result.fileName, (await run(p, 'export.svg', {})).result.fileName];
    ck('命令 export.png・export.svg の fileName も同じ', (await names()).join() === '試験図.png,試験図.svg', await names());
    await run(p, 'doc.set', { name: '受注/出荷: 2027' }); ck('ファイル名に使えない文字は _ にする', (await names()).join() === '受注_出荷_ 2027.png,受注_出荷_ 2027.svg', await names());
    await run(p, 'doc.set', { name: '' }); const dt = await J(p, () => getDT().name); ck('名称が空の時は、図種の名前（印刷と同じ）', (await names()).join() === dt + '.png,' + dt + '.svg' && (await run(p, 'export.pdf', {})).result.fileName === dt + '.pdf', [await names(), dt]);
  });
};
