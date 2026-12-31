// 全体監査（v9.2.4）で見つけた指摘の修正（v9.2.5）の画面の試験。uitest.js から読み込む
'use strict';

module.exports = function registerAuditFixGroups5({ group, setup, node, link, key, click, nodeClick, menuClick, idOf, mid, at, st, J, sleep }) {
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
  // ════ 使いやすさの指摘（A・B・C の一部） ════
  const hintText = p => J(p, () => document.getElementById('hint').textContent);
  const press = async (p, sel) => { const c = await mid(p, sel); await p.mouse.click(c[0], c[1]); await sleep(200); };

  // ── A-1・B-6・A-17・B-5・A-8・A-19・A-16: 案内の文言 ──
  group('監査の修正5: 配置と選択の案内', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await J(p, () => uiPane('shape', true)); await sleep(100);
    await press(p, '#ps-rect'); ck('パレットを押した時の案内に、名称の入れ方がある', /名称は、置いた後にダブルクリックで入力/.test(await hintText(p)), await hintText(p)); await key(p, 'Escape');
    const c = await mid(p, '#ps-rect'), w = await mid(p, '#canvas-wrap'); await p.mouse.move(c[0], c[1]); await p.mouse.down(); await p.mouse.move(w[0], w[1] + 120, { steps: 6 }); await p.mouse.up(); await sleep(200);
    let s = await st(p); ck('パレットからドラッグで置いた直後に、名称の入れ方を案内する（選択はしない）', s.n === 3 && s.sel === 0 && /配置しました。名称は、ダブルクリックで入力/.test(await hintText(p)), [s, await hintText(p)]);
    await nodeClick(p, '申請'); let h = await hintText(p);
    ck('シェイプを 1 つ選択した時の案内に、次の工程の作り方がある', /次の工程は、選択を外してシェイプに近づけ、○＋を押す/.test(h) && /ダブルクリックで文字編集/.test(h), h);
    await J(p, () => { S.sel = [S.edges[0].id]; render(); }); h = await hintText(p); ck('ラベルの無い線を選択した時の案内は、線のダブルクリックでラベルを入力', h.startsWith('線をダブルクリックでラベルを入力'), h);
    const all = await J(p, () => { const out = []; S.sel = [S.nodes[0].id]; render(); out.push(selHintMsg()); S.sel = [S.edges[0].id]; S.edges[0].label = '可'; render(); out.push(selHintMsg()); return out.join('｜'); });
    ck('案内に「Dblクリック」を使わない', !/Dbl/.test(all) && /線をダブルクリックでラベルを編集/.test(all), all);
    await setup(p, 'gantt', [task('t', '設計', '2027-01-04', '2027-01-15')]); await J(p, () => { S.sel = [S.nodes[0].id]; render(); }); h = await hintText(p); ck('工程表の案内も「ダブルクリックで詳細編集」', /ダブルクリックで詳細編集/.test(h) && !/Dbl/.test(h), h);
    // レーンの［✕］
    await setup(p, 'swimlane', FLOW); await J(p, () => uiPane('lane', true)); await sleep(100); const n0 = (await st(p)).n; await press(p, '#lane-list .lr .ldel'); s = await st(p); h = await hintText(p);
    ck('レーンの［✕］の後の案内に、一緒に消したシェイプの数がある', n0 === 2 && s.n === 0 && /と、中のシェイプ 2 個を削除しました（Ctrl\+Z で戻せます）/.test(h), [n0, s, h]);
    await press(p, '#lane-list .lr .ldel'); h = await hintText(p); ck('シェイプの無いレーンの時は、数を出さない', /」を削除しました/.test(h) && !/中のシェイプ/.test(h), h);
    // 何もない図の［整列］
    await setup(p, 'swimlane'); await J(p, () => { hint(''); document.querySelector('[onclick^="autoLayout("]').click(); }); ck('何もない図で［整列］を押すと、並べるシェイプが無いことを知らせる', await hintText(p) === '並べるシェイプがありません', await hintText(p));
    ck('未保存の確認の窓のボタンは「名前をつけて保存」', await J(p, () => document.getElementById('save4-as').textContent) === '名前をつけて保存');
  });

  // ── A-5・B-2: マインドマップの案内 ──
  group('監査の修正5: マインドマップの案内', async (p, ck) => {
    await setup(p, 'mindmap'); await J(p, () => { hideNewModal(); doSelectDiagramType('mindmap'); uiPane('shape', true); }); await sleep(150); let h = await hintText(p);
    ck('最初の案内は、Tab と Enter での作り方', /ノードを選択して Tab で子・Enter で同じ階層のノードを追加/.test(h) && !/クリックして枝を追加/.test(h), h);
    await press(p, '#palette .ps'); h = await hintText(p); ck('パレットを押した時の案内は、どのノードの子になるかを知らせる', /選択中のノード（無ければ中心）の子として配置/.test(h), h);
    await press(p, '#palette .ps'); ck('もう一度押して取りやめると、最初の案内に戻る', /Tab で子/.test(await hintText(p)), await hintText(p));
    const n0 = (await st(p)).n; await J(p, () => { S.sel = [S.nodes[0].id]; render(); }); await key(p, 'Tab'); await p.keyboard.type('課題'); await key(p, 'Enter'); await sleep(120);
    ck('案内どおり、中心トピックを選択して Tab を押すと、子のノードができる', (await st(p)).n === n0 + 1 && !!await idOf(p, '課題'), await st(p));
  });

  // ── A-3: 次の工程があるシェイプの ○＋ ──
  group('監査の修正5: 分岐になる ○＋ の予告', async (p, ck) => {
    const plus = async (p, text) => { const r = await J(p, t => flowClient(S.nodes.find(n => n.text === t)), text), cx = (r.left + r.right) / 2; await p.mouse.move(cx, (r.top + r.bottom) / 2); await p.mouse.move(cx, r.bottom + 12, { steps: 4 }); await sleep(60);
      const ic = await J(p, () => { const c = document.querySelector('#g-nodes .qc-icon[opacity="1"] circle'); if (!c) return null; const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }) || [cx, r.bottom + 12];   // 監査 A-2: 線が出ている辺では、○＋は線と重ならない位置にずれている
      await p.mouse.move(ic[0], ic[1], { steps: 2 }); await sleep(40); await p.mouse.click(ic[0], ic[1]); await sleep(100); };
    const pv = p => J(p, () => [...document.querySelectorAll('.flow-pv text')].map(t => t.textContent).join('/'));
    await setup(p, 'swimlane', FLOW); await plus(p, '申請'); let h = await hintText(p);
    ck('次の工程があるシェイプの ○＋ は、予告に「分岐として追加」と出す', (await pv(p)).includes('分岐として追加'), await pv(p));
    ck('案内で、途中に入れる方法（線の上に置く）を知らせる', /^分岐として追加します（途中に入れる時は、パレットのシェイプを線の上に置きます）/.test(h), h);
    await key(p, '1'); await sleep(150); h = await hintText(p); ck('作った後の案内も、分岐になったことを知らせる', /^分岐として追加しました/.test(h) && await J(p, () => S.edges.filter(e => e.from === S.nodes.find(n => n.text === '申請').id).length) === 2, h);
    await key(p, 'Escape'); await key(p, 'Escape'); await J(p, () => { S.sel = []; render(); });
    await plus(p, '承認'); h = await hintText(p); ck('次の工程が無いシェイプの ○＋ は、これまでどおり', !(await pv(p)).includes('分岐') && /^次の工程の種類を選択/.test(h), [await pv(p), h]); await key(p, 'Escape');
  });

  // ── A-4: 簡易書式の位置 ──
  group('監査の修正5: 簡易書式と接続線', async (p, ck) => {
    await setup(p, 'swimlane', [node('a', 'rect', '申請', 60, 120), node('b', 'rect', '承認', 60, 300), link('a', 'b')]); await nodeClick(p, '承認'); await sleep(200);
    const r = await J(p, () => { const q = document.querySelector('.quick-fmt').getBoundingClientRect(), a = { left: q.left, top: q.top, right: q.right, bottom: q.bottom }, svg = document.getElementById('diagram-svg').getBoundingClientRect();
      const hit = _edgeSnapSegs.filter(s => { const b = s.v ? { left: s.c, right: s.c, top: s.a, bottom: s.b } : { left: s.a, right: s.b, top: s.c, bottom: s.c }; return a.left < svg.left + b.right * zoomLevel && a.right > svg.left + b.left * zoomLevel && a.top < svg.top + b.bottom * zoomLevel && a.bottom > svg.top + b.top * zoomLevel; }).length;
      return { shown: document.querySelector('.quick-fmt').style.display !== 'none', hit, segs: _edgeSnapSegs.length }; });
    ck('入ってくる線のあるシェイプを選択した時、簡易書式は線に重ならない', r.shown && r.segs > 0 && r.hit === 0, r);
  });

  // ── A-7: 図の外の灰色の所 ──
  group('監査の修正5: 図の外を押して選択を外す', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await J(p, () => uiPane('shape', true)); await sleep(100);
    const out = await J(p, () => { const w = document.getElementById('canvas-wrap').getBoundingClientRect(), s = document.getElementById('diagram-svg').getBoundingClientRect(), x = Math.min(w.left + document.getElementById('canvas-wrap').clientWidth - 30, s.right + 60), y = w.top + 300, t = document.elementFromPoint(x, y); return [x, y, t && t.id, x > s.right]; });
    ck('試験の前提: レーンの外に、灰色の所がある', out[2] === 'canvas-wrap' && out[3], out);
    await nodeClick(p, '申請'); const hi = (await st(p)).hi; await p.mouse.click(out[0], out[1]); await sleep(200); let s = await st(p);
    ck('図の外の灰色の所を押すと、選択を外す（履歴は増えない）', s.sel === 0 && s.hi === hi, s);
    await nodeClick(p, '申請'); await press(p, '#ps-rect'); const armed = await J(p, () => [activePal, S.sel.length]); await p.mouse.click(out[0], out[1]); await sleep(200); s = await st(p);
    ck('パレットの配置を待っている間は、何もしない', armed[0] === 'rect' && s.sel === armed[1] && s.n === 2 && await J(p, () => activePal) === 'rect', [armed, s]); await key(p, 'Escape');
  });

  // ── A-10: ［＋ レーンを追加］ ──
  group('監査の修正5: レーンの追加と名称', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await J(p, () => uiPane('lane', true)); await sleep(100); const n0 = await J(p, () => S.lanes.length); await press(p, '#add-lane-btn');
    const f = await J(p, () => { const a = document.activeElement, l = [...document.querySelectorAll('#lane-list .lname')].pop(); return [a === l, a.selectionStart, a.selectionEnd, (a.value || '').length, S.lanes.length]; });
    ck('［＋ レーンを追加］を押すと、新しいレーンの名称の欄を全選択する', f[0] && f[1] === 0 && f[2] === f[3] && f[3] > 0 && f[4] === n0 + 1, f);
    await p.keyboard.type('経理部'); await key(p, 'Enter'); await sleep(120); ck('そのまま打つと、名称になる', await J(p, () => S.lanes[S.lanes.length - 1].name) === '経理部', await J(p, () => S.lanes.map(l => l.name)));
    await J(p, () => document.activeElement.blur()); const r = await run(p, 'ops.apply', { ops: [{ op: 'lane.add', name: '倉庫' }] });
    ck('命令で足したレーンには、カーソルを入れない', r.ok && await J(p, () => !document.activeElement.classList.contains('lname') && S.lanes[S.lanes.length - 1].name) === '倉庫', r);
  });

  // ── A-12・A-13・A-15・A-20: 表示 ──
  group('監査の修正5: 説明と見た目', async (p, ck) => {
    await setup(p, 'gantt', [task('t', '設計', '2027-01-04', '2027-01-15')]); const z = await J(p, () => { const b = document.getElementById('zoom-label'); return [b.textContent, b.title]; });
    ck('工程表の表示倍率（px）に、目盛り 1 つの幅だと説明がある', /px$/.test(z[0]) && /目盛り 1 つ.*の幅です/.test(z[1]), z);
    await setup(p, 'swimlane', FLOW); ck('ほかの図種では、元の説明に戻る', await J(p, () => document.getElementById('zoom-label').title) === '表示倍率を選択');
    const tips = () => J(p, () => { uiMenuState('menu-edit'); return [...document.querySelectorAll('#menu-edit button')].filter(b => b.disabled).map(b => b.querySelector('span:not(.ic)').textContent + '=' + b.title).join('｜'); });
    await click(p, '[onclick^="uiMenu(\'menu-edit\'"]'); await sleep(150); let t = await tips();
    ck('［編集 ▾］の押せない項目に、押せない理由がある', /コピー=シェイプを選択すると使えます/.test(t) && /削除=シェイプか接続線を選択すると使えます/.test(t) && /グループ化=シェイプを 2 個以上選択すると使えます/.test(t) && /グループ解除=グループ化したシェイプを選択すると使えます/.test(t), t);
    await key(p, 'Escape'); await nodeClick(p, '申請'); t = await J(p, () => { uiMenuState('menu-edit'); const b = document.querySelector('#menu-edit [onclick^="copySelection"]'); return [b.disabled, b.title]; });
    ck('押せるようになると、理由を消す', t[0] === false && t[1] === '', t);
    // 操作一覧の改行
    await J(p, () => uiPane('help', true)); await sleep(150);
    const lines = await J(p, () => [...document.querySelectorAll('.keys td')].map(td => { const x = td.firstChild; if (!x || x.nodeType !== 3) return ''; const r = document.createRange(); let out = '', last = null; for (let i = 0; i < x.length; i++) { r.setStart(x, i); r.setEnd(x, i + 1); const y = Math.round(r.getBoundingClientRect().top); if (last !== null && y !== last) out += '/'; out += x.data[i]; last = y; } return out; }).filter(s => s.includes('/')).join('｜'));
    ck('操作一覧は、語の途中で改行しない', !/右\/クリック|取\/り消す|保\/存|貼り付\/け|やり\/直す|移\/動|モー\/ド|ノー\/ド/.test(lines) && lines.length > 0, lines);
    // テキスト作図の窓のボタン
    await J(p, () => openText2Diagram()); await sleep(100);
    const css = await J(p, () => { const g = (s, ks) => { const c = getComputedStyle(document.querySelector(s)); return ks.map(k => c[k]).join(';'); }, ks = ['backgroundColor', 'color', 'paddingLeft', 'paddingTop', 'borderRadius', 'fontSize', 'borderTopColor', 'borderTopWidth'];
      return [g('#t2d-foot .btn-primary', ks), g('#save-modal-footer .btn-primary', ks), g('#t2d-foot button:not(.btn-primary)', ks), g('#save-modal-footer button:not(.btn-primary)', ks), [...document.querySelectorAll('#t2d-foot button')].map(b => b.textContent).join()]; });
    ck('テキスト作図の窓のボタンは、名前をつけて保存の窓と同じ見た目（ボタン名は同じ）', css[0] === css[1] && css[2] === css[3] && /rgb\(37, 99, 235\)/.test(css[0]) && css[4] === '⚡ 生成 (Ctrl+Enter),キャンセル', css);
    await J(p, () => closeText2Diagram());
  });

  // ── A-6・A-21: 機能検索の検索語 ──
  group('監査の修正5: 機能検索の検索語', async (p, ck) => {
    const find = (p, q) => J(p, q => { const ws = cmdNorm(q).split(/\s+/).filter(Boolean); return cmdItems().filter(i => ws.every(w => i.key.includes(w))).map(i => i.text); }, q);
    await setup(p, 'swimlane', FLOW); const WORDS = ['ズーム', '削除', '消す', 'ラベル', '矢印', '読み込み', '画像', 'エクセル', 'ヘルプ', '使い方', 'ショートカット', '復元', '横向き', 'スライド', '拡大', '縮小', '開く', 'ファイルを開く', '印刷', 'PDF', '保存'];
    const none = []; for (const w of WORDS) if (!(await find(p, w)).length) none.push(w);
    ck('ふだんの言葉で検索して、0 件にならない（スイムレーン図）', none.length === 0, none);
    await setup(p, 'gantt', [task('t', '設計', '2027-01-04', '2027-01-15')]); ck('工程表では「Excel」「エクセル」で Excel の出力が見つかる', (await find(p, 'Excel')).some(t => /Excel/.test(t)) && (await find(p, 'エクセル')).some(t => /Excel/.test(t)), [await find(p, 'Excel'), await find(p, 'エクセル')]);
    await setup(p, 'swimlane', FLOW); const names = await J(p, () => cmdItems().map(i => i.text)); ck('項目の表示名は変えない', ['インポート', '全体を表示', '発表表示'].every(t => names.includes(t)) && (await find(p, 'ズーム')).includes('全体を表示') && (await find(p, '読み込み')).includes('インポート') && (await find(p, 'スライド')).includes('発表表示'), await find(p, 'ズーム'));
    // 実際のキーで検索して、実行する
    await key(p, 'k', 'Control'); await sleep(150); await p.keyboard.type('ヘルプ'); await sleep(200); const rows = await J(p, () => [...document.querySelectorAll('#cmd-list button')].map(b => b.textContent)); await key(p, 'Enter'); await sleep(200);
    ck('Ctrl+K で「ヘルプ」と打って Enter を押すと、操作一覧の欄を表示する', rows.some(t => /操作一覧/.test(t)) && await J(p, () => document.getElementById('sidebar').dataset.pane) === 'help', [rows, await J(p, () => document.getElementById('sidebar').dataset.pane)]);
  });

  // ── B-1・B-3: 工程表 ──
  group('監査の修正5: 工程表の名称と表からの作成', async (p, ck) => {
    await setup(p, 'gantt', [task('t', '設計', '2027-01-04', '2027-01-15')]); await run(p, 'gantt.set', { startDate: '2027-01-01', endDate: '2027-01-31' }); const c = await at(p, '設計'); await p.mouse.click(c[0], c[1], { count: 2 }); await sleep(300);
    const f = await J(p, () => { const a = document.activeElement; return [a.id, a.selectionStart, a.selectionEnd, a.value]; });
    ck('タスクの編集の窓を開くと、名称の欄を全選択する', await shown(p, 'gantt-modal') && f[0] === 'gm-name' && f[1] === 0 && f[2] === 2 && f[3] === '設計', f);
    await p.keyboard.type('基本設計'); await key(p, 'Enter'); await sleep(200); ck('そのまま打って Enter を押すと、名称が置き換わる', !!await idOf(p, '基本設計') && !await idOf(p, '設計'), await J(p, () => S.nodes.map(n => n.text)));
    await J(p, () => uiPane('shape', true)); await sleep(100); await press(p, '#btn-gantt-table');
    const t = await J(p, () => [document.getElementById('t2d-format').value, document.getElementById('t2d-input').value, document.getElementById('t2d-msg').textContent, document.getElementById('btn-gantt-table').textContent]);
    ck('工程表の［表から作り直す］は、テキスト作図を工程表の例で開き、作り直すことを知らせる', await shown(p, 't2d-modal') && t[0] === 'csv-gantt' && /種別/.test(t[1]) && /公開,.*マイルストーン/.test(t[1]) && /今の工程表をこの表の内容で作り直します（Ctrl\+Z で戻せます）/.test(t[2]) && t[3] === '表から作り直す', t);
    const hi = (await st(p)).hi; await press(p, '#t2d-foot .btn-primary'); await sleep(300); const made = await J(p, () => [S.diagramType, S.nodes.filter(n => n.type === 'gantt_milestone').map(n => n.text).join(), S.nodes.filter(n => n.type === 'gantt_task').length]);
    ck('［生成］を押すと、例のとおりの工程表になる（「種別」がマイルストーンの行は、マイルストーン）', made[0] === 'gantt' && made[1] === '公開' && made[2] === 4, made);
    await key(p, 'z', 'Control'); await sleep(200); ck('Ctrl+Z 1 回で、作り直す前の工程表に戻る', !!await idOf(p, '基本設計') && (await st(p)).n === 1 && (await st(p)).hi === hi, await st(p));
    ck('機能検索にも出る', await J(p, () => cmdItems().some(i => i.text === '表から作り直す')));
    await setup(p, 'swimlane', FLOW); ck('ほかの図種では、出さない', await J(p, () => document.getElementById('gantt-table-tools').style.display) === 'none');
  });

  // ── B-4・C-6・C-5: 印刷 ──
  group('監査の修正5: 印刷の案内とページ数', async (p, ck) => {
    const print = async p => { await J(p, async () => { const o = window.open; window.open = () => ({ document: { open() {}, write() {}, close() {} }, focus() {}, print() {} }); try { hint(''); await expPDF(); } finally { window.open = o; } }); return hintText(p); };
    const WIDE = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(n => ({ name: 'レーン' + n }));
    await setup(p, 'swimlane', FLOW); let h = await print(p); const mm0 = await J(p, () => printTextMm(printViewBox().w, 100));
    ck('ふつうの大きさの図の印刷では、文字の大きさの案内を出さない', mm0 >= 1.5 && /^PDF出力/.test(h), [mm0, h]);
    await J(p, n => { for (let i = S.lanes.length; i < n; i++) addLane(); S.nodes[1].x = laneX(S.lanes[n - 1].id) + 40; S.nodes[1].lid = S.lanes[n - 1].id; snap(); render(); }, WIDE.length); h = await print(p); const mm = await J(p, () => printTextMm(printViewBox().w, 100));
    ck('用紙の幅に合わせて大きく縮小した時（文字が 1.5mm 未満）だけ、案内の先頭で知らせる', mm < 1.5 && h.startsWith('文字が小さくなります（用紙の上で約 ' + mm.toFixed(1) + 'mm）。ページ数を指定すると、分けて印刷できます'), [mm, h]);
    // ページ数の読み出し
    await J(p, () => { openPrintSet(); const w = document.getElementById('print-fit-wide'); w.value = '2'; w.dispatchEvent(new Event('input', { bubbles: true })); w.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(200);
    const e = await J(p, () => [document.getElementById('pdf-scale-eff').textContent, printPagePlan(100).scale, printPagePlan(100).pages, S.printFitWide]);
    ck('ページ数を指定した時の読み出しに、結果のページ数がある', e[3] === 2 && e[0] === '→ ' + e[1] + '%・' + e[2] + ' ページ' && e[2] >= 2, e);
    h = await print(p); ck('ページ数を指定して文字が大きくなれば、案内を出さない', /^PDF出力/.test(h) || /^文字が小さく/.test(h) === (await J(p, () => printTextMm(printViewBox().w, printPagePlan(100).scale))) < 1.5, h);
    await J(p, () => { const w = document.getElementById('print-fit-wide'); w.value = ''; w.dispatchEvent(new Event('input', { bubbles: true })); w.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(150);
    ck('指定を消すと、読み出しも消える', await J(p, () => document.getElementById('pdf-scale-eff').textContent) === '');
  });

  // ── B-9: マインドマップの「工程表を作成」 ──
  group('監査の修正5: 期限の無い対策の説明', async (p, ck) => {
    const load = (p, due) => J(p, async due => { hideNewModal(); const go = async (n, a) => { const r = await MDM.run(n, a); if (!r.ok) throw new Error(r.error); return r.result; };
      await go('import.text', { format: 'outline-mindmap', force: true, text: '備品管理\n  在庫が分からない\n    台帳のシステム化\n    棚卸を年4回に変更\n  発注が遅い\n    電子決裁の導入' });
      S.nodes.forEach(n => { if (mindDepth(n.id) === 2) n.type = 'mind_action'; }); render(); snapAsFirst();
      await go('ops.apply', { ops: Object.entries(due).map(([t, d]) => ({ op: 'node.update', id: S.nodes.find(n => n.text === t).id, props: { task: { who: '総務課', due: d } } })) }); S.sel = []; render(); markSaved(); mindTaskPlanOpen(); }, due);
    const dlg = p => J(p, () => { const m = uiEl('mind-plan-modal'), n = m && m.querySelector('.nodue'); return [n ? n.textContent : '', m ? m.querySelector('.dlg-foot').textContent : '']; });
    await load(p, { '台帳のシステム化': '2027-03-31' }); await sleep(200); let d = await dlg(p);
    ck('期限の無い対策がある時、件数と日付の扱いを窓に出す', /期限のない対策が 2 件あります。終了日は、開始日から 2 週間後にしています/.test(d[0]) && /対策 3 件（期限なし 2 件）/.test(d[1]), d);
    await J(p, () => [...document.querySelectorAll('.dlg-foot button')].find(b => b.textContent === 'キャンセル').click()); await sleep(100);
    await load(p, { '台帳のシステム化': '2027-03-31', '棚卸を年4回に変更': '2027-04-30', '電子決裁の導入': '2027-02-26' }); await sleep(200); d = await dlg(p);
    ck('全部の対策に期限がある時は、出さない', d[0] === '' && /対策 3 件/.test(d[1]) && !/期限なし/.test(d[1]), d);
    await J(p, () => [...document.querySelectorAll('.dlg-foot button')].find(b => b.textContent === 'キャンセル').click());
  });
  // ── A-2: 既定の間隔で並んだ工程の間の線 ──
  group('監査の修正5: 線の上に重ならない ○＋', async (p, ck) => {
    const NEAR = [node('a', 'rect', '受付', 60, 120), node('b', 'rect', '確認', 60, 200), link('a', 'b')];   // 既定の間隔（80px ごと。隙間 43px）
    const icon = p => J(p, () => { const c = document.querySelector('#g-nodes .qc-icon[opacity="1"] circle'); if (!c) return null; const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    const lineMid = p => J(p, () => { const m = polyAt(_edgeRouteCache[S.edges[0].id].wps, .5), r = document.getElementById('diagram-svg').getBoundingClientRect(); return [r.left + m[0] * zoomLevel, r.top + m[1] * zoomLevel]; });
    for (const [type, o, name] of [['swimlane', 'vertical', 'スイムレーン図・縦'], ['swimlane', 'horizontal', 'スイムレーン図・横'], ['flowchart', 'vertical', 'フローチャート・縦']]) {
      await setup(p, type, NEAR); await J(p, o => { if (S.orientation !== o) toggleOrientation(); S.sel = []; render(); }, o); await sleep(120);
      const gap = await J(p, () => { const [a, b] = S.nodes; return isV() ? b.y - (a.y + a.h) : b.x - (a.x + a.w); });
      const m = await lineMid(p); await p.mouse.move(m[0] + 90, m[1] + 90); await p.mouse.move(m[0], m[1], { steps: 6 }); await sleep(80); await p.mouse.click(m[0], m[1]); await sleep(300);
      ck(name + ': 既定の間隔で並んだ工程の間の線の中央を押すと、線が選択される', gap < 60 && await J(p, () => S.sel.length === 1 && S.sel[0] === S.edges[0].id && !document.querySelector('.flow-menu')), [gap, await J(p, () => [S.sel, !!document.querySelector('.flow-menu')])]);
      await key(p, 'Escape'); await J(p, () => { S.sel = []; render(); }); await sleep(60);
      // 線が出ている辺の ○＋ は、線の横にずれて出る。押すと選択欄が開く
      const r = await J(p, () => flowClient(S.nodes[0])), V = o === 'vertical', cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2, e0 = V ? [cx, r.bottom + 12] : [r.right + 12, cy];
      await p.mouse.move(cx, cy); await p.mouse.move(e0[0], e0[1], { steps: 4 }); await sleep(80); const ic = await icon(p);
      ck(name + ': 線が出ている辺の ○＋ は、辺からの距離を変えずに、線と重ならない位置に出る', !!ic && Math.abs((V ? ic[1] : ic[0]) - (V ? e0[1] : e0[0])) < 1.5 && Math.abs((V ? ic[0] : ic[1]) - (V ? e0[0] : e0[1])) >= 17, [ic, e0]);
      if (ic) { await p.mouse.move(ic[0], ic[1], { steps: 3 }); await sleep(60); await p.mouse.click(ic[0], ic[1]); await sleep(150); }
      ck(name + ': その ○＋ を押すと、選択欄（フローチャートとスイムレーン図は「次の工程」）が開く', await J(p, () => !!document.querySelector('.flow-menu')));
      await key(p, 'Escape'); await J(p, () => { S.sel = []; render(); }); await sleep(60);
      // 線の無い辺は、辺の中央のまま
      const e1 = V ? [r.right + 12, cy] : [cx, r.bottom + 12]; await p.mouse.move(cx, cy); await p.mouse.move(e1[0], e1[1], { steps: 4 }); await sleep(80); const ic1 = await icon(p);
      ck(name + ': 線の無い辺の ○＋ は、辺の中央のまま', !!ic1 && Math.abs(ic1[0] - e1[0]) < 1.5 && Math.abs(ic1[1] - e1[1]) < 1.5, [ic1, e1]);
      await p.mouse.move(5, 5);
    }
  });
  // ── C-1: ［整列］が循環を切る線の選び方 ──
  group('監査の修正5: 整列と戻り線', async (p, ck) => {
    // 受付B → 検品 が先に探索されると、これまでは本流の「着工前打合せ → 検品」が戻り線になり、「再発注」の線が前向きになった
    const LOOP = [node('r2', 'rect', '受付B', 60, 120), node('r', 'rect', '受付A', 60, 200), node('p', 'rect', '発注登録', 60, 280), node('q', 'rect', '注文書の発行', 60, 360), node('t', 'rect', '着工前打合せ', 60, 440),
      node('u', 'rect', '検品', 60, 520), node('v', 'diamond', '合格か', 60, 600), link('r2', 'u'), link('r', 'p'), link('p', 'q'), link('q', 't'), link('t', 'u'), link('u', 'v'), link('v', 'p', '再発注')];
    const up = p => J(p, () => S.edges.map(e => { const a = S.nodes.find(n => n.id === e.from), b = S.nodes.find(n => n.id === e.to), c = n => isV() ? n.y + n.h / 2 : n.x + n.w / 2; return c(b) < c(a) - 1 ? a.text + '→' + b.text : null; }).filter(Boolean).join('/'));
    const pos = p => J(p, () => JSON.stringify(S.nodes.map(n => [n.text, n.x, n.y])));
    for (const o of ['vertical', 'horizontal']) {
      await setup(p, 'swimlane', LOOP); await J(p, o => { if (S.orientation !== o) toggleOrientation(); S.sel = []; render(); }, o); await sleep(100);
      const u0 = await up(p); await click(p, '#btn-arrange'); await sleep(300); const u1 = await up(p), p1 = await pos(p);
      ck(o + ': 整列の前に流れと逆向きだった線だけが、整列の後も逆向きになる（本流の線は逆向きにならない）', u0 === '合格か→発注登録' && u1 === u0, [u0, u1]);
      await click(p, '#btn-arrange'); await sleep(300); ck(o + ': もう一度押しても、同じ結果になる', await pos(p) === p1);
    }
    // 循環の無い図では、逆向きの線も前向きの線として段を決める（これまでと同じ）
    await setup(p, 'swimlane', [node('a', 'rect', '工程1', 60, 360), node('b', 'rect', '工程2', 60, 120), node('c', 'rect', '工程3', 60, 240), link('a', 'b'), link('b', 'c')]); await click(p, '#btn-arrange'); await sleep(300);
    const y = await J(p, () => ['工程1', '工程2', '工程3'].map(t => S.nodes.find(n => n.text === t).y));
    ck('循環の無い図では、逆向きに描いた線も、線の向きの順に並べ直す', y[0] < y[1] && y[1] < y[2], y);
  });
};
