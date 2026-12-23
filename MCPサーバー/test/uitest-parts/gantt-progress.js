// 進捗確認・今日の線・当初計画（v9.2.0・ガントチャート）の画面の試験。uitest.js から読み込む。
'use strict';

module.exports = function registerProgressGroups({ group, setup, click, key, J, sleep }) {
  // [名称, 開始, 終了（なし＝マイルストーン）, 進捗, 当初計画の開始, 当初計画の終了]。提案画像 17 と同じ日程
  //   12/23 の時点: 期間の合計 55 日・予定 11+10+2＝23 日（42%）・実績 11+6＝17 日（31%）
  const DEMO = [['要件整理', '2026-12-01', '2026-12-11', 100, '2026-12-01', '2026-12-11'], ['業者選定', '2026-12-09', '2026-12-25', 60, '2026-12-09', '2026-12-18'], ['契約手続', '2026-12-28', '2027-01-06', 0, '2026-12-21', '2026-12-25'],
    ['機器設置', '2027-01-05', '2027-01-15', 0, '2027-01-05', '2027-01-15'], ['データ移行', '2027-01-12', '2027-01-22', 0], ['操作研修', '2027-01-21', '2027-01-27', 0], ['運用開始', '2027-02-01']];
  const make = async (p, rows, set) => { await setup(p, 'gantt'); await J(p, async (rows, set) => {
    const run = async (n, a) => { const r = await MDM.run(n, a); if (!r.ok) throw new Error(n + ': ' + r.error); };
    await run('gantt.set', Object.assign({ scale: 'day', startDate: '2026-12-01', endDate: '2027-02-05', header: { collapsed: true } }, set));
    const props = ([, s, e, progress, a, b]) => Object.assign(e ? { startDate: s, endDate: e, progress: progress || 0 } : { date: s }, a ? { plan: b ? { start: a, end: b } : { start: a } } : {});
    if (rows.length) await run('ops.apply', { ops: rows.map(r => ({ op: 'node.add', type: r[2] ? 'gantt_task' : 'gantt_milestone', text: r[0], props: props(r) })) });
    S.sel = []; render(); }, rows, set || {}); await sleep(80); };
  const base = async (p, v) => { await J(p, v => { const i = document.getElementById('pg-base'); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); }, v); await sleep(80); };
  const open = async (p, day) => { await J(p, () => { if (ui.side && ui.pane === 'progress') toggleSidebar(); }); await click(p, '.nv[data-pane="progress"]'); await sleep(60); if (day) await base(p, day); };
  const pane = p => J(p, () => document.getElementById('pane-progress').innerText.replace(/\s+/g, ' ').trim());
  const rows = (p, cls) => J(p, c => [...document.querySelectorAll('#pane-progress .pg-row')].filter(b => b.querySelector('i.' + c)).map(b => b.innerText.replace(/\s+/g, ' ').trim()).join('|'), cls);
  const has = (p, sel) => J(p, s => document.querySelectorAll(s).length, sel);
  const keyText = p => J(p, () => { const k = document.getElementById('gantt-key'); return k ? [...k.querySelectorAll('span')].map(x => x.textContent).join('|') : ''; });
  const press = async (p, k) => { const s = '#pane-progress [data-k="' + k + '"]'; await J(p, s => document.querySelector(s).scrollIntoView({ block: 'center' }), s); await click(p, s); await sleep(90); };
  const pressRow = async (p, name) => { const id = await J(p, t => S.nodes.find(n => n.text === t).id, name); await press(p, 'late' + id); };
  // 選択中のタスクのバーが、名称列と時間軸ヘッダーに隠れずに見えているか
  const seen = p => J(p, () => { const n = S.nodes.find(x => x.id === S.sel[0]); if (!n || S.sel.length !== 1) return null; const w = document.getElementById('canvas-wrap').getBoundingClientRect(), g = [...document.querySelectorAll('#g-mark .gm-late')].find(x => x.dataset.id === n.id).getBoundingClientRect();
    return { name: n.text, ok: g.left > w.left && g.right < w.right && g.top > w.top + GANTT_HEADER_H && g.bottom < w.bottom, tag: [g.left, g.top], wrap: [w.left, w.top, w.right, w.bottom] }; });
  // 今日の線と、日付 v の列の中央との差（px）
  const gap = (p, v) => J(p, v => { const l = document.querySelector('#g-mark line.gm-now'), h = S.gantt.scale === 'hour'; return l ? Math.abs(+l.getAttribute('x1') - (ganttDateToX(v) + ganttDateToX(ganttAddUnit(v, 1, h ? 'hour' : 'day'))) / 2) : 999; }, v);

  group('進捗確認 欄', async (p, ck) => {
    await make(p, DEMO); await open(p); const t0 = await pane(p);
    ck('開いた時の基準日は今日', await J(p, () => document.getElementById('pg-base').value === ganttFmtDate(new Date())) && t0.includes('（今日）') && !t0.includes('今日に戻す'), t0); await base(p, '2026-12-23'); const t = await pane(p);
    ck('全体の予定 42%・実績 31% を表示し、予定に届かない実績を赤字にする', /予定 ?42% ?実績 ?31%/.test(t) && await has(p, '#pane-progress .pg-two .bad') === 1, t);
    ck('遅延を、件数・名称・日数で表示する', t.includes('遅延 2 件') && await rows(p, 'late') === '業者選定 7 日遅れ|契約手続 12 日遅れ', await rows(p, 'late'));
    ck('2 週間以内に開始するタスクを、日付の早い順に表示する', t.includes('2 週間以内に開始 2 件') && await rows(p, 'soon') === '契約手続 12月28日|機器設置 1月5日', await rows(p, 'soon'));
    await pressRow(p, '契約手続'); const s = await seen(p); ck('遅延の行を押すと、タスクを選択して画面内に表示する', s && s.ok && s.name === '契約手続', s);
    await base(p, '2027-01-20'); ck('基準日を変えると、遅延と開始予定が変わる', await rows(p, 'late') === '業者選定 33 日遅れ|契約手続 26 日遅れ|機器設置 11 日遅れ|データ移行 8 日遅れ' && await rows(p, 'soon') === '操作研修 1月21日|運用開始 2月1日', [await rows(p, 'late'), await rows(p, 'soon')]);
    await click(p, '#pg-now'); ck('［今日に戻す］で、今日に戻る', await J(p, () => document.getElementById('pg-base').value === ganttFmtDate(new Date()) && document.getElementById('pg-now').style.display === 'none'));
    await base(p, '2026-12-23'); await J(p, () => MDM.run('ops.apply', { ops: [{ op: 'node.update', id: S.nodes.find(n => n.text === '業者選定').id, props: { progress: 100 } }] })); await sleep(80);
    ck('進捗を変えると、欄と札もすぐに変わる', await rows(p, 'late') === '契約手続 12 日遅れ' && await has(p, '#g-mark .gm-late') === 1, await rows(p, 'late'));
    await make(p, []); await open(p); const e = await pane(p); ck('タスクがない時も、欄を表示できる', /予定 ?－ ?実績 ?－/.test(e) && e.includes('遅延 0 件') && e.includes('遅れているタスクはありません') && e.includes('開始するタスクはありません'), e);
  });

  group('進捗確認 図の表示', async (p, ck) => {
    await make(p, DEMO); await open(p, '2026-12-23');
    ck('線は、基準日の列の中央に出る', await gap(p, '2026-12-23') < .6, await gap(p, '2026-12-23'));
    ck('時間軸ヘッダーに札を 1 枚出す', await J(p, () => { const g = document.querySelectorAll('#g-gantt-top g.gm-now'); return g.length === 1 && /^(今日|基準日) 12\/23$/.test(g[0].querySelector('text').textContent); }));
    ck('当初計画の線を、当初計画があるタスクだけに、バーの下に出す', await J(p, () => { const l = [...document.querySelectorAll('#g-mark .gm-plan')]; return l.length === 4 && l.every(x => { const n = S.nodes.find(a => a.id === x.dataset.id); return +x.getAttribute('y') >= n.y + n.h + 3 && Math.abs(+x.getAttribute('x') - ganttDateToX(n.plan.start)) < .6; }); }), await has(p, '#g-mark .gm-plan'));
    ck('遅れの札を、バーの右に出す', await J(p, () => [...document.querySelectorAll('#g-mark .gm-late')].map(g => { const n = S.nodes.find(a => a.id === g.dataset.id); return Math.abs(+g.querySelector('rect').getAttribute('x') - (n.x + n.w + 8)) < .6 && g.textContent; }).join() === '7 日遅れ,12 日遅れ'));
    ck('凡例に、当初計画と線の名称を出す', /^当初計画\|(今日|基準日)の線$/.test(await keyText(p)), await keyText(p));
    await J(p, () => { const id = t => S.nodes.find(n => n.text === t).id; return MDM.run('ops.apply', { ops: [['要件整理', '業者選定'], ['業者選定', '契約手続'], ['契約手続', '機器設置'], ['機器設置', 'データ移行'], ['データ移行', '操作研修'], ['操作研修', '運用開始']].map(([a, b]) => ({ op: 'edge.add', from: id(a), to: id(b), depType: 'FS' })) }); }); await sleep(90);
    const two = await J(p, () => [...document.querySelectorAll('#g-mark .gm-crit')].map(c => { const l = document.querySelector('#g-mark .gm-plan[data-id="' + c.dataset.id + '"]'), s = ganttSlotOf(c.dataset.id); return l && { over: +c.getAttribute('y') + +c.getAttribute('height') - +l.getAttribute('y'), out: +l.getAttribute('y') + +l.getAttribute('height') - s.top - s.height }; }).filter(Boolean));
    ck('クリティカルパスの赤線と当初計画の線が、重ならずに行の中に収まる', two.length > 0 && two.every(x => x.over <= 0 && x.out <= 0), two); await key(p, 'z', 'Control');
    await press(p, 'ganttToday'); ck('今日の線を非表示にできる', await has(p, '.gm-now') === 0 && await keyText(p) === '当初計画', await keyText(p));
    await press(p, 'ganttPlan'); ck('当初計画を非表示にできる', await has(p, '#g-mark .gm-plan') === 0 && await keyText(p) === '', await keyText(p)); await press(p, 'ganttToday'); await press(p, 'ganttPlan');
    await base(p, '2027-03-01'); ck('基準日が時間軸の範囲の外にある時は、線を出さない', await has(p, '.gm-now') === 0); await base(p, '2026-12-23');
    await J(p, () => toggleSidebar()); await sleep(90); ck('欄を閉じると、遅れの札だけが消える', await has(p, '#g-mark .gm-late') === 0 && await has(p, '#g-mark .gm-plan') === 4);
    await setup(p, 'flowchart'); await sleep(90); ck('ほかの図種には出さない', await has(p, '.gm-now,.gm-plan,.gm-late') === 0 && await J(p, () => !document.getElementById('gantt-key') && getComputedStyle(document.querySelector('.nv[data-pane="progress"]')).display === 'none'));
  });

  group('進捗確認 目盛りと折り返し', async (p, ck) => {
    for (const scale of ['day', 'week', 'month']) { await make(p, DEMO, { scale }); await open(p, '2026-12-23'); ck(scale + ' の目盛り: 線・当初計画・札が出る', await gap(p, '2026-12-23') < .6 && await has(p, '#g-mark .gm-plan') === 4 && await has(p, '#g-mark .gm-late') === 2, await gap(p, '2026-12-23')); }
    await make(p, [['搬入', '2026-12-23T09:00', '2026-12-23T17:00', 25], ['据付', '2026-12-23T17:00', '2026-12-23T19:00', 0]], { scale: 'hour', startDate: '2026-12-23', endDate: '2026-12-24' }); await open(p, '2026-12-23T13:00');
    ck('時の目盛り: 時刻の列に線を出し、時間で数える', await gap(p, '2026-12-23T13:00') < .6 && await rows(p, 'late') === '搬入 2 時間遅れ' && await J(p, () => document.getElementById('pg-base').type === 'datetime-local'), await rows(p, 'late'));
    await make(p, [['節目', '2026-12-30', null, 0, '2026-12-24'], ['据付', '2026-12-07', '2026-12-31', 20], ['片付', '2026-12-30', '2026-12-31', 0, '2026-12-28', '2026-12-29']], { endDate: '2026-12-31' }); await open(p, '2026-12-28');
    const edge = await J(p, () => [...document.querySelectorAll('#g-mark .gm-late')].map(g => { const n = S.nodes.find(x => x.id === g.dataset.id), r = g.querySelector('rect'), x = +r.getAttribute('x'), e = x + +r.getAttribute('width'); return { name: n.text, inside: x >= ganttLeftW() && e <= ganttRightEdge(), clear: e <= n.x || x >= n.x + n.w }; }));
    ck('右端のタスクの遅れの札は、時間軸の中に収め、ひし形と短いバーを隠さない', edge.length === 3 && edge.every(x => x.inside && (x.clear || x.name === '据付')), edge);
    await make(p, DEMO, { header: { show: true, collapsed: false } }); await open(p, '2026-12-23');
    ck('見出しを開いても、線と札の位置が時間軸ヘッダーに合う', await J(p, () => +document.querySelector('#g-mark line.gm-now').getAttribute('y1') === ganttBodyTop() && +document.querySelector('#g-gantt-top g.gm-now rect').getAttribute('y') >= ganttBodyTop() - GANTT_HEADER_H - 15.5));
    await make(p, DEMO, { wrap: 'month' }); await open(p, '2026-12-23'); const w = await J(p, () => ({ on: ganttWrapOn(), tags: document.querySelectorAll('g.gm-now').length, late: [...document.querySelectorAll('#g-mark .gm-late')].map(g => g.textContent).join() }));
    ck('折り返し表示: 札は 1 段だけに、遅れの札は 1 タスクに 1 枚だけ出す', w.on && w.tags === 1 && w.late === '7 日遅れ,12 日遅れ', w);
    const o = await J(p, () => { let foot = 0; ganttEachBand(() => { foot = foot || ganttStripBottom(); });
      return { front: document.querySelector('g.gm-now.ui-only').parentNode.id, end: Math.max(...[...document.querySelectorAll('#g-mark > g:first-child .gm-plan')].map(x => +x.getAttribute('y') + +x.getAttribute('height'))), foot: foot - GANTT_FRAME_W }; });
    ck('折り返し表示: 札は時間軸ヘッダーより前面に出し、当初計画の線は外枠に掛からない', o.front === 'g-dividers' && o.end <= o.foot, o);
    await pressRow(p, '業者選定'); const s = await seen(p); ck('折り返し表示でも、押したタスクを画面内に表示する', s && s.ok, s);
  });

  group('進捗確認 当初計画', async (p, ck) => {
    const plans = () => J(p, () => S.nodes.filter(n => ganttIsRowNode(n.type)).map(n => n.text + ':' + (n.plan ? n.plan.start + '〜' + (n.plan.end || '') : '')).join('|')), hi = () => J(p, () => S.hi);
    await make(p, [['甲', '2026-12-01', '2026-12-05', 0], ['節目', '2026-12-10']]); await open(p, '2026-12-01'); const h = await hi(); await press(p, 'set');
    ck('初めての設定は、確認せずに記録する（マイルストーンは開始だけ）', await plans() === '甲:2026-12-01〜2026-12-05|節目:2026-12-10〜' && await J(p, () => S.gantt.planDate === ganttFmtDate(new Date())) && await hi() === h + 1, await plans());
    await key(p, 'z', 'Control'); ck('Ctrl+Z 1 回で、設定する前に戻る', await plans() === '甲:|節目:' && await J(p, () => !S.gantt.planDate), await plans()); await key(p, 'y', 'Control');
    await J(p, () => MDM.run('ops.apply', { ops: S.nodes.filter(n => ganttIsRowNode(n.type)).map(n => ({ op: 'node.update', id: n.id, props: n.type === 'gantt_task' ? { startDate: '2026-12-04', endDate: '2026-12-08' } : { date: '2026-12-14' } })) })); await sleep(90);
    ck('当初計画より延期すると、延期の日数を遅れとして出す', await rows(p, 'late') === '甲 3 日遅れ|節目 4 日遅れ', await rows(p, 'late')); await press(p, 'set');
    ck('2 回目は確認の窓を出し、肯定のボタンが左', await J(p, () => { const m = document.getElementById('gantt-plan-modal'); return !!m && [...m.querySelectorAll('.dlg-foot button')].map(b => b.textContent).join() === '置き換え,キャンセル' && document.activeElement.textContent === 'キャンセル'; }));
    const was = await plans(); await key(p, 'Escape'); ck('Esc で取りやめる', await plans() === was && await has(p, '#gantt-plan-modal') === 0); await press(p, 'set'); await click(p, '#gantt-plan-modal [data-b="置き換え"]'); await sleep(100);
    ck('［置き換え］で、現在の日程に変わり、遅れが消える', await plans() === '甲:2026-12-04〜2026-12-08|節目:2026-12-14〜' && await rows(p, 'late') === '', await plans());
    await press(p, 'clear'); ck('当初計画を削除できる', await plans() === '甲:|節目:' && await has(p, '#g-mark .gm-plan') === 0 && await has(p, '#pane-progress [data-k="clear"]') === 0); await key(p, 'z', 'Control'); ck('削除も Ctrl+Z 1 回で戻る', await plans() === '甲:2026-12-04〜2026-12-08|節目:2026-12-14〜', await plans());
    ck('複製したタスクに、当初計画を引き継がない', await J(p, () => { const was = new Set(S.nodes.map(n => n.id)); duplicateNodes([S.nodes.find(x => x.text === '甲').id]); const add = S.nodes.filter(n => !was.has(n.id)); return add.length === 1 && !add[0].plan; }));
  });

  group('進捗確認 保存・書き出し・命令', async (p, ck) => {
    await make(p, DEMO); await open(p, '2026-12-23');
    const out = await J(p, async () => { const f = async n => { const r = await MDM.run(n, {}); return r.ok ? JSON.stringify(r.result) : 'NG ' + r.error; }; const html = buildSaveHtml('試験').html, d = new DOMParser().parseFromString(html, 'text/html'); return { svg: await f('export.svg'), pdf: await f('export.pdf'), left: d.querySelectorAll('.gm-now,.gm-plan,.gm-late,#gantt-key,.pg-row,#pg-base').length, size: html.length }; });
    ck('SVG・印刷に、線・札・当初計画の線が入らない', !/^NG/.test(out.svg) && !/^NG/.test(out.pdf) && !/gm-now|gm-plan|gm-late|日遅れ/.test(out.svg + out.pdf), [out.svg.slice(0, 80), out.pdf.slice(0, 80)]);
    ck('保存ファイルに、図の上の表示と欄の内容が残らない', out.size > 1e6 && out.left === 0, [out.size, out.left]);
    await J(p, async () => { await MDM.run('gantt.setPlan', { ids: [S.nodes.find(n => n.text === '運用開始').id] }); const h = buildSaveHtml('試験').html; S.nodes = []; importStateFromHtml(h, 'x.html'); }); await sleep(150);
    const back = await J(p, () => ({ count: S.nodes.filter(n => n.plan).length, last: (S.nodes.find(n => n.text === '運用開始') || {}).plan, date: S.gantt.planDate })); ck('保存して開き直しても、当初計画と設定日が残る', back.count === 5 && back.last.start === '2027-02-01' && /^\d{4}-\d{2}-\d{2}$/.test(back.date), back);
    const bad = await J(p, () => { const t = (id, plan) => ({ id, type: 'gantt_task', text: id, startDate: '2026-12-01', endDate: '2026-12-02', plan }), st = { diagramType: 'gantt', lanes: [], edges: [], gantt: { scale: 'day', startDate: '2026-12-01', planDate: ['<img src=x>'] }, nodes: [t('a', { start: '"><img src=x>', end: 'x' }), t('b', { start: '2026-12-01', end: { a: 1 }, z: '<b>' }), t('c', 'x')] }; sanitizeDoc(st); return JSON.stringify([st.nodes.map(n => n.plan || null), st.gantt.planDate || null]); });
    ck('細工した当初計画は、日付だけを残して捨てる', bad === '[[null,{"start":"2026-12-01"},null],null]', bad);
    await make(p, DEMO); const hi = await J(p, () => S.hi), r = await J(p, async () => (await MDM.run('gantt.progress', { date: '2026-12-23' })).result);
    ck('命令 gantt.progress は、欄と同じ値を返し、履歴を変えない', r.planned === 42 && r.actual === 31 && r.late.map(x => x.name + x.delay).join() === '業者選定7,契約手続12' && r.soon.map(x => x.date).join() === '2026-12-28,2027-01-05' && await J(p, () => S.hi) === hi, r);
    const er = await J(p, async () => [await MDM.run('gantt.progress', { date: '12/23' }), await MDM.run('gantt.setPlan', { ids: ['ない'] })].map(x => x.ok)); ck('誤った引数は、エラーを返す', !er[0] && !er[1], er);
    await make(p, [['<img src=x onerror="window.__x=1">', '2026-12-01', '2026-12-05', 0]]); await open(p, '2026-12-23'); ck('タスクの名称を、HTML として表示しない', await J(p, () => !window.__x && !document.querySelector('#pane-progress img')) && (await rows(p, 'late')).includes('<img'), await rows(p, 'late'));
  });

  group('進捗確認 貼り付けと、今日の札の位置', async (p, ck) => {
    await make(p, DEMO); const n = await J(p, () => S.nodes.length); await J(p, () => { S.sel = [S.nodes[1].id]; render(); }); await key(p, 'c', 'Control'); await key(p, 'v', 'Control'); await sleep(150); await p.mouse.click(900, 600); await sleep(200);
    const c = await J(p, () => S.nodes.slice(-1).map(x => [x.text, !!x.plan])[0]); ck('貼り付けたタスクに、元のタスクの当初計画を引き継がない', await J(p, () => S.nodes.length) === n + 1 && !c[1] && await J(p, () => !!S.nodes[1].plan), c);
    for (const w of [1280, 1440]) for (const day of ['2026-12-01', '2026-12-10', '2026-12-16', '2026-12-31', '2027-01-04']) { await p.setViewport({ width: w, height: 800 }); await make(p, DEMO, { header: { collapsed: false } }); await open(p, day); await sleep(80);
      const hit = await J(p, () => { const t = document.querySelector('g.gm-now g.gm-tag'); if (!t) return ['札なし']; const r = t.getBoundingClientRect(); const l = document.querySelector('line.gm-now').getBoundingClientRect(), far = Math.max(r.left - l.right, l.left - r.right) > 1 ? ['線から離れている'] : []; return far.concat([...document.querySelectorAll('#btn-gh-hide,#g-gantt-top text[font-size="13"]')].map(x => [x.id || x.textContent, x.getBoundingClientRect()]).filter(([, b]) => b.width && b.left < r.right - 1 && b.right > r.left + 1 && b.top < r.bottom - 1 && b.bottom > r.top + 1).map(x => x[0])); });
      ck(w + 'px・' + day + ': 札が線に接し、年月の文字と［見出しを隠す］に重ならない', !hit.length, hit); }
    await J(p, () => { uiPane('progress', true); }); const g = await J(p, () => [...document.querySelectorAll('#gantt-tools label.gchk')].map(l => { const i = l.querySelector('input').getBoundingClientRect(), r = l.getBoundingClientRect(); return [i.width, i.left - r.left, Math.abs((i.top + i.bottom) / 2 - (r.top + r.bottom) / 2)].map(Math.round); })); ck('チェック欄の四角を、文字の左に並べる', g.length > 0 && g.every(x => !x[0] || (x[0] < 24 && x[1] < 12 && x[2] < 5)), g);
  }, [1280, 800]);
};
