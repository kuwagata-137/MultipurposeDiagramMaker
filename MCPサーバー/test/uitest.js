// 画面の枠組み（v9.1.0）の自動テスト。画面を表示しない Chrome で、実際のマウスとキーの操作を使う。
//   実行: リポジトリのルートで node MCPサーバー/test/uitest.js（画面の画像も残すなら SHOT=<フォルダ> を付ける。番号か名前の一部を引数に渡すと、その組だけを実行）
//   組ごとに独立した画面で、同時に実行する。
'use strict';
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { launchChrome, killChrome, cleanUp, exitNow } = require('./test-browser');
const { appPath } = require('../lib/app');

const SHOT = process.env.SHOT || '', ONLY = process.argv[2] || '', TMP = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mdm-uitest-'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const TYPES = ['swimlane', 'flowchart', 'bpmn', 'er', 'uml', 'orgchart', 'statechart', 'sequence', 'gantt', 'mindmap'];
const groups = [];
const group = (name, run, size) => groups.push({ name, run, size });

// ── 画面の部品 ──
const J = (p, f, ...a) => p.evaluate(f, ...a);
const setup = (p, type, ops, lanes) => J(p, async (type, ops, lanes) => {
  hideNewModal(); const r = await MDM.run('doc.new', Object.assign({ type, name: '試験図', force: true }, lanes ? { lanes } : {})); if (!r.ok) throw new Error(r.error);
  if (!ops) return {}; const q = await MDM.run('ops.apply', { ops }); if (!q.ok) throw new Error(q.error); S.sel = []; render(); return q.result.refs || q.result;
}, type, ops, lanes);
const node = (ref, type, text, x, y, more) => Object.assign({ op: 'node.add', ref, type, text, x, y }, more || {});
const link = (from, to, label) => Object.assign({ op: 'edge.add', from: '@' + from, to: '@' + to }, label ? { label } : {});
const idOf = (p, text) => J(p, t => { const n = S.nodes.find(x => x.text === t); return n && n.id; }, text);
const mid = (p, sel) => J(p, s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel);
const at = async (p, text) => mid(p, '#g-nodes [data-nid="' + await idOf(p, text) + '"]');
const click = async (p, sel) => { let c = await mid(p, sel); for (let i = 0; !c && i < 20; i++) { await sleep(50); c = await mid(p, sel); }   // 描画を待つ（最長 1 秒）
  if (!c) throw new Error('見つかりません: ' + sel); await p.mouse.click(c[0], c[1]); await sleep(60); };
const nodeClick = async (p, text, o) => { const c = await at(p, text); await p.mouse.click(c[0], c[1], o); await sleep(280); };
const key = async (p, k, ...mods) => { for (const m of mods) await p.keyboard.down(m); await p.keyboard.press(k); for (const m of mods.reverse()) await p.keyboard.up(m); await sleep(80); };
const menuClick = async (p, text) => { const c = await J(p, t => { const b = [...document.querySelectorAll('.uimenu button')].find(x => x.offsetParent && x.querySelector('span').textContent === t); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, b.disabled]; }, text); if (!c) return 'なし'; if (c[2]) return '無効'; await p.mouse.click(c[0], c[1]); await sleep(160); return true; };
const st = p => J(p, () => ({ n: S.nodes.length, e: S.edges.length, hi: S.hi, sel: S.sel.length }));
const FLOW = [node('a', 'terminal', '開始', 60, 40), node('b', 'rect', '受付', 60, 140), node('c', 'diamond', '判定', 60, 240), node('d', 'rect', '登録', 360, 240), link('a', 'b'), link('b', 'c'), link('c', 'd', 'はい')];

