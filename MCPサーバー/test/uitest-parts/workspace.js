// 作図領域の拡大（パレットの縮小表示）と保存状態の表示（v9.2.0）の画面の試験。uitest.js から読み込む。
'use strict';

module.exports = function registerWorkspaceGroups({ group, setup, node, key, st, click, J, sleep }) {
  const width = p => J(p, () => [document.getElementById('sidebar').offsetWidth, document.getElementById('canvas-wrap').clientWidth]);
  const often = p => J(p, () => [...document.querySelectorAll('#palette .ps:not([id])')].map(e => e.dataset.type).join(' '));
  const unsaved = async p => { await sleep(260); return J(p, () => getComputedStyle(document.getElementById('save-state')).visibility === 'visible'); };
  const reopen = async p => { await J(p, () => markSaved()); await p.reload({ waitUntil: 'load' }); await p.waitForFunction(() => window.MDM); await sleep(150); };

  group('パレットの縮小表示', async (p, ck) => {
    await setup(p, 'swimlane'); const small = await width(p);
    ck('初めは縮小表示（幅 112px）で、使用頻度上位の 4 種類を先頭に並べる', small[0] === 112 && await often(p) === 'rect sys_input diamond doc', [small, await often(p)]);
    ck('「すべて」には、その図種の全部の種類がある', await J(p, () => getDT().palette.every(t => document.getElementById('ps-' + t)) && document.querySelectorAll('#palette .ps[id]').length === getDT().palette.length));
    ck('アイコンが枠からはみ出さず、横に重ならない', await J(p, () => [...document.querySelectorAll('#palette .ps')].every(e => { const a = e.getBoundingClientRect(), b = e.querySelector('svg').getBoundingClientRect(); return b.left >= a.left && b.right <= a.right && b.top >= a.top && b.bottom <= a.bottom; })));
    const tile = await p.$('#ps-sys_input'); await tile.hover(); await sleep(60);
    ck('カーソルを合わせると名称を表示し、離すと消える', await J(p, () => { const t = document.querySelector('.pal-tip'); return !!t && t.textContent === 'システム入力' && t.getBoundingClientRect().left >= document.getElementById('ps-sys_input').getBoundingClientRect().right; }));
    await p.mouse.move(800, 500); await sleep(60); ck('カーソルを離すと、名称の表示が消える', await J(p, () => !document.querySelector('.pal-tip')));
    await click(p, '#palette .ps:not([id])[data-type="diamond"]');
    ck('使用頻度上位から選ぶと、両方の一覧で選択色になる', await J(p, () => activePal === 'diamond' && [...document.querySelectorAll('#palette .ps.on')].map(e => e.dataset.type).join() === 'diamond,diamond'));
    await p.mouse.click(700, 400); await sleep(120); ck('そのまま図に配置できる', await J(p, () => S.nodes.length === 1 && S.nodes[0].type === 'diamond')); await key(p, 'Escape');
    const r = await J(p, () => { const b = document.querySelector('#palette .ps:not([id])[data-type="doc"]').getBoundingClientRect(); return [b.x + 20, b.y + 15]; });
    await p.mouse.move(...r); await p.mouse.down(); await p.mouse.move(600, 300, { steps: 6 }); await p.mouse.up(); await sleep(120);
    ck('使用頻度上位からドラッグでも配置できる', await J(p, () => S.nodes.some(n => n.type === 'doc')));
    await click(p, '#btn-pal-name'); const full = await width(p);
    ck('［名称を表示］で従来の一覧（幅 220px）に戻る', full[0] === 220 && small[1] - full[1] === 108 && await often(p) === '' && await J(p, () => document.querySelector('#ps-rect .pn').offsetWidth > 20 && document.getElementById('btn-pal-name').textContent === '名称を非表示'), [small, full]);
    await reopen(p); ck('開き直しても、選んだ表示が保たれる', (await width(p))[0] === 220);
    await setup(p, 'swimlane'); await click(p, '#btn-pal-name'); await click(p, '.nv[data-pane="lane"]');
    ck('ほかの欄は幅 220px で表示し、図の範囲も合わせて計算し直す', await J(p, () => document.getElementById('sidebar').offsetWidth === 220 && document.getElementById('zoom-spacer').offsetWidth === Math.round(SVG_W * zoomLevel) + Math.round(document.getElementById('canvas-wrap').clientWidth * .5)));
    await click(p, '.nv[data-pane="shape"]'); ck('［シェイプ］に戻すと縮小表示になる', (await width(p))[0] === 112);
    ck('機能検索に、同じシェイプが重複して出ない', await J(p, () => cmdItems().filter(i => i.text === 'システム入力を配置').length === 1));
  });

  group('使用頻度と図種ごとの表示', async (p, ck) => {
    await setup(p, 'flowchart'); await click(p, '#ps-terminal');
    for (let i = 0; i < 5; i++) { if (!await J(p, () => activePal)) await click(p, '#ps-terminal'); await p.mouse.click(400 + i * 170, 300); await sleep(90); }
    ck('配置した回数を数える', await J(p, () => ui.use.flowchart.terminal) === 5, await J(p, () => JSON.stringify(ui.use)));
    ck('操作の途中では、並びを変えない', await often(p) === 'rect sys_input diamond doc');
    await reopen(p); await setup(p, 'flowchart'); const o = await often(p);
    ck('開き直すと、よく使う種類が上位に入る', o.split(' ').includes('terminal') && o.split(' ').length === 4, o);
    await setup(p, 'swimlane'); ck('使用回数は図種ごとに数える', await often(p) === 'rect sys_input diamond doc');
    const seen = [];
    for (const t of ['bpmn', 'orgchart', 'mindmap', 'er', 'uml', 'statechart', 'sequence']) { await setup(p, t); await J(p, () => uiPane('shape', true)); seen.push([t, (await width(p))[0], (await often(p)).split(' ').filter(Boolean).length]); }
    ck('ほかの図種も縮小表示。種類の少ない図種には使用頻度上位を出さない', seen.every(([t, w, n]) => w === 112 && n === (t === 'bpmn' ? 4 : 0)), seen);
    await setup(p, 'gantt'); await J(p, () => uiPane('shape', true));
    ck('工程表は、初めからタスク一覧を表示する', (await width(p))[0] === 220 && await J(p, () => document.getElementById('gantt-list-sec').offsetHeight > 0));
    await click(p, '#btn-pal-name'); ck('工程表も縮小でき、ほかの図種の表示には影響しない', (await width(p))[0] === 112 && await J(p, () => document.getElementById('gantt-list-sec').offsetHeight === 0 && ui.palName === false));
  });

  group('保存状態の表示', async (p, ck) => {
    ck('新しい図の選択中は表示しない', !await unsaved(p));
    await J(p, () => [...document.querySelectorAll('#new-modal [onclick*="flowchart"],#new-modal [data-type="flowchart"]')][0].click()); await sleep(150);
    ck('最初の図を作成した直後は表示しない', await J(p, () => S.diagramType) === 'flowchart' && !await unsaved(p));
    await J(p, () => { placeShape('rect', 300, 200); }); ck('シェイプを配置すると「● 未保存」を表示する', await unsaved(p));
    await key(p, 'z', 'Control'); ck('元に戻すと、表示も消える', (await st(p)).n === 0 && !await unsaved(p));
    await J(p, () => { placeShape('rect', 300, 200); markSaved(); }); ck('保存すると消える', !await unsaved(p));
    await J(p, () => { S.sel = [S.nodes[0].id]; render(); zoomIn(); document.getElementById('canvas-wrap').scrollTop = 40; }); await click(p, '#btn-pal-name'); await click(p, '#btn-fmt');
    ck('選択・拡大・スクロール・欄の開閉では表示しない', !await unsaved(p));
    await p.click('#diagram-name', { clickCount: 1 }); await p.keyboard.type('試験'); ck('図の名称の変更で表示する', await unsaved(p));
    await J(p, () => markSaved()); await J(p, () => { const s = document.getElementById('print-paper'); s.value = 'A3'; s.dispatchEvent(new Event('change', { bubbles: true })); }); ck('印刷の用紙の変更で表示する', await unsaved(p));
    const html = await J(p, () => buildSaveHtml().html);
    const f = await J(p, h => { const d = new DOMParser().parseFromString(h, 'text/html'), q = s => d.querySelector(s); return { doc: q('#ab-doc').className, side: q('#sidebar').className, pal: q('#palette').innerHTML, tip: !!q('.pal-tip'), use: /"(palName|palGantt|use)":/.test(h) }; }, html);
    ck('保存ファイルに、保存状態・縮小表示・使用回数が入らない', !f.doc && !f.side && !f.pal && !f.tip && !f.use, f);
  });

  group('図種と図の名称の欄', async (p, ck) => {
    await setup(p, 'swimlane'); await p.setViewport({ width: 1280, height: 720 });
    const name = async t => { await J(p, t => { document.getElementById('diagram-name').value = t; onDiagramNameInput(t); }, t); await sleep(60); };
    const cut = () => J(p, () => { const n = document.getElementById('diagram-name'), b = document.getElementById('app-title-bar'); return { cut: n.scrollWidth > n.clientWidth, over: b.scrollWidth > b.clientWidth, h: document.getElementById('ab-doc').offsetHeight }; });
    await name('備品購入業務フロー（本社・営業所共通）'); let c = await cut(); ck('幅 1280px で、20 文字の名称を全部表示する', !c.cut && !c.over && c.h === 44, c);
    await name('備品購入業務フロー（本社・営業所共通）令和八年度改訂版・総務課作成の最新版'); c = await cut(); ck('入り切らない名称でも、ボタンを画面の外へ押し出さない', c.cut && !c.over, c);
    await p.mouse.move(600, 400); await p.hover('#diagram-name'); ck('入り切らない名称は、カーソルを合わせると全文を表示する', await J(p, () => document.getElementById('diagram-name').title === S_diagramName));
    await click(p, '#dtype-label'); ck('図種の一覧は、2 段の欄のすぐ下に開く', await J(p, () => { const m = document.getElementById('dtype-menu').getBoundingClientRect(), d = document.getElementById('ab-doc').getBoundingClientRect(); return m.height > 0 && m.top >= d.bottom && m.top <= d.bottom + 6 && Math.abs(m.left - d.left) < 2; }));
    for (const type of ['swimlane', 'bpmn', 'gantt']) for (const width of [1280, 820, 760]) {
      await setup(p, type); await name('図'); await p.setViewport({ width, height: 640 }); await p.waitForFunction(() => document.getElementById('ab-doc').classList.contains('dirty'), { timeout: 3000 }).catch(() => {});
      ck(type + ': 幅 ' + width + 'px で、「● 未保存」が欄の中に収まる', await J(p, () => { const a = document.getElementById('ab-doc').getBoundingClientRect(), b = document.getElementById('save-state').getBoundingClientRect(); return document.getElementById('ab-doc').classList.contains('dirty') && b.width > 30 && b.right <= a.right && b.left >= document.getElementById('dtype-label').getBoundingClientRect().right; }));
    }
  });
};
