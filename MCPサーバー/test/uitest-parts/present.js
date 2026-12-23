// 発表表示（v9.2.0）の画面の試験。uitest.js から読み込む。
'use strict';

module.exports = function registerPresentGroups({ group, setup, node, link, click, menuClick, key, J, sleep }) {
  const at = (v, a, c, more) => v ? Object.assign({ x: c, y: a }, more) : Object.assign({ x: a * 1.6, y: c }, more);
  const OPS = v => [['a', 'note', '備品購入申請', 60, 20, { props: { note: '申請書を提出します。' } }], ['b', 'sys_input', '申請内容の登録', 200, 270], ['c', 'diamond', '10万円以上', 300, 240], ['d', 'rect', '決裁', 310, 710], ['e', 'rect', '発注', 420, 270], ['f', 'rect', '納品検収', 540, 50], ['g', 'terminal', '完了', 660, 50], ['m', 'supplement', '電話で連絡', 425, 420], ['n', 'supplement', '離れた補足', 640, 700]]
    .map(([ref, type, text, a, c, more]) => { const p = at(v, a, c); return node(ref, type, text, p.x, p.y, more); }).concat([link('a', 'b'), link('b', 'c'), link('c', 'd', 'はい'), link('c', 'e', 'いいえ'), link('d', 'e'), link('e', 'f'), link('f', 'g')]);
  const LANES = ['申請部署', '総務課', '経理課', '総務部長'];
  const sheet = async (p, v) => { await setup(p, 'swimlane', [], LANES); await J(p, async (v, ops) => { if (isV() !== v) toggleOrientation(); const r = await MDM.run('ops.apply', { ops }); if (!r.ok) throw new Error(r.error); S.sel = []; render(); snap(); }, v, OPS(v)); };
  const card = p => J(p, () => { const c = document.getElementById('show-card'); return c ? c.innerText.replace(/\s*\n\s*/g, '|') : ''; });
  const start = async p => { await click(p, '[onclick^="uiMenu(\'menu-out\'"]'); await menuClick(p, '発表表示'); await sleep(500); };
  // 強調した工程が、説明札・操作バー・レーン見出しに隠れていないか
  const clear = p => J(p, () => { const q = id => document.getElementById(id).getBoundingClientRect(), o = markNode(_show.ids[_show.i]), v = document.getElementById('diagram-svg').getBoundingClientRect(), z = zoomLevel, n = { left: v.left + o.x * z, top: v.top + o.y * z, right: v.left + (o.x + o.w) * z, bottom: v.top + (o.y + o.h) * z }, hit = r => n.right > r.left && n.left < r.right && n.bottom > r.top && n.top < r.bottom; return !hit(q('show-card')) && !hit(q('show-bar')) && n.left >= -1 && n.top >= -1 && n.right <= innerWidth + 1 && n.bottom <= innerHeight + 1; });

  for (const v of [true, false]) for (const size of [[1280, 720], [1920, 1080]]) group('発表表示: ' + (v ? '縦' : '横') + 'に流れる図（' + size[0] + '）', async (p, ck) => {
    await sheet(p, v); const before = await J(p, () => { const w = document.getElementById('canvas-wrap'); zoomLevel = .7; applyZoom(); w.scrollLeft = 30; w.scrollTop = 20; return JSON.stringify([S.nodes, S.edges, S.hi, zoomLevel, w.scrollLeft, w.scrollTop]); });
    await start(p); ck('最初の工程から始め、番号・レーン名・説明を表示する', await card(p) === '工程 1 / 6　申請部署|備品購入申請|申請書を提出します。', await card(p));
    ck('編集用の画面を隠し、レーンの見出しは表示する', await J(p, () => ['app-title-bar', 'side-nav', 'sidebar', 'mini', 'hint'].every(i => !document.getElementById(i).offsetParent) && document.querySelector('#gstick-lane svg').getBoundingClientRect().left <= 1));
    const hid = []; for (let i = 0; i < 6; i++) { if (!await clear(p)) hid.push(await card(p)); if (i === 4) { const t = await card(p); ck('近くの補足情報を説明に加え、離れた補足情報は加えない', t === '工程 5 / 6　総務課|発注|電話で連絡', t); } if (i < 5) { await key(p, 'ArrowRight'); await sleep(550); } }
    ck('どの工程も、説明札・操作バーに隠れず画面に入る', !hid.length, hid); ck('最後の工程では［次の工程］を押せない', await J(p, () => { const b = [...document.querySelectorAll('#show-bar button')]; return b.find(x => x.dataset.k === 'next').disabled && !b.find(x => x.dataset.k === 'prev').disabled; }));
    await key(p, 'ArrowRight'); await key(p, 'ArrowLeft'); ck('← キーで前の工程に戻る', (await card(p)).startsWith('工程 5 / 6')); await key(p, 'Home'); ck('Home で最初の工程に戻る', (await card(p)).startsWith('工程 1 / 6'));
    await key(p, 'Escape'); await sleep(300); const after = await J(p, () => { const w = document.getElementById('canvas-wrap'); return JSON.stringify([S.nodes, S.edges, S.hi, zoomLevel, w.scrollLeft, w.scrollTop]); });
    ck('Esc で終わり、倍率・表示位置・図のデータが元に戻る', before === after, [before.slice(-60), after.slice(-60)]); ck('Esc の後は、発表表示が残らない', await J(p, () => !document.getElementById('show-bar') && !document.body.className && !document.fullscreenElement && !!document.getElementById('app-title-bar').offsetParent && !document.querySelector('#g-mark').childElementCount));
  }, size);

  group('発表表示: 操作', async (p, ck) => {
    await sheet(p, true); await J(p, () => { S.sel = [S.nodes.find(n => n.text === '発注').id]; render(); }); await start(p); ck('選択中の工程から始める', (await card(p)).startsWith('工程 5 / 6')); const s = await J(p, () => JSON.stringify([S.nodes, S.edges, S.hi]));
    await click(p, '#show-bar .dots button:nth-child(2)'); ck('点を押すと、その工程に移る', (await card(p)).startsWith('工程 2 / 6')); await click(p, '#show-bar [data-k="next"]'); await key(p, 'Enter'); ck('［次の工程］を押した後の Enter は、1 工程だけ進む', (await card(p)).startsWith('工程 4 / 6'), await card(p));
    await key(p, 'Delete'); await key(p, 'a', 'Control'); await key(p, 'z', 'Control'); await key(p, 'v', 'Control'); await key(p, 'k', 'Control'); await p.keyboard.type('x'); ck('発表中は、編集のキー操作を受け付けない', s === await J(p, () => JSON.stringify([S.nodes, S.edges, S.hi])) && await J(p, () => showOn() && !document.getElementById('cmd-box')));
    await p.mouse.click(300, 400); await p.mouse.click(300, 400, { count: 2 }); await p.mouse.down({ button: 'left' }); await p.mouse.down({ button: 'right' }); await p.mouse.up({ button: 'right' }); await p.mouse.up({ button: 'left' }); await sleep(300); ck('図を押しても、選択・追加・モードの切り替えが起きない', s === await J(p, () => JSON.stringify([S.nodes, S.edges, S.hi])) && await J(p, () => !S.sel.length && S.mode === 'select'));
    ck('保存する写しに、発表表示が入らない', await J(p, async () => { const d = new DOMParser().parseFromString((await buildSaveHtml()).html, 'text/html'); return !d.body.classList.contains('show') && !d.getElementById('show-bar') && !d.getElementById('show-card'); }));
    await J(p, () => MDM.run('ops.apply', { ops: [{ op: 'node.delete', id: S.nodes.find(n => n.text === '決裁').id }] })); await sleep(200); ck('発表中に工程が減っても、表示を続ける', /^工程 \d \/ 5/.test(await card(p)), await card(p));
    await click(p, '#show-bar [data-k="end"]'); await sleep(200); ck('［終了］で編集の画面に戻り、選択も元に戻る', await J(p, () => !showOn() && S.sel.length === 1 && S.nodes.find(n => n.id === S.sel[0]).text === '発注'));
    await start(p); await J(p, () => document.fullscreenElement && document.exitFullscreen()); await sleep(400); ck('全画面を解除すると、発表表示も終わる', await J(p, () => !showOn()));
  }, [1280, 800]);

  group('発表表示: 使用できる図', async (p, ck) => {
    const out = async () => { await click(p, '[onclick^="uiMenu(\'menu-out\'"]'); const r = await J(p, () => [document.getElementById('btn-show').disabled, document.getElementById('btn-show').title]); await key(p, 'Escape'); return r; };
    await setup(p, 'gantt'); let r = await out(); ck('工程表では選べず、理由を表示する', r[0] && r[1].includes('スイムレーン図とフローチャートだけ'), r); await setup(p, 'flowchart'); ck('工程がない図では選べない', (await out())[0]);
    const ops = [node('s', 'terminal', '開始', 200, 40)]; for (let i = 0; i < 30; i++) ops.push(node('n' + i, 'rect', '工程' + (i + 1), 200, 130 + i * 90), link(i ? 'n' + (i - 1) : 's', 'n' + i)); await setup(p, 'flowchart', ops); await start(p);
    ck('工程が多い図では、点の代わりに帯で位置を示す', await J(p, () => !!document.querySelector('#show-bar .gauge') && !document.querySelector('#show-bar .dots')) && await card(p) === '工程 1 / 30|工程1', await card(p)); await key(p, 'End'); await sleep(600); ck('End で最後の工程に移り、画面に入る', (await card(p)).startsWith('工程 30 / 30') && await clear(p));
    await p.setViewport({ width: 700, height: 520 }); await sleep(700); ck('小さい画面でも、工程が説明札と操作バーに隠れない', await clear(p)); await key(p, 'Escape'); await p.setViewport({ width: 1280, height: 800 });
    await setup(p, 'swimlane', [{ op: 'node.add', type: 'crosslane', text: '共同確認', fromLane: '申請部署', toLane: '総務課' }], ['申請部署', '総務課']); await start(p); ck('複数レーンの工程は、担当するレーンを並べる', (await card(p)).startsWith('工程 1 / 1　申請部署・総務課'), await card(p)); await key(p, 'Escape');
  }, [1280, 800]);

  group('発表表示: 編集用の印', async (p, ck) => {
    await sheet(p, true); await J(p, async () => { await MDM.run('ops.apply', { ops: [{ op: 'node.add', type: 'group_box', text: '審査', x: 230, y: 150, w: 200, h: 200 }] }); render(); }); const shown = () => J(p, () => [...document.querySelectorAll('#g-nodes .ui-only')].filter(x => getComputedStyle(x).display !== 'none').length);
    const a = await shown(); await start(p); const b = await shown(); await key(p, 'Escape'); await sleep(300); ck('グループ枠の一括選択ボタンなどを、発表中だけ隠す', a > 0 && b === 0 && await shown() === a, [a, b, await shown()]);
    await sheet(p, true); await start(p); await key(p, 'ArrowRight'); const names = await J(p, async () => { const id = _show.ids[_show.i]; const done = MDM.run('ops.apply', { ops: [{ op: 'node.delete', id }] }); window.dispatchEvent(new Event('resize')); await done; await new Promise(f => setTimeout(f, 200)); return { on: showOn(), left: _show.ids.includes(id), total: _show.ids.length }; });
    ck('説明中の工程の削除と、画面の大きさの変更が重なっても、発表表示を続ける', names.on && !names.left && names.total === 5, names); await key(p, 'Escape'); await sleep(200);
  }, [1280, 800]);
};
