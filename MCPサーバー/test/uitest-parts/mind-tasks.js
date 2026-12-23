// 対策一覧・工程表作成（マインドマップ・v9.2.0）の画面の試験。uitest.js から読み込む。
'use strict';

module.exports = function registerMindTaskGroups({ group, key, J, sleep }) {
  const MAP = '備品管理の見直し\n  在庫が分からない\n    台帳のシステム化\n    棚卸を年4回に変更\n  発注が遅い\n    電子決裁の導入\n  費用が増えた\n    購入窓口の一本化';
  const TASKS = { '台帳のシステム化': ['総務課', '2027-03-31', 'high'], '棚卸を年4回に変更': ['経理課', '2027-04-30', 'low'], '電子決裁の導入': ['情報担当', '2027-02-26', 'high'], '購入窓口の一本化': ['総務課', '2027-01-29', 'mid'] };
  const load = async (p, tasks, text) => {
    await J(p, async (text, tasks) => {
      hideNewModal(); const go = async (n, a) => { const r = await MDM.run(n, a); if (!r.ok) throw new Error(r.error); return r.result; };
      await go('import.text', { format: 'outline-mindmap', force: true, text }); await go('doc.set', { name: '備品管理の見直し' });
      S.nodes.forEach(n => { if (mindDepth(n.id) === 2) n.type = 'mind_action'; }); render(); snapAsFirst();
      await go('ops.apply', { ops: Object.entries(tasks || {}).map(([t, v]) => ({ op: 'node.update', id: S.nodes.find(n => n.text === t).id, props: { task: { who: v[0], due: v[1], pri: v[2] } } })) }); snapAsFirst(); S.sel = []; render(); markSaved();
    }, text || MAP, tasks || {});
    await J(p, () => uiDock('task')); await p.waitForFunction(() => document.querySelectorAll('#task-pane .mt-card').length); await sleep(80);
  };
  const cards = p => J(p, () => [...document.querySelectorAll('#task-pane .mt-card')].map(c => [c.querySelector('.mt-name').value, c.querySelector('.mt-who input').value, c.querySelector('.mt-due i').textContent, c.querySelector('select').selectedOptions[0].textContent].join('/')));
  const field = async (p, name, sel, count) => { const c = await J(p, (name, sel) => { const c = [...document.querySelectorAll('#task-pane .mt-card')].find(c => c.querySelector('.mt-name').value === name), r = c.querySelector(sel).getBoundingClientRect(); return [r.left + Math.min(20, r.width / 2), r.top + r.height / 2]; }, name, sel); await p.mouse.click(c[0], c[1], { count: count || 1 }); await sleep(140); };
  const task = (p, name) => J(p, name => JSON.stringify(S.nodes.find(n => n.text === name).task || null), name);
  const hi = p => J(p, () => S.hi);
  const names = p => J(p, () => S.sel.map(i => (S.nodes.find(n => n.id === i) || {}).text).join());
  const button = async (p, box, t) => { const c = await J(p, (box, t) => { const b = [...document.querySelectorAll(box + ' button')].find(x => x.textContent === t); if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, box, t); if (!c) throw new Error('ボタンがありません: ' + t); await p.mouse.click(c[0], c[1]); await sleep(200); };
  const plan = p => J(p, () => [...document.querySelectorAll('#mind-plan-modal tbody tr')].map(r => [r.cells[0].textContent, r.cells[1].textContent, ...[...r.querySelectorAll('input')].map(x => x.value), r.cells[5].textContent].join('/')));
  const setDate = (p, i, v) => J(p, (i, v) => { const x = document.querySelectorAll('#mind-plan-modal input[type=date]')[i]; x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); }, i, v);
  const run = (p, n, a) => J(p, async (n, a) => await MDM.run(n, a), n, a || {});

  group('対策一覧: 表示と選択', async (p, ck) => {
    await load(p, TASKS);
    ck('欄の見出しは「対策一覧」。リザーブ・書式の左にある', await J(p, () => [...document.querySelectorAll('#dock-tabs button[data-tab]')].filter(b => b.style.display !== 'none').map(b => b.textContent.trim()).join()).then(t => /^対策一覧,/.test(t) && t.includes('リザーブ') && t.includes('書式')), await J(p, () => document.querySelector('#dock-tabs').textContent));
    ck('件数と、優先度の高い順のカードを表示する', await J(p, () => document.querySelector('.mt-count').textContent) === '対策 4 件' && (await cards(p)).join() === '台帳のシステム化/総務課/3月31日/高,電子決裁の導入/情報担当/2月26日/高,購入窓口の一本化/総務課/1月29日/中,棚卸を年4回に変更/経理課/4月30日/低', (await cards(p)).join());
    ck('ボタンは、工程表を作成・対策一覧を Excel 出力', await J(p, () => [...document.querySelectorAll('.mt-foot button')].map(b => b.textContent).join()) === '工程表を作成,対策一覧を Excel 出力');
    ck('カードの中の文字が切れない', await J(p, () => [...document.querySelectorAll('.mt-card input[type=text],.mt-name')].every(x => x.scrollWidth <= x.clientWidth + 1 && x.scrollHeight <= x.clientHeight + 2)));
    await field(p, '電子決裁の導入', '.mt-row'); ck('カードを押すと、図のシェイプを選択して強調する', await names(p) === '電子決裁の導入' && await J(p, () => document.querySelector('.mt-card.cur .mt-name').value) === '電子決裁の導入', await names(p));
    ck('対策一覧に入力している間は、簡易書式を出さない', await J(p, () => { document.querySelector('.mt-card.cur .mt-who input').focus(); quickSync(); const q = document.querySelector('.quick-fmt'); return !q || q.style.display === 'none'; }));
    const c = await J(p, () => { document.activeElement.blur(); const b = document.querySelector('[data-nid="' + S.nodes.find(n => n.text === '購入窓口の一本化').id + '"]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    await p.mouse.click(c[0], c[1]); await sleep(320); ck('図で選択すると、カードを強調する', await J(p, () => document.querySelector('.mt-card.cur .mt-name').value) === '購入窓口の一本化');
    await J(p, () => { S.nodes.find(n => n.text === '在庫が分からない').collapsed = true; S.sel = []; snap(); render(); }); await sleep(80); await field(p, '台帳のシステム化', '.mt-row');
    ck('折り畳んだ枝の対策を押すと、枝を開いて表示する', await names(p) === '台帳のシステム化' && await J(p, () => !S.nodes.some(n => n.collapsed)));
    ck('図の見え方は変わらない（担当・期限は PNG・SVG・印刷に入らない）', await J(p, async () => { const a = JSON.stringify([(await MDM.run('export.svg')).result, (await MDM.run('export.printHtml')).result]); return a.length > 2000 && !a.includes('総務課') && !a.includes('情報担当'); }));
    ck('保存ファイルに、欄の中身が残らない。担当は図のデータに残る', await J(p, () => { const d = new DOMParser().parseFromString(buildSaveHtml('x').html, 'text/html'); const st = extractSavedState(d.documentElement.outerHTML); return !d.querySelector('#task-pane').children.length && st.nodes.filter(n => n.task).length === 4; }));
    ck('図種を変えると、欄を閉じる', await J(p, async () => { await MDM.run('doc.new', { type: 'flowchart', force: true }); await new Promise(r => setTimeout(r, 120)); return ui.dock !== 'task' && uiEl('task-pane').style.display === 'none'; }));
    await J(p, async () => { await MDM.run('doc.new', { type: 'mindmap', force: true }); uiDock('task'); }); await sleep(120);
    ck('対策がない時は、案内を表示してボタンを無効にする', await J(p, () => document.querySelector('#task-pane .empty').textContent.startsWith('対策がありません') && [...document.querySelectorAll('.mt-foot button')].every(b => b.disabled)));
  });

  group('対策一覧: 入力', async (p, ck) => {
    await load(p); const h0 = await hi(p); ck('担当・期限・優先度が空の時は、項目の名前を表示する', (await cards(p))[0] === '台帳のシステム化//期限/優先度', (await cards(p))[0]);
    await field(p, '台帳のシステム化', '.mt-who input'); await p.keyboard.type('総務課'); ck('確定する前は、図を変えない', await hi(p) === h0); await key(p, 'Tab'); await sleep(150);
    ck('Tab で担当を確定し、期限の欄へ移る', await task(p, '台帳のシステム化') === '{"who":"総務課"}' && await J(p, () => document.activeElement.type === 'date'), await task(p, '台帳のシステム化'));
    ck('履歴は 1 つ増える', await hi(p) === h0 + 1);
    await p.keyboard.type('20270331'); ck('日付を入力している間は、図を変えない', await hi(p) === h0 + 1);
    await J(p, () => document.querySelector('.mt-card select').focus()); await sleep(200);
    ck('欄を出ると期限を確定する（年の途中の値を残さない）', await task(p, '台帳のシステム化') === '{"who":"総務課","due":"2027-03-31"}' && await hi(p) === h0 + 2, await task(p, '台帳のシステム化') + ' hi=' + (await hi(p) - h0));
    await p.select('.mt-card select', 'low'); await sleep(150); ck('優先度を選択すると確定する', (await task(p, '台帳のシステム化')).includes('"pri":"low"') && await hi(p) === h0 + 3);
    ck('欄に入力している間は、カードを並べ替えない', (await cards(p))[0].startsWith('台帳のシステム化/総務課/3月31日/低'), (await cards(p))[0]);
    await key(p, 'z', 'Control'); await sleep(150); ck('欄の中の Ctrl+Z 1 回で、優先度だけが元に戻る', await task(p, '台帳のシステム化') === '{"who":"総務課","due":"2027-03-31"}'); await key(p, 'y', 'Control'); await sleep(150);
    await J(p, () => MDM.run('ops.apply', { ops: [{ op: 'node.update', id: S.nodes.find(n => n.text === '購入窓口の一本化').id, props: { task: { pri: 'high' } } }] })); await J(p, () => document.activeElement.blur()); await sleep(200);
    ck('欄を出ると、優先度の高い順に並べ直す', (await cards(p)).map(x => x.split('/')[0]).join() === '購入窓口の一本化,台帳のシステム化,棚卸を年4回に変更,電子決裁の導入', (await cards(p)).join());
    await field(p, '棚卸を年4回に変更', '.mt-name', 3); await p.keyboard.type('棚卸の回数を年4回に変更'); await key(p, 'Enter'); await sleep(150);
    ck('名称を変えると、図の文字も変わる', await J(p, () => S.nodes.some(n => n.text === '棚卸の回数を年4回に変更') && [...document.querySelectorAll('[data-nid] text')].some(t => t.textContent.includes('棚卸の回数'))));
    await key(p, 'End'); await key(p, 'Delete'); await key(p, 'Backspace'); ck('欄の中の Delete・Backspace で、シェイプを消さない', await J(p, () => S.nodes.length) === 8); await key(p, 'Escape'); ck('Esc で入力を取り消す', await J(p, () => document.activeElement.value) === '棚卸の回数を年4回に変更');
    ck('担当の候補に、入力済みの担当を表示する', await J(p, () => [...document.querySelectorAll('#mt-who-list option')].map(o => o.value).join()) === '総務課');
    // 入力した直後にボタンを押しても、クリックを失わない
    await field(p, '電子決裁の導入', '.mt-who input'); await p.keyboard.type('情報担当'); await button(p, '.mt-foot', '工程表を作成'); ck('入力の直後に［工程表を作成］を押すと、確定して窓を開く', await task(p, '電子決裁の導入') === '{"who":"情報担当"}' && await J(p, () => !!uiEl('mind-plan-modal'))); await button(p, '.dlg-foot', 'キャンセル');
    await field(p, '台帳のシステム化', '.mt-due input'); await J(p, () => { const x = document.activeElement; x.value = ''; x.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(150); ck('期限を消すと、データからも消す', await task(p, '台帳のシステム化') === '{"who":"総務課","pri":"low"}');
    await J(p, () => { const n = S.nodes.find(n => n.text === '電子決裁の導入'); MDM.run('ops.apply', { ops: [{ op: 'node.update', id: n.id, props: { task: { who: '' } } }] }); }); await sleep(150); ck('すべて空にすると、task を残さない', await task(p, '電子決裁の導入') === 'null');
  });

  group('工程表作成', async (p, ck) => {
    await load(p, TASKS); await J(p, () => { S.docId = 'doc-map'; markSaved(); }); await button(p, '.mt-foot', '工程表を作成'); const today = await J(p, () => mindToday());
    ck('窓に、図の名称と開始日を表示する', await J(p, () => document.querySelector('#mind-plan-modal input[type=text]').value) === '備品管理の見直し工程表' && await J(p, () => document.querySelector('#mind-plan-modal input[type=date]').value) === today);
    ck('ボタンは、工程表を作成・キャンセルの順', await J(p, () => [...document.querySelectorAll('.dlg-foot button')].map(b => b.textContent).join()) === '工程表を作成,キャンセル');
    await setDate(p, 0, '2027-01-05'); let t = await plan(p);
    ck('課題ごとに、早く終わる順で並べる。終了日は期限', t.join() === '費用が増えた/購入窓口の一本化/2027-01-05/2027-01-29/,発注が遅い/電子決裁の導入/2027-01-05/2027-02-26/,在庫が分からない/台帳のシステム化/2027-01-05/2027-03-31/,在庫が分からない/棚卸を年4回に変更/2027-01-05/2027-04-30/', t.join());
    await setDate(p, 3, '2027-01-12'); await setDate(p, 5, '2027-01-18'); await setDate(p, 7, '2027-04-01'); await setDate(p, 0, '2027-01-06'); t = await plan(p);
    ck('共通の開始日を変えても、対策ごとに変えた日付は残す', t.map(x => x.split('/')[2]).join() === '2027-01-06,2027-01-12,2027-01-18,2027-04-01', t.join()); await setDate(p, 0, '2027-01-05');
    await setDate(p, 4, '2027-01-01'); await button(p, '.dlg-foot', '工程表を作成'); ck('終了日が開始日より前の時は、作成せずに知らせる', await J(p, () => S.diagramType === 'mindmap' && document.querySelector('.mt-plan .msg').textContent) === '「電子決裁の導入」の終了日が、開始日より前です' && await J(p, () => document.activeElement.classList.contains('ng'))); await setDate(p, 4, '2027-02-26');
    ck('Ctrl+Z でマインドマップに戻らないことを、窓に表示する', await J(p, () => document.querySelector('.mt-plan .sub').textContent) === '作成後は、「元に戻す」（Ctrl+Z）を押しても、マインドマップには戻りません。');
    const sc = await J(p, () => { zoomLevel = 2; render(); applyZoom(); const w = uiEl('canvas-wrap'); w.scrollTo(300, 300); return w.scrollLeft + w.scrollTop; });
    await button(p, '.dlg-foot', '工程表を作成'); await sleep(250); ck('マインドマップをスクロールしていても、工程表は先頭から表示する', sc > 100 && await J(p, () => { const w = uiEl('canvas-wrap'); return w.scrollLeft === 0 && w.scrollTop === 0; }), sc + ' → ' + await J(p, () => { const w = uiEl('canvas-wrap'); return [w.scrollLeft, w.scrollTop, zoomLevel, S.diagramType].join(); }));
    const g = await J(p, () => ({ type: S.diagramType, name: uiEl('diagram-name').value, ph: S.nodes.filter(n => n.type === 'gantt_summary').map(n => n.text).join(), tk: S.nodes.filter(n => n.type === 'gantt_task').map(n => [n.text, n.startDate, n.endDate, n.assignee, S.nodes.find(x => x.id === n.phaseId).text].join('/')), from: S.gantt.startDate, to: S.gantt.endDate, scale: S.gantt.scale, doc: S.docId, dirty: isDirty(), hist: S.hist.length, dlg: !!uiEl('mind-plan-modal'), handle: fileHandle, tried: fileHandleTried, head: S.gantt.header.collapsed, col: S.nodes.filter(n => n.type === 'gantt_task').every(n => n.stroke === S.nodes.find(x => x.id === n.phaseId).color) }));
    ck('課題をフェーズ、対策をタスクにした工程表を作成する', g.type === 'gantt' && g.name === '備品管理の見直し工程表' && g.ph === '費用が増えた,発注が遅い,在庫が分からない', JSON.stringify(g));
    ck('タスクに、開始日・期限・担当・フェーズが入る', g.tk.join() === '購入窓口の一本化/2027-01-05/2027-01-29/総務課/費用が増えた,電子決裁の導入/2027-01-12/2027-02-26/情報担当/発注が遅い,台帳のシステム化/2027-01-18/2027-03-31/総務課/在庫が分からない,棚卸を年4回に変更/2027-04-01/2027-04-30/経理課/在庫が分からない', g.tk.join());
    ck('期間に合わせて目盛りを週にし、タスクはフェーズの色にする', g.scale === 'week' && g.from === '2027-01-05' && g.to === '2027-04-30' && g.col && g.head);
    ck('元のマインドマップのファイルに上書きしない（保存先なし・未保存）', g.doc === null && g.handle === null && g.tried && g.dirty && !g.dlg && g.hist === 1);
    ck('期間に応じて、目盛りを日・週・月にし、列幅を画面に合わせる', await J(p, async () => { const out = []; for (const due of ['2027-02-08', '2027-08-02', '2028-06-30']) { await MDM.run('import.text', { format: 'outline-mindmap', force: true, text: '見直し\n  課題\n    対策' }); const n = S.nodes.find(n => n.text === '対策'); n.type = 'mind_action'; n.task = { due }; const r = await MDM.run('mind.toGantt', { start: '2027-01-05', force: true }); out.push(r.ok ? S.gantt.scale + (S.gantt.colWidth === defaultGantt().colWidth ? '（既定の列幅）' : '') : r.error); } return out.join(); }) === 'day,week,month');
  });

  group('工程表作成: 表示幅と保存', async (p, ck) => {
    await load(p, TASKS); await run(p, 'mind.toGantt', { start: '2027-01-05' }); await sleep(200);
    ck('工程表の全期間が、横スクロールなしで見える', await J(p, () => { const w = document.getElementById('canvas-wrap'); return w.scrollWidth <= w.clientWidth + 1; }), await J(p, () => { const w = document.getElementById('canvas-wrap'); return [w.scrollWidth, w.clientWidth, S.gantt.colWidth].join(); }));
    ck('保存して開き直しても同じ', await J(p, () => { const h = buildSaveHtml('x').html, a = JSON.stringify(S.nodes); importState(extractSavedState(h), true); return JSON.stringify(S.nodes) === a; }));
  });

  group('工程表作成: 未保存と例外の扱い', async (p, ck) => {
    await load(p, { '台帳のシステム化': ['総務課', '2020-01-10', 'high'], '電子決裁の導入': ['', '', ''] }); await J(p, () => { const r = mindRoot(), a = uid(), b = uid(); S.nodes.push({ id: a, type: 'mind_action', text: '規程の\n見直し', x: 20, y: 20, w: 100, h: 32 }, { id: b, type: 'mind_action', text: '周知', x: 20, y: 80, w: 100, h: 32 }); S.edges.push({ id: uid(), from: r.id, to: a, label: '' }, { id: uid(), from: a, to: b, label: '' }); snap(); render(); }); await sleep(100);
    const r = (await run(p, 'mind.tasks')).result; ck('「問題」の親がない対策は、中心トピックを課題にする', r.count === 6 && r.tasks.filter(t => t.issue === '備品管理の見直し').map(t => t.name).join() === '規程の見直し,周知', JSON.stringify(r.tasks));
    await button(p, '.mt-foot', '工程表を作成'); await setDate(p, 0, '2027-01-05'); const t = await plan(p);
    ck('期限が開始日より前の対策は、期限の日の 1 日にする', t[0] === '在庫が分からない/台帳のシステム化/2020-01-10/2020-01-10/期限が開始日より前', t[0]); ck('期限のない対策は、開始日から 2 週間にする', t.filter(x => x.endsWith('/2027-01-05/2027-01-18/期限なし（終了日は開始日から 2 週間）')).length === 5, t.join());
    await button(p, '.dlg-foot', '工程表を作成'); ck('未保存の変更がある時は、保存するかを確かめる', await J(p, () => uiEl('save4-modal').style.display !== 'none' && S.diagramType === 'mindmap' && uiEl('save4-sub').textContent.includes('マインドマップの変更は失われます')));
    await J(p, () => uiEl('save4-cancel').click()); await sleep(120); ck('確認の窓をキャンセルすると、入力した日付を残して戻る', await J(p, () => S.diagramType === 'mindmap' && !!uiEl('mind-plan-modal')) && (await plan(p))[0] === t[0]);
    await button(p, '.dlg-foot', '工程表を作成'); await J(p, () => uiEl('save4-discard').click()); await sleep(300); ck('［保存しない］で、工程表を作成する', await J(p, () => S.diagramType === 'gantt' && S.nodes.filter(n => n.type === 'gantt_task').length === 6));
    // 命令
    await load(p, TASKS); const id = (await run(p, 'mind.tasks')).result.tasks[0].id, h = await hi(p);
    const bad = async (n, a, w) => { const q = await run(p, n, a); return !q.ok && q.error.includes(w); }, up = (id, task) => ({ ops: [{ op: 'node.update', id, props: { task } }] });
    ck('期限・優先度・項目名の誤りを断り、図を変えない', await bad('ops.apply', up(id, { due: '3月31日' }), 'YYYY-MM-DD') && await bad('ops.apply', up(id, { due: '2027-02-30' }), 'YYYY-MM-DD') && await bad('ops.apply', up(id, { pri: '高' }), 'high') && await bad('ops.apply', up(id, { constructor: 'x' }), 'who') && await hi(p) === h);
    ck('「対策」以外のシェイプには設定しない', await bad('ops.apply', up(await J(p, () => mindRoot().id), { who: 'x' }), '「対策」'));
    ck('日付の誤り・長すぎる期間では作成しない', await bad('mind.toGantt', { start: '来月', force: true }, 'YYYY-MM-DD') && await bad('mind.toGantt', { items: [{ id, start: '2027-05-01', end: '2027-04-01' }], force: true }, '終了日') && await bad('mind.toGantt', { items: [{ id, end: '9999-01-01' }], force: true }, '10 年') && await J(p, () => S.diagramType) === 'mindmap');
    ck('開いている画面では、未保存の時に force:true が要る', await J(p, async () => { S.nodes[0].text += '！'; const r = await MDM.run('mind.toGantt', {}, { live: true }); return !r.ok && r.error.includes('force:true') && S.diagramType === 'mindmap'; }));
    const q = await run(p, 'mind.toGantt', { name: '実行計画', start: '2027-01-05', items: [{ id, start: '2027-02-01' }] }); ck('命令で、名称と開始日を指定して作成する', q.ok && q.result.name === '実行計画' && q.result.tasks.find(t => t.name === '台帳のシステム化').start === '2027-02-01' && q.result.phases.length === 3, JSON.stringify(q)); ck('マインドマップ以外では使えない', await bad('mind.tasks', {}, 'マインドマップ') && await bad('mind.toGantt', {}, 'マインドマップ'));
    ck('細工した値は、読み取らない', await J(p, async () => { await MDM.run('doc.new', { type: 'mindmap', force: true }); const n = (t, task) => ({ id: uid(), type: 'mind_action', text: t, x: 0, y: 0, w: 90, h: 32, task }); S.nodes.push(n('a', 'x'), n('b', ['x']), n('c', { who: { a: 1 }, due: '2027-13-99', pri: 'constructor' }), n('d', null)); render(); return JSON.stringify(mindTaskRows().map(r => [r.who, r.due, r.pri])) === JSON.stringify([1, 2, 3, 4].map(() => ['', '', ''])); }));
  });

  group('対策一覧: Excel 出力と 60 件の速度', async (p, ck) => {
    await load(p, TASKS); const x = await J(p, async () => { const f = await mdmCapture(() => mindTaskXlsx()), wb = new ExcelJS.Workbook(); await wb.xlsx.load(await f.blob.arrayBuffer()); const w = wb.worksheets[0]; return { name: f.name, sheet: w.name, title: w.getCell('A1').value, head: w.getRow(4).values.slice(1).join(), row: w.getRow(5).values.slice(1).map(v => v instanceof Date ? v.toISOString().slice(0, 10) : v).join(), n: w.rowCount, fmt: w.getCell('D5').numFmt }; });
    ck('課題・対策・担当・期限・優先度を出力する', x.name === '備品管理の見直し_対策一覧.xlsx' && x.head === '課題,対策,担当,期限,優先度' && x.row === '在庫が分からない,台帳のシステム化,総務課,2027-03-31,高' && x.n === 8 && x.fmt === 'yyyy/m/d', JSON.stringify(x));
    const many = '業務の見直し\n' + Array.from({ length: 12 }, (_, i) => '  課題' + (i + 1) + '\n' + Array.from({ length: 5 }, (_, j) => '    対策' + (i + 1) + '-' + (j + 1)).join('\n')).join('\n');
    await load(p, {}, many); const t = await J(p, async () => { const f = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))), out = {}; let a = performance.now(); mindTaskDraw(); await f(); out.draw = performance.now() - a; const c = document.querySelectorAll('.mt-card')[30], w = c.querySelector('.mt-who input'); w.focus(); await f(); a = performance.now(); w.value = '総務課'; w.dispatchEvent(new Event('change', { bubbles: true })); await f(); await f(); out.commit = performance.now() - a; out.n = document.querySelectorAll('.mt-card').length; a = performance.now(); mindTaskPlanOpen(); await f(); out.plan = performance.now() - a; return out; });
    ck('60 件の表示・入力・窓の表示が、それぞれ 1 秒以内', t.n === 60 && t.draw < 1000 && t.commit < 1000 && t.plan < 1000, JSON.stringify(t));
    await button(p, '.dlg-foot', 'キャンセル'); await J(p, () => { document.activeElement.blur(); S.sel = [mindTaskRows()[55].id]; render(); }); await sleep(200);
    ck('図で選択した対策のカードが、見える位置に来る', await J(p, () => { const c = document.querySelector('.mt-card.cur').getBoundingClientRect(), b = uiEl('task-pane').getBoundingClientRect(), f = document.querySelector('.mt-foot').getBoundingClientRect(); return c.top >= b.top && c.bottom <= f.top + 1 && f.bottom <= b.bottom + 1; }), await J(p, () => { const r = s => { const b = document.querySelector(s); return b ? [s, Math.round(b.getBoundingClientRect().top), Math.round(b.getBoundingClientRect().bottom)].join() : s; }; return [r('.mt-card.cur'), r('#task-pane'), r('.mt-foot'), uiEl('task-pane').scrollTop, _taskSel, S.sel.join()].join(' '); }));
  });
};