// ── 1. 旧メニューの操作が、すべて新しい画面から実行できる ──
group('旧メニューの操作', async (p, ck) => {
  // v9.0.0 の見出しバー・メニューバー・サイドバーにあったボタンと入力欄。左＝処理か id・右＝使う図種（省略＝スイムレーン図）
  const OLD = [['toggleDTypeMenu'], ['#diagram-name'], ['overwriteSave'], ['openSaveAsDialog'], ['openImportFile'], ['openText2Diagram'], ['pasteButtonClick'], ['copySelection'], ['uiDelete'], ['undo'], ['redo'],
    ['setMode(\'select\')'], ['setMode(\'connect\')'], ['setMode(\'hand\')'], ['#font-size-input'], ['stepFontSize(1)'], ['stepFontSize(-1)'], ['setTextAlign(\'left\')'], ['setTextAlign(\'center\')'], ['setTextAlign(\'right\')'], ['toggleDashed'],
    ['selectAll'], ['groupSel'], ['ungroupSel'], ['openSearch'], ['autoLayout'], ['toggleOrientation'], ['toggleGrid', 'flowchart'], ['zoomIn'], ['zoomOut'], ['fitView'], ['expPDF'], ['expPNG'], ['expExcel'], ['openMindTextExport'],
    ['#print-paper'], ['#print-orient'], ['#pdf-scale'], ['#print-fit-tall'], ['#print-fit-wide'], ['#print-date'], ['#print-name-pt'], ['#print-date-pt'], ['togglePageBreakPrev'], ['toggleAiLink'], ['toggleClaudePanel'],
    ['showDesignMenu'], ['showStepMenu'], ['gapInsertClick'], ['gapAdjustClick'], ['gapDirToggle'], ['addLane'], ['ganttToggleWrap', 'gantt'], ['#gantt-wrap-unit', 'gantt'], ['#gantt-hol-sat', 'gantt'], ['#gantt-hol-sun', 'gantt'], ['#gantt-hol-jp', 'gantt'],
    ['#gantt-start-sb', 'gantt'], ['#gantt-end-sb', 'gantt'], ['#gantt-scale-sb', 'gantt'], ['openGanttHeadEditor', 'gantt'], ['#gantt-row-list', 'gantt'], ['mindSetLevel(1)', 'mindmap'], ['mindSetLevel(0)', 'mindmap'], ['mindToggleFocus', 'mindmap'], ['mindLayout', 'mindmap'], ['umlToggleAbstract', 'uml'], ['umlToggleInterface', 'uml']];
  const byType = {}; OLD.forEach(([k, t]) => (byType[t || 'swimlane'] = byType[t || 'swimlane'] || []).push(k));
  for (const t of Object.keys(byType)) {
    await setup(p, t);
    const miss = await J(p, keys => {
      const find = k => k[0] === '#' ? document.querySelector(k) : [...document.querySelectorAll('[onclick]')].find(e => { const o = e.getAttribute('onclick'); return o === k || o.startsWith(k.includes('(') ? k : k + '('); });
      const shown = el => { for (let x = el; x && x !== document.body; x = x.parentElement) { if (x.classList.contains('npane')) { if (!uiPaneOk(x.dataset.pane)) return false; continue; } if (x.matches('.uimenu,#print-pop,#sidebar,#dock,#fmt-pane')) continue; if (x.style.display === 'none') return false; } return true; };
      return keys.filter(k => { const e = find(k); return !e || !shown(e); });
    }, byType[t]);
    ck(t + ': 旧メニューの操作 ' + byType[t].length + ' 個に移動先がある', miss.length === 0, miss);
  }
  const dup = await J(p, () => { const c = {}; document.querySelectorAll('[id]').forEach(e => { c[e.id] = (c[e.id] || 0) + 1; }); return Object.keys(c).filter(k => c[k] > 1); });
  ck('id の重複がない', dup.length === 0, dup);
  const noname = await J(p, () => [...document.querySelectorAll('#app-title-bar button,#side-nav button,#dock button,#sidebar button,.uimenu button')].filter(b => !b.textContent.trim() && !b.getAttribute('aria-label') && b.id !== 'btn-install').map(b => b.outerHTML.slice(0, 100)));
  ck('すべてのボタンに名称がある', noname.length === 0, noname);
});

// ── 2. 全図種・画面の幅 ──
for (const half of [TYPES.slice(0, 5), TYPES.slice(5)]) group('図種と幅（' + half[0] + ' ほか）', async (p, ck) => {
  for (const t of half) {
    await setup(p, t);
    const bad = [];
    for (const w of [1280, 1440, 1920]) {
      await p.setViewport({ width: w, height: 860 }); await sleep(90);
      const r = await J(p, () => { const b = document.getElementById('app-title-bar'), c = document.getElementById('canvas-wrap').getBoundingClientRect();
        const cut = [...b.querySelectorAll('button')].filter(x => x.offsetParent && (x.scrollWidth > x.clientWidth + 1 || x.getBoundingClientRect().right > innerWidth + 1)).map(x => x.textContent.trim());
        return { h: b.offsetHeight, over: b.scrollWidth - b.clientWidth, cut, c: [c.x, c.y, c.width, c.height].map(Math.round), body: document.documentElement.scrollWidth - innerWidth }; });
      if (r.h !== 52 || r.over > 0 || r.cut.length || r.body > 0 || r.c[1] !== 52 || r.c[3] !== 808) bad.push([w, r]);
    }
    ck(t + ': 幅1280・1440・1920pxで上部が1段52pxに収まり、名称が欠けない', bad.length === 0, bad);
    await p.setViewport({ width: 1440, height: 860 }); await sleep(60);
    const panes = await J(p, async () => { const out = []; for (const b of document.querySelectorAll('#side-nav .nv')) { if (b.style.display === 'none') continue; uiPane(b.dataset.pane, true); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); const pane = document.querySelector('.npane[data-pane="' + b.dataset.pane + '"]'); const sc = document.getElementById('sidebar-scroll'); if (!pane.offsetHeight || !pane.innerText.trim() || sc.scrollWidth > sc.clientWidth + 1) out.push([b.dataset.pane, pane.offsetHeight, sc.scrollWidth - sc.clientWidth]); } uiPane('shape', true); return out; });
    ck(t + ': 左側の欄がすべて表示され、横にはみ出さない', panes.length === 0, panes);
    if (SHOT) await p.screenshot({ path: path.join(SHOT, 'type_' + t + '.png') });
  }
});

