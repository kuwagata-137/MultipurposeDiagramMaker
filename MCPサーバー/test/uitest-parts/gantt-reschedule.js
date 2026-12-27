// 日程自動調整とクリティカルパス（v9.2.0・ガントチャート）の画面の試験。uitest.js から読み込む。
'use strict';

module.exports = function registerRescheduleGroups({ group, setup, idOf, click, key, J, sleep }) {
  const CHAIN = [['調査', '2026-12-01', '2026-12-04'], ['設計', '2026-12-07', '2026-12-11'], ['製作', '2026-12-14', '2026-12-18'], ['設置', '2026-12-21', '2026-12-25'], ['運用開始', '2026-12-28']];
  const FS = [['調査', '設計'], ['設計', '製作'], ['製作', '設置'], ['設置', '運用開始']];
  // rows＝[名称, 開始, 終了（なし＝マイルストーン）]、deps＝[先行, 後続, 種類（なし＝FS）]
  const make = async (p, rows, deps, set) => { await setup(p, 'gantt'); await J(p, async (rows, deps, set) => {
    const run = async (n, a) => { const r = await MDM.run(n, a); if (!r.ok) throw new Error(n + ': ' + r.error); };
    await run('gantt.set', Object.assign({ scale: 'day', startDate: '2026-12-01', endDate: '2027-01-31', header: { collapsed: true } }, set));
    await run('ops.apply', { ops: rows.map(([text, s, e], i) => e ? { op: 'node.add', ref: 'r' + i, type: 'gantt_task', text, props: { startDate: s, endDate: e } } : { op: 'node.add', ref: 'r' + i, type: 'gantt_milestone', text, props: { date: s } })
      .concat(deps.map(([a, b, depType]) => ({ op: 'edge.add', from: '@r' + rows.findIndex(r => r[0] === a), to: '@r' + rows.findIndex(r => r[0] === b), depType: depType || 'FS' }))) });
    S.sel = []; render(); }, rows, deps, set || {}); await sleep(60); };
  const dates = p => J(p, () => Object.fromEntries(S.nodes.filter(n => ganttIsRowNode(n.type)).map(n => [n.text, n.date || n.startDate + '〜' + n.endDate])));
  const dlg = p => J(p, () => { const m = document.getElementById('gantt-move-modal'); return m && m.querySelector('.dlg-body').innerText.replace(/\s+/g, ' '); });
  const press = async (p, label) => { await click(p, '#gantt-move-modal [data-b="' + label + '"]'); await sleep(120); };
  const count = (p, sel) => J(p, s => document.querySelectorAll(s).length, sel);
  // 名前のタスクを、days 日（時の目盛りは時間）だけドラッグする。part＝'' 全体・'l' 開始・'r' 終了
  const drag = async (p, name, days, part) => { const id = await idOf(p, name); await J(p, (i, s) => { S.sel = s ? [i] : []; render(); }, id, !!part);
    const b = await J(p, i => { const n = S.nodes.find(x => x.id === i), o = document.getElementById('diagram-svg').getBoundingClientRect(); return { x: o.left + n.x, y: o.top + n.y, w: n.w, h: n.h, d: ganttColW() }; }, id);
    const x = b.x + b.w * ({ l: 0, r: 1 }[part] ?? .5), y = b.y + b.h * (part ? .5 : .35);
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + b.d * days / 2, y, { steps: 3 }); await p.mouse.move(x + b.d * days, y, { steps: 3 }); await p.mouse.up(); await sleep(120); };

  group('日程自動調整 ドラッグ', async (p, ck) => {
    await make(p, CHAIN, FS); const was = await dates(p), hi = await J(p, () => S.hi);
    await drag(p, '設計', 7, 'r'); const t = await dlg(p);
    ck('終了日を後ろへ延長すると、窓を出す', t && t.startsWith('「設計」の終了日を 7 日延長しました。後続タスク 3 件を移動しますか。') && t.includes('運用開始 12月28日 → 1月4日'), t);
    ck('［移動］が左、［移動しない］が右で、最初は［移動］を選んでいる', await J(p, () => [...document.querySelectorAll('#gantt-move-modal .dlg-foot button')].map(b => b.textContent).join() === '移動,移動しない' && document.activeElement.textContent === '移動'));
    ck('移動前の日程・延長した部分を図の上に表示する', await count(p, '#g-mark .gm-old') === 3 && await count(p, '#g-mark .gm-ext') === 1, [await count(p, '#g-mark .gm-old'), await count(p, '#g-mark .gm-ext')]);
    ck('予告の間も、図のデータは後続を動かしていない', (await dates(p))['製作'] === was['製作'] && await J(p, () => { const n = S.nodes.find(x => x.text === '製作'); return Math.abs(n.x - (ganttDateToX(n.startDate) + 7 * ganttColW())) < .5; }));
    ck('保存する内容と PNG・SVG に、予告と凡例が入らない', await J(p, async () => { const r = await MDM.run('export.svg', {}), s = r.result.svg || r.result.text || JSON.stringify(r.result), h = new DOMParser().parseFromString(buildSaveHtml('x').html, 'text/html'); return r.ok && !/gm-old|gm-ext|gm-crit/.test(s) && !!h.getElementById('diagram-svg') && !h.querySelector('#gantt-key,#gantt-key-pad,#gantt-move-modal,.gm-old,.gm-ext,.gm-crit'); }));
    ck('窓が、日程が変わるバーと凡例に重ならない', await J(p, () => { const b = document.querySelector('#gantt-move-modal .dlg-box').getBoundingClientRect(); return [...document.querySelectorAll('#g-mark .gm-old,#g-mark .gm-ext,#gantt-key')].every(x => { const r = x.getBoundingClientRect(); return r.right <= b.left || r.left >= b.right || r.bottom <= b.top || r.top >= b.bottom; }); }));
    await press(p, '移動'); const now = await dates(p);
    ck('必要な日数だけ、期間を保って移動する', now['製作'] === '2026-12-21〜2026-12-25' && now['設置'] === '2026-12-28〜2027-01-01' && now['運用開始'] === '2027-01-04' && now['調査'] === was['調査'], now);
    ck('履歴は 1 回分だけ増える', await J(p, h => S.hi === h + 1 && S.hist.length === h + 2, hi)); await key(p, 'z', 'Control');
    ck('Ctrl+Z 1 回で、日程の変更と後続の移動がまとめて戻る', JSON.stringify(await dates(p)) === JSON.stringify(was), await dates(p)); await key(p, 'y', 'Control');
    ck('Ctrl+Y 1 回で、まとめてやり直す', JSON.stringify(await dates(p)) === JSON.stringify(now)); await key(p, 'z', 'Control');
    await drag(p, '設計', 3, 'r'); await press(p, '移動しない'); const no = await dates(p);
    ck('［移動しない］は、変更したタスクだけを残す', no['設計'] === '2026-12-07〜2026-12-14' && no['製作'] === was['製作'] && !await count(p, '#g-mark .gm-old') && !await dlg(p), no); await key(p, 'z', 'Control');
    ck('［移動しない］の後も、Ctrl+Z 1 回で戻る', JSON.stringify(await dates(p)) === JSON.stringify(was));
    await drag(p, '設計', 2, 'r'); ck('空き（土・日）の中で収まる延長は、窓を出さない', await dlg(p) === null && (await dates(p))['設計'] === '2026-12-07〜2026-12-13', await dates(p)); await key(p, 'z', 'Control');
    await drag(p, '設計', -2, ''); ck('早めた時は、窓を出さない', await dlg(p) === null && (await dates(p))['設計'] === '2026-12-05〜2026-12-09', await dates(p)); await key(p, 'z', 'Control');
    await drag(p, '設計', 4, ''); const m = await dlg(p); ck('全体を後ろへ動かした時も窓を出し、空きで吸収できる後続は件数に入れない', m === '「設計」の日程を 4 日後ろへ変更しました。後続タスク 1 件を移動しますか。 最後に終わるタスク 運用開始 12月28日（変更なし）', m);
    await key(p, 'Escape'); ck('Esc は［移動しない］と同じ', await dlg(p) === null && (await dates(p))['製作'] === was['製作']);
  });

  group('日程自動調整 編集画面とキー', async (p, ck) => {
    await make(p, CHAIN, FS); const was = await dates(p), id = await idOf(p, '設計');
    await J(p, i => openGanttEditor(i), id); await J(p, () => { document.getElementById('gm-end').value = '2026-12-16'; document.getElementById('gm-name').focus(); }); await key(p, 'Enter');
    const t = await dlg(p); ck('編集画面で終了日を変えて Enter を押すと、窓を出す', t && t.startsWith('「設計」の終了日を 5 日延長しました。'), t);
    await key(p, 'Enter'); await sleep(80); ck('窓で Enter を押すと移動する', (await dates(p))['製作'] === '2026-12-17〜2026-12-21' && await dlg(p) === null, await dates(p)); await key(p, 'z', 'Control');
    ck('Ctrl+Z 1 回で戻る', JSON.stringify(await dates(p)) === JSON.stringify(was));
    await J(p, i => { S.sel = [i]; render(); }, id); for (let i = 0; i < 4; i++) { await p.keyboard.press('ArrowRight'); await sleep(40); }
    ck('矢印キーを続けて押している間は、窓を出さない', await dlg(p) === null); await sleep(620); const k = await dlg(p);
    ck('押し終わると、まとめて 1 回だけ窓を出す', k && k.startsWith('「設計」の日程を 4 日後ろへ変更しました。'), k); await press(p, '移動'); await key(p, 'z', 'Control');
    ck('矢印キーの 4 回と後続の移動が、Ctrl+Z 1 回で戻る', JSON.stringify(await dates(p)) === JSON.stringify(was), await dates(p));
    await J(p, (a, b) => { S.sel = [a, b]; render(); }, id, await idOf(p, '製作')); for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowRight'); await sleep(700); const q = await dlg(p);
    ck('複数のタスクを同時に動かした時も、窓を出す', q && q.startsWith('2 件の日程を後ろへ変更しました。後続タスク 1 件'), q); await press(p, '移動'); const d = await dates(p);
    ck('同時に動かしたタスクは、動かした日数のまま残す', d['設計'] === '2026-12-10〜2026-12-14' && d['製作'] === '2026-12-17〜2026-12-21' && d['設置'] === '2026-12-22〜2026-12-26', d);
    await key(p, 'z', 'Control'); await drag(p, '設計', 7, 'r'); await J(p, () => MDM.run('ops.apply', { ops: [{ op: 'node.update', id: S.nodes.find(n => n.text === '調査').id, props: { text: '現地調査' } }] })); await sleep(120);
    ck('窓を出している間に図が変わると、窓と予告を閉じる', await dlg(p) === null && await count(p, '#g-mark .gm-old') === 0 && await J(p, () => _ganttPv === null));
  });

  group('日程自動調整 依存関係の種類', async (p, ck) => {
    const move = (p, a) => J(p, async a => { const r = await MDM.run('gantt.reschedule', a || {}); return r.ok ? r.result : r.error; }, a);
    const cases = [['FS', '2026-12-14〜2026-12-16'], ['SS', '2026-12-09〜2026-12-11'], ['FF', '2026-12-09〜2026-12-11'], ['SF', '2026-12-07〜2026-12-09']];
    for (const [type, want] of cases) { await make(p, [['先行', '2026-12-09', '2026-12-11'], ['後続', '2026-12-02', '2026-12-04']], [['先行', '後続', type]]); await move(p); const d = await dates(p); ck(type + ': 満たすのに必要な最小の日数だけ移動する（休日には始めない）', d['後続'] === want, d); }
    await make(p, [['先行', '2026-12-09', '2026-12-11'], ['節目', '2026-12-04'], ['後続', '2026-12-05', '2026-12-08']], [['先行', '節目'], ['節目', '後続']], { holidays: { sat: false, sun: false, jp: false } }); await move(p); let d = await dates(p);
    ck('マイルストーンは、先行の終了日と同じ日でよい', d['節目'] === '2026-12-11' && d['後続'] === '2026-12-11〜2026-12-14', d);
    await make(p, [['甲', '2026-12-01', '2026-12-03'], ['乙', '2026-12-02', '2026-12-03'], ['丙', '2026-12-02', '2026-12-04']], [['甲', '乙'], ['乙', '丙'], ['丙', '甲']]); const r = await move(p); d = await dates(p);
    ck('依存関係が循環していても終わり、最初のタスクは動かさない', r.loops === 1 && d['甲'] === '2026-12-01〜2026-12-03' && d['乙'] === '2026-12-04〜2026-12-05' && d['丙'] === '2026-12-07〜2026-12-09', [r.loops, d]);
    await make(p, [['甲', '2026-12-01', '2026-12-10'], ['乙', '2026-12-01', '2026-12-15'], ['丙', '2026-12-11', '2026-12-14']], [['甲', '丙'], ['乙', '丙']]); const dry = await move(p, { dryRun: true }); d = await dates(p);
    ck('dryRun は、図も履歴も変えずに結果を返す', dry.moved.length === 1 && dry.moved[0].after.startDate === '2026-12-16' && dry.finish.after.date === '2026-12-19' && d['丙'] === '2026-12-11〜2026-12-14', dry);
    await J(p, () => { S.sel = []; render(); }); await drag(p, '甲', 3, 'r'); await press(p, '移動'); d = await dates(p); ck('複数の先行がある時は、日程を変えたタスクの依存関係を満たす', d['丙'] === '2026-12-14〜2026-12-17', d);
    await make(p, [['搬入', '2026-12-01T09:00', '2026-12-01T12:00'], ['据付', '2026-12-01T12:00', '2026-12-01T15:00']], [['搬入', '据付']], { scale: 'hour', endDate: '2026-12-02' }); await drag(p, '搬入', 2, 'r'); const t = await dlg(p);
    ck('時の目盛りは、時間で数える', t && t.includes('終了日を 2 時間延長しました') && t.includes('12月1日15時 → 12月1日17時'), t); await press(p, '移動'); d = await dates(p); ck('時の目盛りの移動', d['据付'] === '2026-12-01T14:00〜2026-12-01T17:00', d);
    await make(p, CHAIN, FS, { scale: 'week', wrap: 'month' }); await J(p, () => { const n = S.nodes.find(x => x.text === '設計'), b = S.hist[S.hi]; n.endDate = '2026-12-14'; snap(); render(); ganttMoveCheck(b); }); await sleep(120);
    ck('折り返し表示では、段ごとの位置に予告を出す', await J(p, () => { const o = document.querySelector('#g-mark .gm-old'), n = [...document.querySelectorAll('#g-nodes [data-nid]')]; return !!o && n.length > 0 && o.getBoundingClientRect().top > document.getElementById('diagram-svg').getBoundingClientRect().top + ganttHeadH(); }) && await dlg(p) !== null);
  });

  group('クリティカルパス', async (p, ck) => {
    const lines = () => J(p, () => [...document.querySelectorAll('#g-mark .gm-crit')].map(x => S.nodes.find(n => n.id === x.dataset.id).text).join());
    await make(p, [...CHAIN.slice(0, 4), ['運用開始', '2026-12-25'], ['研修', '2026-12-14', '2026-12-15'], ['清掃', '2026-12-01', '2026-12-24']], [...FS, ['設計', '研修'], ['研修', '設置']]); await sleep(60);
    ck('遅れると最後の終了日が延びるタスクだけに、赤線を出す（余裕のあるタスク・依存関係のないタスクは出さない）', await lines() === '調査,設計,製作,設置,運用開始', await lines());
    ck('赤線は、バーのすぐ下にある', await J(p, () => { const l = document.querySelector('#g-mark .gm-crit'), n = S.nodes.find(x => x.id === l.dataset.id); return Math.abs(+l.getAttribute('y') - (n.y + n.h + 3)) < .6 && Math.abs(+l.getAttribute('width') - n.w) < .6; }));
    ck('凡例に「クリティカルパス」を表示する', await J(p, () => document.getElementById('gantt-key').textContent === '遅れると完了日が延びるタスク（クリティカルパス）'));
    await click(p, '.nv[data-pane="gantt"]'); await J(p, () => document.getElementById('gantt-crit').scrollIntoView({ block: 'center' })); await click(p, '#gantt-crit');
    ck('工程表の欄で非表示にすると、赤線と凡例が消える', await lines() === '' && await J(p, () => !document.getElementById('gantt-key') && ui.ganttCrit === false)); await J(p, () => markSaved()); await p.reload({ waitUntil: 'load' }); await p.waitForFunction(() => window.MDM);
    ck('開き直しても、選んだ表示が保たれる', await J(p, () => ui.ganttCrit === false)); await J(p, () => { ganttCritToggle(true); });
    await make(p, CHAIN, []); ck('依存関係がない工程表には、赤線を出さない', await lines() === '' && await J(p, () => !document.getElementById('gantt-key')));
    await setup(p, 'flowchart'); await sleep(60); ck('ほかの図種には出さない', await count(p, '#g-mark *') === 0 && await J(p, () => !document.getElementById('gantt-key')));
  });

  group('日程自動調整 時刻のある日程と、直後の編集', async (p, ck) => {
    await make(p, [['A', '2026-12-01T09:00', '2026-12-03T12:00'], ['B', '2026-12-03T13:00', '2026-12-05T17:00'], ['M', '2026-12-05T18:00']], [['A', 'B'], ['B', 'M']], { scale: 'hour', endDate: '2026-12-12' }); await J(p, () => ganttSetScale('day')); await sleep(80); await J(p, async () => { await MDM.run('gantt.reschedule'); }); const d = await dates(p);
    ck('日の目盛りで日程を調整しても、時刻を残す', /T13:00〜.*T17:00$/.test(d.B) && /T18:00$/.test(d.M), d);
    await make(p, CHAIN, FS); await J(p, () => { S.sel = [S.nodes[1].id]; render(); }); const before = await dates(p); for (let i = 0; i < 3; i++) await key(p, 'ArrowRight'); const moved = await dates(p);
    await J(p, async () => { await MDM.run('ops.apply', { ops: [{ op: 'node.update', id: S.nodes[0].id, text: '調査（改）' }] }); }); await sleep(800); ck('矢印キーで移動した直後にほかの編集をしても、確認の窓を開く', !!await dlg(p)); await press(p, '移動'); await sleep(150); const after = await dates(p); ck('後続タスクを移動する', after['製作'] !== moved['製作'], after);
    await key(p, 'z', 'Control'); await sleep(120); const back = await dates(p); ck('Ctrl+Z 1 回で後続タスクだけが戻り、間に行った編集は残る', back['調査（改）'] === before['調査'] && back['設計'] === moved['設計'] && back['製作'] === moved['製作'], back);
    await make(p, CHAIN, [['調査', '設計', 'SS'], ...FS.slice(1)]); await J(p, () => { ui.ganttCrit = true; render(); }); await sleep(120); const g = await J(p, () => { const m = document.getElementById('g-mark'), t = [...m.querySelectorAll('text')].find(x => x.textContent.includes('SS')), l = [...m.querySelectorAll('path,line,polyline')]; return { has: !!t, on: !!t && l.some(x => x.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING) }; });
    ck('依存関係の種類の文字を、クリティカルパスの線より前面に表示する', !g.has || g.on, g);
  });
};