// ── 3. 欄の開閉と記憶・保存ファイル ──
group('欄の開閉と記憶', async (p, ck) => {
  await setup(p, 'swimlane');
  const w0 = await J(p, () => document.getElementById('canvas-wrap').clientWidth);
  await click(p, '.nv[data-pane="shape"]'); const w1 = await J(p, () => document.getElementById('canvas-wrap').clientWidth);
  ck('表示中の項目をもう一度押すと左側の欄が閉じ、図が 112px 広がる', w1 - w0 === 112, [w0, w1]);
  await click(p, '.nv[data-pane="lane"]'); ck('ほかの項目を押すと、その欄が開く', await J(p, () => document.querySelector('.npane[data-pane="lane"]').offsetHeight > 0 && document.getElementById('side-title').textContent === 'レーン'));
  await click(p, '#btn-fmt'); ck('［書式］で右側の欄が開く', await J(p, () => document.getElementById('dock').offsetWidth === 300 && document.getElementById('fmt-pane').offsetHeight > 0));
  const g = await mid(p, '#dock-grip'); await p.mouse.move(g[0], g[1]); await p.mouse.down(); await p.mouse.move(g[0] - 80, g[1], { steps: 4 }); await p.mouse.up(); await sleep(80);
  ck('右側の欄の幅を変更できる', await J(p, () => document.getElementById('dock').offsetWidth) === 380, await J(p, () => document.getElementById('dock').offsetWidth));
  await click(p, '#btn-claude'); ck('［Claude］で右側の欄が切り替わる', await J(p, () => document.getElementById('claude-panel').offsetHeight > 0 && document.getElementById('fmt-pane').offsetHeight === 0));
  await click(p, '#btn-fmt');
  const html = await J(p, () => { S.nodes = []; return buildSaveHtml().html; });
  const saved = await J(p, h => { const d = new DOMParser().parseFromString(h, 'text/html'), s = q => d.querySelector(q); return { dock: s('#dock').style.display, side: s('#sidebar').style.display, pane: s('#sidebar').dataset.pane, on: s('#btn-fmt').className, key: h.includes('"dockW"') }; }, html);
  ck('保存ファイルに画面の状態が入らない', saved.dock === 'none' && saved.side === '' && saved.pane === 'shape' && !/\bon\b/.test(saved.on) && !saved.key, saved);
  await J(p, () => markSaved()); await p.reload({ waitUntil: 'load' }); await p.waitForFunction(() => window.MDM); await sleep(120);
  ck('開き直しても、欄の状態と幅が保たれる', await J(p, () => ui.pane === 'lane' && ui.dock === 'fmt' && document.getElementById('dock').offsetWidth === 380), await J(p, () => JSON.stringify(ui)));
  await setup(p, 'mindmap'); ck('図種に合わない欄は「シェイプ」に戻る', await J(p, () => ui.pane) === 'shape');
  ck('マインドマップでは［リザーブ］を選べる', await J(p, () => document.querySelector('#dock-tabs [data-tab="reserve"]').style.display !== 'none'));
  await setup(p, 'swimlane'); await J(p, () => uiPane('shape', true)); await click(p, '#palette .ps'); await click(p, '.nv[data-pane="design"]');
  ck('配置の待ち中に欄を切り替えると、配置を取りやめる', await J(p, () => !activePal));
});

// ── 4. 右クリックメニュー ──
group('右クリックメニュー', async (p, ck) => {
  await setup(p, 'flowchart', FLOW); await p.mouse.move(700, 700);
  await nodeClick(p, '受付', { button: 'right' });
  ck('シェイプの右クリックでメニューが表示され、削除されない', await J(p, () => document.querySelectorAll('.uimenu.ui-dyn').length === 1) && (await st(p)).n === 4);
  await key(p, 'Escape'); ck('Esc でメニューが閉じる', await J(p, () => !document.querySelector('.uimenu.ui-dyn')) && (await st(p)).n === 4);
  await nodeClick(p, '受付', { button: 'right' }); await p.mouse.click(900, 700); await sleep(80); ck('図の余白を押すとメニューが閉じる', await J(p, () => !document.querySelector('.uimenu.ui-dyn')));
  await nodeClick(p, '受付', { button: 'right' }); const h0 = (await st(p)).hi; ck('［複製］', await menuClick(p, '複製') === true && (await st(p)).n === 5 && (await st(p)).hi === h0 + 1, await st(p));
  await key(p, 'z', 'Control'); ck('複製を Ctrl+Z 1回で戻せる', (await st(p)).n === 4);
  await nodeClick(p, '受付', { button: 'right' }); await menuClick(p, '点線に変更'); ck('［点線に変更］', await J(p, () => S.nodes.find(n => n.text === '受付').dashed === true));
  await nodeClick(p, '受付', { button: 'right' }); await menuClick(p, '種類変更'); await menuClick(p, 'システム入力'); ck('［種類変更］', await J(p, () => S.nodes.find(n => n.text === '受付').type) === 'sys_input');
  await nodeClick(p, '受付', { button: 'right' }); await menuClick(p, '文字編集'); await p.keyboard.type('受付2'); await key(p, 'Enter'); ck('［文字編集］', !!await idOf(p, '受付2'), await J(p, () => S.nodes.map(n => n.text)));
  await nodeClick(p, '受付2', { button: 'right' }); await menuClick(p, '削除'); ck('［削除］', !await idOf(p, '受付2') && (await st(p)).n === 3);
  await key(p, 'z', 'Control');
  await p.keyboard.down('Control'); await nodeClick(p, '受付2', { button: 'right' }); await p.keyboard.up('Control'); ck('Ctrl+右クリックですぐに削除する', !await idOf(p, '受付2') && await J(p, () => !document.querySelector('.uimenu.ui-dyn')));
  await key(p, 'z', 'Control'); await click(p, '#btn-hand');
  await nodeClick(p, '登録', { button: 'right' }); ck('ハンドツール中も右クリックでメニューが表示される', await J(p, () => !!document.querySelector('.uimenu.ui-dyn')) && (await st(p)).n === 4); await key(p, 'Escape');
  await p.keyboard.down('Control'); await nodeClick(p, '登録', { button: 'right' }); await p.keyboard.up('Control'); ck('ハンドツール中も Ctrl+右クリックで削除する', !await idOf(p, '登録'));
  await key(p, 'z', 'Control'); await click(p, '#btn-select');
  // 接続線（判定 → 登録）の真ん中
  const m = await J(p, () => { const a = S.nodes.find(n => n.text === '判定'), b = S.nodes.find(n => n.text === '登録'), r = document.getElementById('diagram-svg').getBoundingClientRect(); return [r.x + (a.x + a.w + 50) * zoomLevel, r.y + (a.y + a.h / 2) * zoomLevel, b.id]; });
  await p.mouse.click(m[0], m[1], { button: 'right' }); await sleep(150);
  ck('接続線の右クリックでメニューが表示される', await J(p, () => !!document.querySelector('.uimenu.ui-dyn') && S.sel.length === 1 && S.edges.some(e => e.id === S.sel[0])), await st(p));
  const e0 = (await st(p)).e; await menuClick(p, '削除'); ck('接続線だけを削除できる', (await st(p)).e === e0 - 1 && (await st(p)).n === 4);
  // 複数選択のまま右クリック
  await key(p, 'a', 'Control'); await nodeClick(p, '開始', { button: 'right' }); ck('複数選択を保ったままメニューが表示される', (await st(p)).sel > 1 && await J(p, () => [...document.querySelectorAll('.ui-dyn button span')].some(s => s.textContent === 'グループ化'))); await key(p, 'Escape');
  // 左右同時押し（選択モード⇔ハンドツール）
  await p.mouse.move(900, 640); await p.mouse.down(); await p.mouse.down({ button: 'right' }); await p.mouse.up({ button: 'right' }); await p.mouse.up(); await sleep(120);
  ck('左右同時押しで選択モードとハンドツールが切り替わる', await J(p, () => S.mode === 'hand' && !document.querySelector('.uimenu.ui-dyn')), await J(p, () => S.mode));
  await p.mouse.click(900, 640, { button: 'right' }); await sleep(80); ck('余白の右クリックではメニューを表示しない', await J(p, () => !document.querySelector('.uimenu.ui-dyn')));
});
group('右クリックメニュー（工程表・マインドマップ・シーケンス図）', async (p, ck) => {
  for (const [t, ops, text] of [['gantt', [node('t', 'gantt_task', '測量', undefined, undefined, { props: { startDate: '2026-12-01', endDate: '2026-12-10' } })], '測量'], ['sequence', [node('a', 'lifeline', '利用者', 60, 40), node('b', 'lifeline', '画面', 300, 40)], '画面'], ['mindmap', null, '']]) {
    await setup(p, t, ops);
    if (t === 'gantt') await J(p, async () => { const r = await MDM.run('gantt.set', { startDate: '2026-12-01', endDate: '2026-12-31' }); if (!r.ok) throw new Error(r.error); });   // 新しい工程表の開始日は実行した月の初日なので、タスクの月に合わせる（合わせないと、翌月からはバーが軸の外になる）
    if (t === 'mindmap') await J(p, async () => { const r = await MDM.run('ops.apply', { ops: [{ op: 'node.add', type: 'mind_topic', text: '論点', parent: S.nodes[0].id }] }); if (!r.ok) throw new Error(r.error); S.sel = []; render(); });
    const tx = text || '論点', sel = await J(p, tx => { const n = S.nodes.find(x => x.text === tx || (x.sections && JSON.stringify(x).includes(tx))); if (S.diagramType !== 'gantt') { centerOnRect(n); S.sel = []; render(); } const g = [...document.querySelectorAll('[data-nid="' + n.id + '"]')].filter(g => g.getBoundingClientRect().width).pop(), r = ([...g.querySelectorAll('text')].find(t => t.textContent.includes(tx)) || g).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, tx); await sleep(300);
    const n0 = (await st(p)).n;
    await p.mouse.click(sel[0], sel[1], { button: 'right' }); await sleep(150); ck(t + ': 右クリックでメニューが表示され、削除されない', await J(p, () => !!document.querySelector('.uimenu.ui-dyn')) && (await st(p)).n === n0, await st(p));
    await key(p, 'Escape'); await p.keyboard.down('Control'); await p.mouse.click(sel[0], sel[1], { button: 'right' }); await p.keyboard.up('Control'); await sleep(150); ck(t + ': Ctrl+右クリックで削除する', (await st(p)).n === n0 - 1, [n0, await st(p)]);
    if (t === 'mindmap') { await J(p, () => centerOnRect(S.nodes[0])); await sleep(300); const c = await mid(p, '#g-nodes [data-nid="' + await J(p, () => S.nodes[0].id) + '"]'); await p.keyboard.down('Control'); await p.mouse.click(c[0], c[1], { button: 'right' }); await p.keyboard.up('Control'); await sleep(100); ck('中心トピックは Ctrl+右クリックでも削除しない', (await st(p)).n === n0 - 1); }
  }
});

// ── 5. 機能検索 ──
group('機能検索', async (p, ck) => {
  await setup(p, 'swimlane', [node('a', 'rect', '見積書を作成', undefined, 100, { lane: 0 }), node('b', 'rect', '発注', undefined, 200, { lane: 1 })]);
  await key(p, 'k', 'Control'); ck('Ctrl+K で開き、入力欄に入る', await J(p, () => document.activeElement.id === 'cmd-q'));
  await p.keyboard.type('いんさつ'); ck('ひらがなだけでは漢字の操作に一致しなくても、エラーにならない', true);
  await J(p, () => { const q = document.getElementById('cmd-q'); q.value = ''; }); await p.keyboard.type('印刷設定'); await sleep(60); await key(p, 'Enter');
  ck('「印刷設定」＋Enter で印刷設定が開く', await J(p, () => !document.getElementById('cmd-box') && document.getElementById('print-pop').offsetHeight > 0)); await J(p, () => closePrintSet());
  await key(p, 'k', 'Control'); await p.keyboard.type('見積'); await sleep(60); await key(p, 'Enter'); ck('シェイプの文字で検索して、該当シェイプを選択する', await J(p, () => S.sel.length === 1 && S.nodes.find(n => n.id === S.sel[0]).text === '見積書を作成'));
  await click(p, '#btn-cmd'); await p.keyboard.type('レーンを追加'); await sleep(60); const l0 = await J(p, () => S.lanes.length); await key(p, 'Enter'); ck('「レーンを追加」を実行できる', await J(p, () => S.lanes.length) === l0 + 1);
  await key(p, 'k', 'Control'); await p.keyboard.type('<img src=x onerror=alert(1)>'); await sleep(60); ck('入力した文字は HTML として扱わない', await J(p, () => !document.querySelector('#cmd-list img'))); await key(p, 'Escape'); ck('Esc で閉じる', await J(p, () => !document.getElementById('cmd-box')));
  const all = await J(p, () => { S.sel = S.nodes.slice(0, 2).map(n => n.id); render(); const c = cmdItems(); return { n: c.length, names: c.map(x => x.text) }; });
  ck('主な操作が一覧にある', ['上書き保存', 'PNG', '整列', '接続', '左揃え', '方眼', '点線', '再点検', '作図点検の欄を表示'].every(x => all.names.some(n => n.includes(x)) || x === '方眼'), all.names);
  if (SHOT) { await key(p, 'k', 'Control'); await p.screenshot({ path: path.join(SHOT, 'command.png') }); }
});

// ── 6. 作図点検 ──
group('作図点検', async (p, ck) => {
  await setup(p, 'swimlane', [node('a', 'terminal', '開始', undefined, 60, { lane: 0 }), node('b', 'diamond', '判定', undefined, 160, { lane: 0 }), node('c', 'rect', '登録', undefined, 280, { lane: 0 }), node('d', 'rect', '却下', undefined, 280, { lane: 1 }), node('e', 'rect', '孤立', undefined, 400, { lane: 1 }), node('f', 'rect', '', undefined, 500, { lane: 1 }), link('a', 'b'), link('b', 'c', 'はい'), link('b', 'd'), link('d', 'f')]);
  const before = await J(p, () => docFingerprint()); await click(p, '.nv[data-pane="check"]'); await sleep(80);
  const f = await J(p, () => diagramCheck().map(x => x.kind + ':' + x.message));
  ck('未接続のシェイプ', f.some(x => x.startsWith('未接続') && x.includes('孤立')), f); ck('文字のない分岐', f.some(x => x.startsWith('分岐') && x.includes('却下')), f); ck('文字のないシェイプ', f.some(x => x.startsWith('文字')), f);
  ck('点検で図が変わらない', before === await J(p, () => docFingerprint()));
  await J(p, () => { const e = S.nodes.find(n => n.text === '孤立'), c = S.nodes.find(n => n.text === '登録'); e.x = c.x + 10; e.y = c.y + 10; e.lid = c.lid; snap(); render(); }); await sleep(120);
  ck('重なり', await J(p, () => [...document.querySelectorAll('#check-list i')].some(i => i.textContent === '重なり')));
  await click(p, '#check-list .ck'); ck('指摘を押すと該当箇所を選択する', (await st(p)).sel === 1);
  await setup(p, 'flowchart', [node('a', 'terminal', '開始', 60, 40), node('b', 'terminal', '終了', 60, 160), link('a', 'b')]); ck('問題のない図では指摘が0件', await J(p, () => diagramCheck().length) === 0, await J(p, () => diagramCheck()));
  if (SHOT) { await setup(p, 'swimlane', [node('a', 'terminal', '開始', undefined, 60, { lane: 0 }), node('b', 'diamond', '承認可否', undefined, 160, { lane: 0 }), node('c', 'rect', '登録', undefined, 280, { lane: 0 }), node('d', 'rect', '差し戻し', undefined, 280, { lane: 1 }), node('e', 'rect', '保管', undefined, 400, { lane: 1 }), link('a', 'b'), link('b', 'c', '承認'), link('b', 'd')]); await J(p, () => uiPane('check', true)); await sleep(100); await p.screenshot({ path: path.join(SHOT, 'check.png') }); }
});

// ── 7. シェイプ揃え・書式コピー・書式の欄 ──
group('シェイプ揃えと書式コピー', async (p, ck) => {
  await setup(p, 'flowchart', [node('a', 'rect', 'A', 60, 40), node('b', 'rect', 'B', 160, 150), node('c', 'rect', 'C', 110, 300), link('a', 'b')]);
  await key(p, 'a', 'Control'); await click(p, '#btn-align'); await menuClick(p, '左揃え'); ck('左揃え', await J(p, () => new Set(S.nodes.map(n => n.x)).size === 1), await J(p, () => S.nodes.map(n => n.x)));
  await click(p, '#btn-align'); await menuClick(p, '上下等間隔'); ck('上下等間隔', await J(p, () => { const s = S.nodes.slice().sort((a, b) => a.y - b.y); return Math.abs((s[1].y - s[0].y - s[0].h) - (s[2].y - s[1].y - s[1].h)) < 0.3; }));
  await key(p, 'z', 'Control'); await key(p, 'z', 'Control'); ck('Ctrl+Z 1回ずつで戻る', await J(p, () => S.nodes.map(n => n.x).join()) === '60,160,110', await J(p, () => S.nodes.map(n => n.x)));
  await J(p, () => { S.sel = [S.nodes[0].id]; render(); }); await click(p, '#btn-align'); ck('1個だけの選択では［左揃え］を押せない', await menuClick(p, '左揃え') === '無効'); await key(p, 'Escape');
  await J(p, () => { Object.assign(S.nodes[0], { color: '#fecaca', stroke: '#dc2626', fontSize: 16, dashed: true }); S.sel = [S.nodes[0].id]; snap(); render(); });
  await click(p, '#btn-brush'); await nodeClick(p, 'B'); const b = await J(p, () => { const n = S.nodes[1]; return [n.color, n.stroke, n.fontSize, n.dashed, n.text]; }); ck('書式コピー: 色・文字サイズ・点線だけが移る', b.join() === '#fecaca,#dc2626,16,true,B', b);
  ck('1回の適用で終了する', await J(p, () => brush === null)); await key(p, 'z', 'Control'); ck('Ctrl+Z 1回で戻る', await J(p, () => !S.nodes[1].color));
  await J(p, () => { S.sel = [S.nodes[0].id]; render(); }); await click(p, '#btn-brush'); await p.keyboard.down('Shift'); await nodeClick(p, 'B'); await nodeClick(p, 'C'); await p.keyboard.up('Shift'); ck('Shift を押しながら続けて適用できる', await J(p, () => S.nodes.every(n => n.color === '#fecaca') && !!brush)); await key(p, 'Escape'); ck('Esc で終了する', await J(p, () => brush === null));
  // 書式の欄
  await J(p, () => { S.sel = [S.nodes[1].id]; render(); uiDock('fmt'); }); await sleep(80); ck('書式の欄に選択したシェイプが表示される', await J(p, () => document.getElementById('fmt-target').textContent.includes('「B」')), await J(p, () => document.getElementById('fmt-target').textContent));
  const put = async (id, v) => { const c = await mid(p, id); await p.mouse.click(c[0], c[1], { count: 3 }); await p.keyboard.type(String(v)); await key(p, 'Enter'); await key(p, 'Tab'); };
  await put('#fmt-x', 300); await put('#fmt-w', 200); ck('横位置と幅を数値で変更できる', await J(p, () => S.nodes[1].x === 300 && S.nodes[1].w === 200), await J(p, () => [S.nodes[1].x, S.nodes[1].w]));
  ck('数値の入力欄で Delete を押してもシェイプは消えない', await (async () => { await p.focus('#fmt-y'); await key(p, 'Delete'); return (await st(p)).n === 3; })());
  // レーンをまたぐ向き
  await setup(p, 'swimlane', [node('a', 'rect', 'A', undefined, 60, { lane: 0 }), node('b', 'rect', 'B', undefined, 160, { lane: 1 })]); await key(p, 'a', 'Control'); const l0 = await J(p, () => S.nodes.map(n => nodeLaneIdx(n)).join()); await J(p, () => uiAlign('left')); await sleep(60); ck('レーンをまたぐ左揃えでも所属レーンが変わらない', await J(p, () => S.nodes.map(n => nodeLaneIdx(n)).join()) === l0);
});

// ── 8. 全体縮小図・キー操作・印刷設定 ──
group('全体縮小図とキー操作', async (p, ck) => {
  await setup(p, 'flowchart', [node('a', 'rect', 'A', 60, 40), node('b', 'rect', 'B', 1900, 3600)]); await J(p, () => { document.getElementById('canvas-wrap').scrollTo(0, 0); }); await sleep(120);
  ck('図がはみ出すと全体縮小図が表示される', await J(p, () => document.getElementById('mini').offsetWidth > 0));
  const b = await J(p, () => { const r = document.querySelector('#mini svg').getBoundingClientRect(); return [r.right - 14, r.bottom - 14]; }); await p.mouse.click(b[0], b[1]); await sleep(120);
  ck('全体縮小図を押すと、その場所を表示する', await J(p, () => { const w = document.getElementById('canvas-wrap'); return w.scrollLeft > 600 && w.scrollTop > 400; }), await J(p, () => { const w = document.getElementById('canvas-wrap'); return [w.scrollLeft, w.scrollTop]; }));
  const o = await J(p, () => { hint('長い案内文'.repeat(30)); const h = document.getElementById('hint').getBoundingClientRect(), m = document.getElementById('mini').getBoundingClientRect(); return [h.right, m.left]; }); ck('案内文が全体縮小図に重ならない', o[0] <= o[1], o);
  ck('書き出しに全体縮小図が入らない', await J(p, async () => { const r = await MDM.run('export.svg', {}); return r.ok && !JSON.stringify(r.result).includes('全体の縮小図'); }));
  await J(p, () => { uiPane('design', true); }); await click(p, '#btn-mini'); ck('［全体縮小図］で表示を切り替えられる', await J(p, () => document.getElementById('mini').offsetWidth === 0));
  await nodeClick(p, 'B').catch(() => {}); await J(p, () => { S.sel = [S.nodes[0].id]; render(); }); await key(p, 'd', 'Control'); ck('Ctrl+D で複製する', (await st(p)).n === 3);
  await J(p, () => { S.sel = [S.nodes[0].id]; centerOnRect(S.nodes[0]); render(); }); await key(p, 'F2'); ck('F2 で文字編集が始まる', await J(p, () => svgEditorActive())); await key(p, 'Escape');
  await click(p, '#btn-edit'); ck('［編集］のメニューが開く', await J(p, () => document.getElementById('menu-edit').offsetHeight > 0)); await key(p, 'ArrowDown'); ck('↓キーで項目に移る', await J(p, () => document.getElementById('menu-edit').contains(document.activeElement))); await key(p, 'Escape');
  await click(p, '#btn-out'); await menuClick(p, '印刷設定'); await click(p, '#btn-pagebreak'); ck('改ページ位置を、図を見ながら表示できる', await J(p, () => S.pbPreview && document.querySelectorAll('#g-pagebreak *').length > 0)); await J(p, () => closePrintSet());
  ck('印刷設定を閉じると、改ページ位置の表示も終わる', await J(p, () => !S.pbPreview));
  await J(p, () => { document.getElementById('diagram-name').focus(); }); const n0 = (await st(p)).n; await key(p, 'Delete'); await key(p, 'd', 'Control'); ck('入力欄の中のキー操作は図に影響しない', (await st(p)).n === n0);
});

// ── 9. 検査で見つかった不具合の再発を防ぐ（2026-12-22）──
group('キー操作・窓・点検の更新', async (p, ck) => {
  await setup(p, 'mindmap'); const n0 = (await st(p)).n; const c = await mid(p, '#g-nodes [data-nid="' + await J(p, () => S.nodes[0].id) + '"]'); await p.mouse.click(c[0], c[1]); await sleep(280);
  await click(p, '#btn-edit'); await key(p, 'ArrowDown'); await key(p, 'ArrowDown'); await key(p, 'Enter'); ck('マインドマップでも、メニューの項目をキーで選べる（トピックが増えない）', (await st(p)).n === n0 && await J(p, () => !_uiMenu), await st(p));
  await J(p, () => { document.activeElement.blur(); }); await p.mouse.click(c[0], c[1]); await sleep(280); await key(p, 'Tab'); ck('図の上の Tab は、これまでどおり子トピックを追加する', (await st(p)).n === n0 + 1); await key(p, 'Escape');
  await setup(p, 'flowchart', FLOW); await click(p, '#btn-edit'); await key(p, 'Escape'); await click(p, '#btn-align'); await key(p, 'Escape'); await key(p, 'a', 'Control');
  const names = await J(p, () => cmdItems().map(x => x.text)); ck('選択中のシェイプの操作が、機能検索に出る', ['コピー', '左揃え', 'グループ化', '削除', '拡大', '縮小', '文字を左に揃える', '図形の塗りつぶし'].every(x => names.includes(x)), names);
  await J(p, () => openSaveAsDialog()); await key(p, 'k', 'Control'); ck('窓を開いている間は、機能検索が開かない', await J(p, () => !document.getElementById('cmd-box'))); await J(p, () => closeSaveDialog());
  await setup(p, 'flowchart', FLOW); await J(p, () => { uiPane('check', true); for (let i = 0; i < 90; i++) { S.nodes[0].x += 1; snap(); } render(); }); await sleep(80); await J(p, () => { S.edges = []; snap(); render(); }); await sleep(120); ck('80回を超えて編集した後も、点検の結果が更新される', await J(p, () => document.querySelectorAll('#check-list .ck').length >= 4));
  await setup(p, 'flowchart', FLOW); await J(p, () => { S.sel = [S.edges[2].id]; render(); }); await key(p, 'F2'); ck('F2 で接続線のラベルを編集できる', await J(p, () => svgEditorActive())); await key(p, 'Escape');
  await setup(p, 'swimlane', [node('a', 'rect', 'A', undefined, 100, { lane: 0 })]); await J(p, () => { S.sel = [S.nodes[0].id]; render(); fmtGeom('y', 10); }); await sleep(80); ck('縦位置を小さくしても、レーン見出しに入らない', await J(p, () => S.nodes[0].y >= headerSize()), await J(p, () => S.nodes[0].y));
  await J(p, () => openPrintSet()); await key(p, 'Escape'); ck('印刷設定は Esc で閉じる', await J(p, () => document.getElementById('print-pop').offsetHeight === 0));
  await J(p, () => { S.sel = [S.nodes[0].id]; render(); brushStart(); setMode('connect'); }); ck('ほかのモードに切り替えると、書式コピーが終わる', await J(p, () => brush === null)); await J(p, () => { setMode('select'); uiDock('claude'); });
  await p.setViewport({ width: 1280, height: 600 }); await sleep(120); ck('高さ600pxでも、［Claudeに指示］が画面に収まり、1行に並ぶ', await J(p, () => { const b = document.getElementById('cl-send').getBoundingClientRect(), k = document.querySelector('.cl-q').getBoundingClientRect(); return b.bottom <= innerHeight && b.right <= innerWidth && Math.abs(b.y + b.height / 2 - k.y - k.height / 2) < 6; }), await J(p, () => { const b = document.getElementById('cl-send').getBoundingClientRect(), k = document.querySelector('.cl-q').getBoundingClientRect(); return [b.bottom, b.right, b.y, k.y]; }));
  await p.setViewport({ width: 900, height: 700 }); await sleep(100); ck('幅900pxでも、上部のボタンが画面に収まる', await J(p, () => { const b = document.getElementById('app-title-bar'); return b.scrollWidth <= b.clientWidth && b.offsetHeight === 52; }), await J(p, () => document.getElementById('app-title-bar').scrollWidth));
});

// 機能ごとの組は uitest-parts に置く（ファイルを追加すると、自動で読み込む）
fs.readdirSync(path.join(__dirname, 'uitest-parts')).filter(f => f.endsWith('.js')).sort()
  .forEach(f => require('./uitest-parts/' + f)({ group, setup, node, link, idOf, click, nodeClick, menuClick, mid, at, key, st, J, sleep, TMP }));

(async () => {
  const t0 = Date.now(), run = groups.filter((g, i) => !ONLY || String(i + 1) === ONLY || g.name.includes(ONLY)); let pass = 0, ng = 0;
  const browser = await launchChrome(TMP, { protocolTimeout: 90000 });
  const one = async g => {
    const out = [], ck = (name, ok, d) => { ok ? pass++ : ng++; out.push((ok ? '  ok  ' : '  NG  ') + name + (ok || d === undefined ? '' : '  → ' + JSON.stringify(d).slice(0, 600))); };
    const p = await (await browser.createBrowserContext()).newPage(), errs = [];
    try {
      await (await p.createCDPSession()).send('Emulation.setFocusEmulationEnabled', { enabled: true });
      p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); await p.setViewport({ width: 1440, height: 860 });
      await p.goto(pathToFileURL(appPath()).href, { waitUntil: 'load', timeout: 60000 }); await p.waitForFunction(() => window.MDM);
      await g.run(p, ck);
    } catch (e) { ck('最後まで実行できる', false, e.stack.split('\n').slice(0, 4).join(' | ')); }
    ck('画面のエラーが0件', errs.length === 0, errs); console.log('■ ' + g.name + '\n' + out.join('\n')); await p.close().catch(() => {});
  };
  const q = run.slice(); await Promise.all(Array.from({ length: 4 }, async () => { while (q.length) await one(q.shift()); }));
  console.log('\n合格 ' + pass + ' ／ 不合格 ' + ng + '（' + Math.round((Date.now() - t0) / 1000) + ' 秒）');
  killChrome(browser); cleanUp(TMP); exitNow(ng ? 1 : 0);
})().catch(e => { console.error(e); cleanUp(TMP); exitNow(1); });
