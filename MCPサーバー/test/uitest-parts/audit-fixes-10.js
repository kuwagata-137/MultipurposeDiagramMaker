// 全体監査（v9.2.6）の指摘の修正（v9.2.7）の画面の試験の続き（検査の差し戻し＝第 6 回）。uitest.js から読み込む
//   D-2 保存する写しの画面の部品（10 図種・全部の窓と欄を開いて閉じた後）・D-6 修復の知らせと、直接開いた時の修復・
//   C-1 先頭の行・列が余白だけのページ・C-3 ラジオボタンと Tab で確定した後の Ctrl+Z・C-10 作業時間の上限の知らせ・
//   B-7 レーン名の欄のドラッグとダブルクリック・A-7 置けない理由の案内・B-1／E-3 工程表とマインドマップのドラッグ中の Esc・
//   A-2 帯のレーンの選択欄を閉じた後の案内
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { pathToFileURL } = require('url');

module.exports = function registerAuditFixGroups10({ group, setup, node, link, idOf, mid, at, key, st, J, sleep }) {
  const press = async (p, sel, o) => { const c = await mid(p, sel); if (!c) throw new Error('見つかりません: ' + sel); await p.mouse.click(c[0], c[1], o); await sleep(200); };
  const tap = async (p, text) => { const c = await at(p, text); if (!c) throw new Error('シェイプがありません: ' + text); await p.mouse.click(c[0], c[1]); await sleep(300); };
  const hintOf = p => J(p, () => { const h = document.getElementById('hint'); return h.style.display === 'none' ? '' : h.textContent; });
  const openFile = async (p, f, fn) => { const q = await p.browser().newPage(); const errs = []; q.on('pageerror', e => errs.push(String(e.message || e)));
    try { await q.goto(pathToFileURL(f).href); await q.waitForFunction(() => window.MDM && typeof S === 'object' && S.hist && S.hist.length > 0, { timeout: 20000 }); await sleep(600); const r = await q.evaluate(fn); r.errs = errs; return r; } finally { await q.close(); } };
  const TYPES = ['swimlane', 'flowchart', 'bpmn', 'er', 'uml', 'orgchart', 'statechart', 'sequence', 'gantt', 'mindmap'];

  // ── D-2: 保存する写しに、前の図の文字が残らない（10 図種） ──
  // 図の全部の文字に目印（QZX＋番号）を付け、全部の窓と欄を開いて閉じ、別の図種の図を新しく作って保存する。保存ファイルの全文に目印が無いことを確かめる
  group('監査の修正10: 保存する写しの画面の部品', async (p, ck) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdm-audit10-'));
    // 図を作る: 図種の一覧のシェイプを置き、文字（日本語の値）の全部に目印を付けて、保存と同じ形で読み直す（一覧・欄も作り直される）
    const build = (p, type, mark) => J(p, async (type, mark) => {
      hideNewModal(); const r = await MDM.run('doc.new', { type, name: mark + '図', force: true }); if (!r.ok) throw new Error(r.error);
      if (type === 'gantt') { seedSampleGantt(); render(); } else { let i = 0; for (const t of DIAGRAM_TYPES[type].palette.slice(0, 6)) { const lane = S.lanes[i % Math.max(1, S.lanes.length)];
        await MDM.run('ops.apply', { ops: [Object.assign({ op: 'node.add', type: t, text: '工程' + i, x: 80 + (i % 3) * 240, y: 140 + Math.floor(i / 3) * 200 }, lane ? { lane: lane.id } : {})] }); i++; } }
      const ns = S.nodes.filter(n => !/group|lifeline|activation|crosslane/.test(n.type)); for (let i = 0; i + 1 < ns.length && i < 3; i++) await MDM.run('ops.apply', { ops: [{ op: 'edge.add', from: ns[i].id, to: ns[i + 1].id, label: '線' + i }] });
      if (type === 'mindmap') S.mindReserve = [{ id: uid(), text: '置き場の話', type: 'mind_topic' }, { id: uid(), text: '置き場の対策', type: 'mind_action' }];
      S.nodes.forEach((n, i) => { if ('note' in n || /note|_desc|detail/.test(n.type)) n.note = '説明の文' + i; if (i < 3) n.info = { who: '担当の人' + i, time: 10, memo: '工程情報の文' + i }; if (type === 'orgchart') n.dept = '部門の名' + i; if (type === 'mindmap') n.task = { who: '対策の担当' + i, due: '2027-03-01' }; });
      if (type === 'gantt') { const h = S.gantt.header; h.title = '見出しの工事名'; (h.rows || []).forEach((r, i) => { r.value = '見出しの値' + i; }); (h.stamps || h.approvals || []).forEach((a, i) => { if (a && typeof a === 'object') { a.name = '承認の氏名' + i; } }); }
      let k = 0; const walk = v => { if (Array.isArray(v)) v.forEach((x, i) => { if (typeof x === 'string') { if (/[^\x00-\x7f]/.test(x)) v[i] = mark + x; } else walk(x); });
        else if (v && typeof v === 'object') for (const key of Object.keys(v)) { const x = v[key]; if (typeof x === 'string') { if (/[^\x00-\x7f]/.test(x) && !/^(type|id|lid|from|to|unit|scale)$/.test(key)) { v[key] = mark + x; k++; } } else walk(x); } };
      walk(S.nodes); walk(S.lanes); walk(S.edges); walk(S.gantt); walk(S.mindReserve || []);
      const html = buildSaveHtml(mark + '図').html; await MDM.run('doc.new', { type: type === 'flowchart' ? 'swimlane' : 'flowchart', name: '空の図', force: true }); importStateFromHtml(html, true); S.sel = []; render(); markSaved();
      return { html, marked: k, n: S.nodes.length, type: S.diagramType };
    }, type, mark);
    // 全部の窓と欄を開いて閉じる（開けない図種の窓は、何もしない）。入力欄には目印を入れる
    const OPEN = [
      ...['backup', 'check', 'compare', 'design', 'file', 'gantt', 'help', 'lane', 'mind', 'outline', 'progress', 'route', 'uml', 'shape'].map(k => 'uiPane("' + k + '")'),
      'S.sel=S.nodes.slice(0,2).map(n=>n.id);render();uiDock("fmt")', 'uiDock("info")', 'uiDock("task")', 'uiDock("reserve")', 'uiDock("claude")', 'sheetOpen("org")', 'sheetOpen("steps")',
      'MDM.run("doc.check",{})', 'openSearch();document.getElementById("search-input").value=MARK;document.getElementById("search-input").dispatchEvent(new Event("input",{bubbles:true}))',
      'openText2Diagram();document.getElementById("t2d-input").value=MARK+"の文"', 'openCommand();document.activeElement.value=MARK', 'openManual()', 'openMindTextExport()', 'mindTaskPlanOpen()',
      'openGanttEditor(S.nodes.find(n=>n.type==="gantt_task").id)', 'openGanttHeadEditor()', 'openOrgEditor(S.nodes.find(n=>n.type==="org_node").id,{r:0,c:0})', 'ganttEditName(S.nodes.find(n=>n.type==="gantt_task").id)',
      'openPrintSet()', 'openSaveAsDialog()', 'showStart()', 'S.sel=[S.nodes[0].id];render();uiDock("info")', 'uiMenu("menu-edit",document.getElementById("btn-edit"))', 'hint(MARK+"の案内");toast(MARK+"の知らせ")',
      'const i=document.getElementById("mind-reserve-input")||document.querySelector("#right-sidebar input,#right-sidebar textarea");if(i)i.value=MARK+"入力中"', 'const c=document.querySelector("#claude-panel textarea");if(c)c.value=MARK+"指示"',
    ];
    const openAll = async (p, mark) => { let opened = 0;
      for (const code of OPEN) { const ok = await J(p, async (code, mark) => { window.MARK = mark; try { await (0, eval)('(async()=>{' + code + '})()'); return 1; } catch (e) { return 0; } }, code, mark); opened += ok; await sleep(120);
        await key(p, 'Escape'); await sleep(60); await key(p, 'Escape'); await sleep(60);
        await J(p, () => { for (const f of ['closeGanttModal', 'closeOrgModal', 'closeSearch', 'closeText2Diagram', 'showEnd', 'hideNewModal']) { try { window[f] && window[f](); } catch (e) {} } try { closeGanttHeadEditor(false); } catch (e) {} document.querySelectorAll('.ui-dyn').forEach(x => { const b = [...x.querySelectorAll('button')].find(b => /^(キャンセル|閉じる)$/.test(b.textContent.trim())); if (b) b.click(); }); }); await sleep(40); }
      return opened; };
    // 保存ファイルの画面の部品（スクリプトと図を描いた SVG を除く）が、アプリ本体の画面の部品と同じか
    const sameAsApp = (p, html) => J(p, (html, src) => { const D = h => new DOMParser().parseFromString(h, 'text/html');
      const norm = d => [...d.body.children].filter(e => e.tagName !== 'SCRIPT').map(e => { e.querySelectorAll('svg[id]').forEach(s => { s.innerHTML = ''; [...s.attributes].forEach(a => { if (a.name !== 'id') s.removeAttribute(a.name); }); }); return e.outerHTML; });
      const a = norm(D(html)), b = norm(D(src)); const bad = []; for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) { let k = 0; while (a[i] && b[i] && a[i][k] === b[i][k]) k++; bad.push([(b[i] || a[i] || '').slice(0, 40), (a[i] || '').slice(Math.max(0, k - 60), k + 100), (b[i] || '').slice(Math.max(0, k - 60), k + 100)]); }
      return { ok: !bad.length && a.length > 5, n: a.length, bad: bad.slice(0, 2) }; }, html, fs.readFileSync(process.env.MDM_APP_PATH || require('../../lib/app').appPath(), 'utf8'));
    const snapOf = () => ({ data: JSON.stringify([S.diagramType, S.orientation, S.nodes, S.lanes, S.edges, S.gantt, S.mindReserve]), draw: (() => { const m = {}; document.getElementById('diagram-svg').querySelectorAll('*').forEach(e => { const g = e.closest('g[id]'), k = g ? g.id : '-'; m[k] = (m[k] || 0) + 1; }); delete m['g-mark']; return Object.keys(m).sort().map(k => k + m[k]).join(' '); })(),   // g-mark＝作図点検の囲み（図ではない）
      lanes: document.querySelectorAll('#lane-list .lname').length, rows: S.diagramType === 'gantt' ? document.querySelectorAll('#gantt-row-list .lr').length : 0, reserve: S.diagramType === 'mindmap' ? (document.getElementById('mind-reserve-list') || { children: [] }).children.length : 0, pal: document.getElementById('palette').children.length, dirty: isDirty() });
    const leaks = [], pristine = [], direct = [], imported = [], counts = [];
    for (let i = 0; i < TYPES.length; i++) { const type = TYPES[i], mark = 'QZX' + i, next = TYPES[(i + 1) % TYPES.length];
      const b = await build(p, type, mark); await sleep(150); const base = await J(p, snapOf);
      const opened = await openAll(p, mark); counts.push(type + ':' + b.marked + '/' + opened);
      const inUi = await J(p, m => { const c = document.documentElement.cloneNode(true); c.querySelectorAll('script,svg[id]').forEach(x => x.remove()); return c.outerHTML.includes(m) || [...document.querySelectorAll('input,textarea')].some(x => String(x.value).includes(m)); }, mark);
      if (!inUi || b.marked < 5 || b.type !== type) leaks.push(type + ': 目印が画面に出ていない（試験の前提）' + JSON.stringify([inUi, b.marked, b.type]));
      // 別の図種を新しく作って保存
      const html = await J(p, async next => { const r = await MDM.run('doc.new', { type: next, name: 'つぎの図', force: true }); if (!r.ok) throw new Error(r.error); return buildSaveHtml('つぎの図').html; }, next);
      const hit = html.indexOf(mark); if (hit >= 0) leaks.push(type + '→' + next + ': ' + ((html.slice(Math.max(0, hit - 3000), hit).match(/ id="[\w-]+"/g) || []).pop() || '') + ' ' + html.slice(Math.max(0, hit - 60), hit + 40));
      const eq = await sameAsApp(p, html); if (!eq.ok) pristine.push([type + '→' + next, eq]);
      // 保存したファイルを直接開く／［ファイルを開く］と同じ読み込み
      const f = path.join(dir, type + '.html'); fs.writeFileSync(f, b.html); const o = await openFile(p, f, snapOf);
      if (!(o.data === base.data && o.draw === base.draw && o.lanes === base.lanes && o.rows === base.rows && o.reserve === base.reserve && o.pal === base.pal && o.pal > 0 && o.dirty === false && !o.errs.length)) direct.push([type, ['draw', 'lanes', 'rows', 'reserve', 'pal', 'dirty'].map(k => k + ' ' + o[k] + '/' + base[k]).join(' '), o.data === base.data, o.errs]);
      const m = await J(p, (h, fn) => { importStateFromHtml(h, true); S.sel = []; render(); return (0, eval)('(' + fn + ')')(); }, b.html, String(snapOf));
      if (!(m.data === base.data && m.draw === base.draw && m.lanes === base.lanes && m.rows === base.rows && m.reserve === base.reserve && m.pal === base.pal && m.dirty === false)) imported.push([type, ['draw', 'lanes', 'rows', 'reserve', 'pal', 'dirty'].map(k => k + ' ' + m[k] + '/' + base[k]).join(' '), m.data === base.data]);
    }
    ck('10 図種とも、全部の窓と欄を開いて閉じた後に別の図種の図を新しく作って保存しても、保存ファイルの全文に前の図の文字が無い', leaks.length === 0, leaks.concat(counts));
    ck('保存ファイルの画面の部品（一覧・窓・入力欄）は、アプリ本体を開いた時の中身と同じ（図を描いた SVG を除く）', pristine.length === 0, pristine[0]);
    ck('10 図種とも、保存したファイルを直接開くと、保存前と同じ図・一覧になる（未保存にならない・エラーなし）', direct.length === 0, direct);
    ck('10 図種とも、保存したファイルを［ファイルを開く］と同じ読み込みで開くと、保存前と同じ図・一覧になる', imported.length === 0, imported);
    // 検査で見つかった 4 経路を、名前で確かめる
    await J(p, async () => { await MDM.run('doc.new', { type: 'mindmap', name: '置き場', force: true }); S.mindReserve = [{ id: uid(), text: '内示前の人事の話', type: 'mind_topic' }]; renderMindReserve(); uiDock('reserve'); });
    let h = await J(p, async () => { await MDM.run('doc.new', { type: 'flowchart', name: '別', force: true }); return buildSaveHtml('別').html; });
    ck('マインドマップのリザーブの一覧の文字は、別の図の保存ファイルに入らない', !h.includes('内示前の人事の話'));
    h = await J(p, async () => { await MDM.run('doc.new', { type: 'gantt', name: '工程', force: true }); seedSampleGantt(); S.gantt.header.title = '極秘の工事名'; const t = S.nodes.find(n => n.type === 'gantt_task'); t.text = '極秘のタスク名'; render();
      openGanttHeadEditor(); closeGanttHeadEditor(false); openGanttEditor(t.id); closeGanttModal(); await MDM.run('doc.new', { type: 'flowchart', name: '別', force: true }); return buildSaveHtml('別').html; });
    ck('工程表の「見出しの編集」「タスクの編集」の窓を開いて閉じた後の中身は、別の図の保存ファイルに入らない', !h.includes('極秘の工事名') && !h.includes('極秘のタスク名'));
    h = await J(p, async () => { await MDM.run('doc.new', { type: 'orgchart', name: '組織', force: true }); await MDM.run('ops.apply', { ops: [{ op: 'node.add', type: 'org_node', text: '内定者の氏名', x: 300, y: 300 }] }); const n = S.nodes.find(n => n.text === '内定者の氏名' || JSON.stringify(n).includes('内定者の氏名'));
      openOrgEditor(n.id, { r: 0, c: 0 }); closeOrgModal(); await MDM.run('doc.new', { type: 'flowchart', name: '別', force: true }); return buildSaveHtml('別').html; });
    ck('樹状図の「ノードの編集」の窓を開いて閉じた後の中身は、別の図の保存ファイルに入らない', !h.includes('内定者の氏名'));
    ck('保存の後も、今の画面はそのまま使える（一覧・パレットは消えない）', await J(p, async () => { await MDM.run('doc.new', { type: 'swimlane', name: '続き', force: true }); uiPane('lane'); buildSaveHtml('続き'); return document.querySelectorAll('#lane-list .lname').length === S.lanes.length && document.getElementById('palette').children.length > 0; }));
    await J(p, () => { uiPane('shape'); uiDock(''); });
  });

  // ── D-6: 読み込みの時に直した内容の知らせと、保存したファイルを直接開いた時 ──
  group('監査の修正10: 読み込みで直した内容の知らせ', async (p, ck) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdm-audit10b-'));
    await setup(p, 'flowchart', [node('a', 'rect', '受付', 100, 120), node('b', 'rect', '確認', 100, 260), link('a', 'b')]);
    const good = await J(p, () => buildSaveHtml('直す図').html);
    // 保存したファイルの図のデータに、同じ id のシェイプ 1 個と、行き先のない接続線 1 本を足す（アプリ本体は今の版のまま）
    const TAG = '<script id="swimlane-state">window.__SWIMLANE_STATE__=', i = good.lastIndexOf(TAG), j = good.indexOf(';</scr' + 'ipt>', i), d = JSON.parse(good.slice(i + TAG.length, j));
    d.nodes.push(Object.assign({}, d.nodes[0], { text: '同じidの2つ目', x: 500, y: 400 })); d.edges.push({ id: 'e999', from: 'nope', to: d.nodes[0].id, label: '' });
    const bad = good.slice(0, i) + TAG + JSON.stringify(d).replace(/</g, '\\u003c') + good.slice(j), f = path.join(dir, '重複.html'); fs.writeFileSync(f, bad);
    const MSG = '行き先のない接続線 1 本を取り除きました・同じ id のシェイプ・レーン 1 個に、新しい id を振りました';
    // (a) ［ファイルを開く］: 案内「読み込みました: …」に続けて出る・トーストにも出る
    await setup(p, 'flowchart');
    await J(p, html => { window._fsaOk = 1; window.showOpenFilePicker = async () => [{ name: '重複.html', kind: 'file', getFile: async () => new File([html], '重複.html'), queryPermission: async () => 'granted', requestPermission: async () => 'granted', isSameEntry: async () => false }]; }, bad);
    const viaPicker = await J(p, () => typeof FSA_OK !== 'undefined' && FSA_OK);
    await J(p, async () => { toastHide(); await openImportFile(true); }); await sleep(500);
    let h = await hintOf(p), t = await J(p, () => { const e = document.getElementById('toast'); return e.style.display === 'none' ? '' : e.textContent; });
    const r = await J(p, () => ({ n: S.nodes.length, ids: new Set(S.nodes.map(n => n.id)).size, dang: S.edges.filter(e => !S.nodes.some(n => n.id === e.from) || !S.nodes.some(n => n.id === e.to)).length }));
    ck('［ファイルを開く］で開いた図は、同じ id と行き先のない接続線を直す', r.n === 3 && r.ids === 3 && r.dang === 0, r);
    if (viaPicker) ck('直した内容は、案内「読み込みました: …」に続けて出る（上書きされない）', h.startsWith('読み込みました: 重複.html') && h.endsWith(' ／ ' + MSG), h);
    else ck('直した内容は、読み込みの後の案内に出る', h.includes(MSG), h);
    ck('直した内容は、知らせ（トースト）にも出る', t.includes('読み込んだ図を直しました') && t.includes(MSG), t);
    await sleep(2500); ck('知らせは、2 秒を過ぎても読める（8 秒）', await J(p, () => document.getElementById('toast').style.display !== 'none'));
    // 正しいファイルは、知らせを出さない
    await J(p, html => { window.showOpenFilePicker = async () => [{ name: '正しい.html', kind: 'file', getFile: async () => new File([html], '正しい.html'), queryPermission: async () => 'granted', requestPermission: async () => 'granted', isSameEntry: async () => false }]; }, good);
    await J(p, async () => { toastHide(); await openImportFile(true); }); await sleep(400); h = await hintOf(p);
    ck('正しいファイルを開いた時は、直した内容の知らせを出さない（前の知らせも残らない）', !/取り除きました|振りました/.test(h) && await J(p, () => document.getElementById('toast').style.display === 'none') && await J(p, () => !isDirty()), h);
    // (b) 保存したファイル（今の版のアプリ本体が入っている）を、ブラウザーで直接開く
    const o = await openFile(p, f, () => ({ n: S.nodes.length, ids: new Set(S.nodes.map(n => n.id)).size, dang: S.edges.filter(e => !S.nodes.some(n => n.id === e.from) || !S.nodes.some(n => n.id === e.to)).length, hint: document.getElementById('hint').textContent, toast: document.getElementById('toast').textContent,
      del: (() => { const n = S.nodes.find(n => n.text === '同じidの2つ目'); S.sel = [n.id]; delSel(); return S.nodes.map(n => n.text).join(); })() }));
    ck('同じファイルをブラウザーで直接開いた時も、同じ id と行き先のない接続線を直す', o.n === 3 && o.ids === 3 && o.dang === 0 && !o.errs.length, o);
    ck('直接開いた時も、直した内容を案内と知らせに出す', o.hint === '図を開きました ／ ' + MSG && o.toast.includes(MSG), [o.hint, o.toast]);
    ck('直した後は、2 つ目だけを削除できる（1 つ目は残る）', o.del === '受付,確認', o.del);
    await J(p, () => { toastHide(); markSaved(); });
  });

  // ── C-1 の残り: 先頭の行・列が余白だけのページ ──
  group('監査の修正10: 先頭の行・列が余白だけのページ', async (p, ck) => {
    // 大きなマインドマップ（8 本の枝・各 5 個・その下に 2 個ずつ）
    const lines = ['改善の論点']; for (let a = 0; a < 8; a++) { lines.push('  論点' + a); for (let b = 0; b < 5; b++) { lines.push('    課題' + a + '-' + b); for (let c = 0; c < 2; c++) lines.push('      対策' + a + '-' + b + '-' + c); } }
    await J(p, async t => { hideNewModal(); const r = await MDM.run('import.text', { format: 'outline-mindmap', text: t, force: true }); if (!r.ok) throw new Error(r.error); render(); }, lines.join('\n')); await sleep(400);
    const plans = await J(p, () => { const out = []; for (const o of ['portrait', 'landscape']) for (const [t, w] of [[null, 2], [2, null], [2, 2], [null, 3], [3, null], [1, null], [1, 1]]) { S.printPaper = 'A4'; S.printOrient = o; S.printFitTall = t; S.printFitWide = w; syncPrintPaperUI();
      const q = printPagePlan(100); out.push({ k: o[0] + ':' + (t || '-') + 'x' + (w || '-'), scale: q.scale, rows: q.rows, cols: q.cols.starts.length, head: printPlanHeadEmpty(q), tail: printPlanTailEmpty(q), forced: q.forced + q.cols.forced, note: q.fitNote || '' }); }
      S.printFitTall = S.printFitWide = null; S.printOrient = 'portrait'; syncPrintPaperUI(); return out; });
    ck('大きなマインドマップにページ数を指定した時、先頭の行・列が余白だけ（シェイプ・ラベル・接続線が無い）になる倍率にしない', plans.every(q => q.head === false), plans.filter(q => q.head !== false));
    ck('最後の行・列が余白だけになる倍率にもしない（これまでどおり）・強制分割なし', plans.every(q => q.tail === false && q.forced === 0), plans.filter(q => q.tail !== false || q.forced));
    const hit = plans.filter(q => /余白だけのページができるため/.test(q.note));
    ck('倍率を下げた時は、理由（図の左・上・右・下の余白だけのページができるため）を案内に出す', hit.length > 0 && hit.every(q => /^縦.×横.ページの指定に対して、倍率を\d+%にしました（\d+%では、図の(左|上|右|下)の余白だけのページができるため。実際は縦\d+×横\d+ページ）$/.test(q.note)), plans.map(q => q.k + ' ' + q.scale + '% ' + q.rows + 'x' + q.cols + ' ' + q.note.slice(-30)));
    ck('指定したページ数を超えない', plans.every(q => { const [t, w] = q.k.split(':')[1].split('x'); return (t === '-' || q.rows <= +t) && (w === '-' || q.cols <= +w); }));
    // 分けられる図（先頭にも最後にも中身がある）は変わらない
    await setup(p, 'flowchart', [node('a', 'rect', '申請', 100, 120), node('b', 'rect', '承認', 100, 1400), link('a', 'b')]);
    const q = await J(p, () => { S.printPaper = 'A4'; S.printOrient = 'portrait'; S.printFitTall = 2; S.printFitWide = null; syncPrintPaperUI(); const q = printPagePlan(100); const r = { scale: q.scale, pages: q.pages, note: q.fitNote, head: printPlanHeadEmpty(q) }; S.printFitTall = null; syncPrintPaperUI(); return r; });
    const he = await J(p, () => { const mk = t => ({ blocks: [{ top: 0 }, { top: t }], starts: [0, 1], cols: { blocks: [{ top: 0 }], starts: [0] } }); return [printPlanHeadEmpty(mk(100)), printPlanHeadEmpty(mk(130)), printPlanHeadEmpty({ blocks: [{ top: 0 }], starts: [0], cols: { blocks: [{ top: 0 }, { top: 90 }], starts: [0, 1] } })]; });
    ck('先頭の行・列の判定: 2 つ目の始まりより手前にシェイプ・接続線が無ければ「余白だけ」、あれば中身あり', he[0] === 'y' && he[1] === false && he[2] === 'x', he);
    ck('分けられる図（先頭の行にも中身がある図）の倍率・ページ数・案内は変わらない', q.scale === 43 && q.pages === 2 && q.head === false && /^縦2×横－ページに合わせて倍/.test(q.note), q);
  });

  // ── C-3 の残り: 書式の欄を Tab で確定した後の Ctrl+Z・ラジオボタンの Ctrl+Z ──
  group('監査の修正10: 書式の欄の Tab の後の Ctrl+Z', async (p, ck) => {
    await setup(p, 'flowchart', [node('a', 'rect', '申請', 50, 120), node('b', 'rect', '承認', 50, 260)]); await J(p, () => uiDock('fmt')); await sleep(150);
    const xOf = p => J(p, () => S.nodes.find(n => n.text === '申請').x), val = (p, id) => J(p, id => document.getElementById(id).value, id), focusId = p => J(p, () => document.activeElement && document.activeElement.id);
    await tap(p, '申請'); const hi0 = (await st(p)).hi;
    await press(p, '#fmt-x', { count: 3 }); await key(p, 'a', 'Control'); await p.keyboard.type('60'); await key(p, 'Tab'); await sleep(300);
    ck('試験の前提: Tab で確定して、次の欄（縦位置）へ移る', await xOf(p) === 60 && await focusId(p) === 'fmt-y' && (await st(p)).hi === hi0 + 1, [await xOf(p), await focusId(p)]);
    await key(p, 'z', 'Control'); await sleep(300);
    ck('Tab で確定した後の Ctrl+Z は、図を元に戻す（欄の数字だけが前の値に戻って、図と食い違うことがない）', await xOf(p) === 50 && (await st(p)).hi === hi0 && ['', '50'].includes(await val(p, 'fmt-x')), [await xOf(p), await val(p, 'fmt-x'), (await st(p)).hi]);
    await key(p, 'y', 'Control'); await sleep(300);
    ck('続けて Ctrl+Y で、やり直せる', await xOf(p) === 60 && (await st(p)).hi === hi0 + 1 && ['', '60'].includes(await val(p, 'fmt-x')), [await xOf(p), await val(p, 'fmt-x')]);
    // 入力の途中（欄の数字が図と違う時）は、欄の中の取り消し
    await tap(p, '申請'); await press(p, '#fmt-x', { count: 3 }); await key(p, 'a', 'Control'); await p.keyboard.type('77'); const hi1 = (await st(p)).hi; await key(p, 'z', 'Control'); await sleep(200);
    ck('入力の途中の Ctrl+Z は、これまでどおり欄の中だけに効く（図の履歴は動かない）', (await st(p)).hi === hi1 && await xOf(p) === 60 && await focusId(p) === 'fmt-x', [(await st(p)).hi, hi1, await val(p, 'fmt-x')]);
    await key(p, 'Escape'); await J(p, () => { document.activeElement.blur(); uiSelNow(true); });
    // ラジオボタン（マインドマップのテキスト出力の窓の外に、フォーカスのあるラジオボタンを置いて確かめる）
    await J(p, () => { const r = document.createElement('input'); r.type = 'radio'; r.id = 'qa-radio'; r.className = 'ui-dyn'; r.style.cssText = 'position:fixed;left:400px;top:70px;z-index:99'; document.body.appendChild(r); r.focus(); });
    const hi2 = (await st(p)).hi; await key(p, 'z', 'Control'); await sleep(200); const a = (await st(p)).hi; await key(p, 'y', 'Control'); await sleep(200); const b = (await st(p)).hi;
    ck('ラジオボタンにフォーカスがある時の Ctrl+Z・Ctrl+Y は、図の「元に戻す」「やり直す」になる', a === hi2 - 1 && b === hi2 && await focusId(p) === 'qa-radio', [hi2, a, b]);
    const m0 = await J(p, () => S.mode); await key(p, 'c'); ck('ラジオボタンにフォーカスがある時のほかのキー（c）は、図へ渡さない', await J(p, () => S.mode) === m0);
    await J(p, () => { document.getElementById('qa-radio').remove(); uiDock(''); });
  });

  // ── C-10 の残り: 工程一覧表の作業時間の上限 ──
  group('監査の修正10: 作業時間の上限の知らせ', async (p, ck) => {
    await setup(p, 'swimlane', [node('a', 'rect', '申請', 60, 120), node('b', 'rect', '承認', 60, 260), link('a', 'b')], ['総務課', '経理課']); await J(p, () => openStepSheet()); await sleep(400);
    const cell = () => J(p, () => { const x = document.querySelector('#sheet-body input[data-f="min"]'); if (!x) return null; const r = x.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    const put = async v => { const c = await cell(); await p.mouse.click(c[0], c[1]); await key(p, 'a', 'Control'); await p.keyboard.type(v); await key(p, 'Enter'); await sleep(300);
      return [await J(p, () => { const t = document.getElementById('toast'); return t.style.display === 'none' ? '' : t.textContent; }), await J(p, () => (S.nodes.find(n => n.text === '申請').info || {}).min)]; };
    let r = await put('99999999'); ck('作業時間に大きすぎる値（99999999）を入れた時の知らせに、上限を書く', r[0].includes('作業時間には、0 以上の数値を入力してください（上限は 9,999,999 です）') && r[1] == null, r);
    r = await put('-5'); ck('負の値の知らせは、これまでどおり（上限は書かない）', r[0].includes('作業時間には、0 以上の数値を入力してください') && !r[0].includes('上限') && r[1] == null, r);
    r = await put('9999999'); ck('上限ちょうど（9999999）は受け取る', r[1] === 9999999, r);
    await J(p, () => { toastHide(); uiEl('sheet').style.display = 'none'; });
  });

  // ── B-7 の差し戻し: レーン名の欄のドラッグとダブルクリック ──
  group('監査の修正10: レーン名の欄のドラッグとダブルクリック', async (p, ck) => {
    await setup(p, 'swimlane', [node('a', 'rect', '申請', 60, 120)], ['総務課 経理係', '営業部']); await J(p, () => uiPane('lane', true)); await sleep(200);
    const box = i => J(p, i => { const e = document.querySelectorAll('#lane-list .lname')[i], r = e.getBoundingClientRect(), cs = getComputedStyle(e); const c = document.createElement('canvas').getContext('2d'); c.font = cs.font; const pl = parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
      return { x0: r.left + pl, y: r.top + r.height / 2, w: t => c.measureText(t).width, ws: [...e.value].map((_, k) => c.measureText(e.value.slice(0, k + 1)).width) }; }, i);
    const selOf = i => J(p, i => { const e = document.querySelectorAll('#lane-list .lname')[i]; return { s: e.selectionStart, e: e.selectionEnd, v: e.value, focus: document.activeElement === e }; }, i);
    const blur = () => J(p, () => { document.activeElement && document.activeElement.blur(); });
    // ドラッグして一部を選ぶ（先頭から 2 文字ぶん）
    let b = await box(0); await blur(); await p.mouse.move(b.x0 + 1, b.y); await p.mouse.down(); await p.mouse.move(b.x0 + b.ws[0], b.y, { steps: 4 }); await p.mouse.move(b.x0 + b.ws[1] + 1, b.y, { steps: 4 }); await p.mouse.up(); await sleep(200);
    let s = await selOf(0); ck('フォーカスの無いレーン名の欄をドラッグすると、ドラッグした範囲だけを選ぶ（全部にならない）', s.focus && s.s === 0 && s.e === 2, s);
    // ダブルクリック＝単語の選択
    await blur(); await p.mouse.click(b.x0 + b.ws[0] + 2, b.y, { count: 2 }); await sleep(250); s = await selOf(0);
    ck('フォーカスの無いレーン名の欄のダブルクリックは、単語の選択（全部にならない）', s.focus && s.e - s.s > 0 && s.e - s.s < s.v.length, s);
    // 1 回のクリック（ドラッグなし）で入った時は、全部を選択
    await blur(); await sleep(700); await p.mouse.click(b.x0 + b.ws[1] + 1, b.y); await sleep(250); s = await selOf(0);   // 700ms＝前のダブルクリックの続きに数えさせない
    ck('1 回のクリック（ドラッグなし）で入った時は、名前の全部を選択する', s.focus && s.s === 0 && s.e === s.v.length, s);
    await p.mouse.click(b.x0 + b.ws[1] + 1, b.y); await sleep(700); s = await selOf(0);
    ck('フォーカスがある欄をもう一度押すと、押した位置にカーソルを置ける', s.focus && s.s === s.e, s);
    await blur(); await J(p, () => document.querySelectorAll('#lane-list .lname')[1].focus()); s = await selOf(1);
    ck('キー（Tab）で入った時は、名前の全部を選択する', s.focus && s.s === 0 && s.e === s.v.length, s);
    await blur(); await J(p, () => uiPane('shape'));
  });

  // ── A-7 の残り: 置けない理由の案内が、次の操作の後に残らない ──
  group('監査の修正10: 置けない理由の案内の後', async (p, ck) => {
    await setup(p, 'swimlane', [node('a', 'rect', '申請', 60, 120), node('b', 'rect', '承認', 60, 260)], ['総務課', '経理課']); await sleep(200);
    const OUT = 'シェイプは、レーンの中に置いてください';
    const out = await J(p, () => { const w = document.getElementById('canvas-wrap').getBoundingClientRect(), g = document.getElementById('diagram-svg').getBoundingClientRect(); return [Math.min(w.right - 40, g.right + 120), w.top + 300]; });
    const pal = await mid(p, '#ps-rect');
    await p.mouse.move(pal[0], pal[1]); await p.mouse.down(); await p.mouse.move(pal[0] + 60, pal[1] + 40, { steps: 4 }); await p.mouse.move(out[0], out[1], { steps: 8 }); await p.mouse.up(); await sleep(300);
    ck('試験の前提: パレットからレーンの外へドラッグすると、置けない理由の案内が出る', await hintOf(p) === OUT && (await st(p)).n === 2, await hintOf(p));
    const c = await at(p, '申請'); await p.mouse.click(c[0], c[1]); let h = await hintOf(p);
    ck('その後にシェイプを押すと、押した時に、置けない理由の案内が消える（選択が決まる前から残らない）', h !== OUT && h.length > 0, h);
    await sleep(400); h = await hintOf(p); ck('選択した後は、選択中の案内になる', h !== OUT && h.length > 0 && (await st(p)).sel === 1, h);
    await key(p, 'Escape'); await sleep(150);
    // 配置待ちでレーンの外を押す → 案内 → 図の中の操作で戻る
    await press(p, '#ps-rect'); await p.mouse.click(out[0], out[1]); await sleep(300);
    ck('配置待ちでレーンの外を押した時の案内は、これまでどおり出る', await hintOf(p) === OUT, await hintOf(p));
    await p.mouse.click(out[0], out[1] + 40); await sleep(300); ck('同じようにもう一度押した時も、案内が出る', await hintOf(p) === OUT, await hintOf(p));
    await key(p, 'Escape'); await sleep(200); await J(p, () => { selectAll(); }); await sleep(200); h = await hintOf(p);
    ck('キーの操作（すべて選択）の後にも、置けない理由が残らない', h !== OUT, h);
    await J(p, () => { S.sel = []; render(); });
  });

  // ── B-1・E-3 の残り: 工程表とマインドマップのドラッグ中の Esc ──
  group('監査の修正10: 工程表とマインドマップのドラッグ中の Esc', async (p, ck) => {
    const CANCEL = 'ドラッグをキャンセルしました（掴む前に戻しました）';
    await setup(p, 'gantt'); await J(p, async () => { const d = k => { const t = new Date(S.gantt.startDate + 'T00:00:00'); t.setDate(t.getDate() + k); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
      const r = await MDM.run('ops.apply', { ops: [{ op: 'node.add', type: 'gantt_task', text: '設計', props: { startDate: d(3), endDate: d(6) } }, { op: 'node.add', type: 'gantt_task', text: '製作', props: { startDate: d(8), endDate: d(12) } }, { op: 'node.add', type: 'gantt_milestone', text: '検査', props: { date: d(14) } }] }); if (!r.ok) throw new Error(r.error); S.sel = []; render(); markSaved(); }); await sleep(150);
    const dates = () => J(p, () => JSON.stringify(S.nodes.filter(n => n.type !== 'gantt_summary').map(n => [n.text, n.startDate, n.endDate, n.date])));
    const box = t => J(p, t => { const n = S.nodes.find(x => x.text === t), r = document.querySelector('#g-nodes [data-nid="' + n.id + '"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, t);
    const selNames = () => J(p, () => S.sel.map(i => S.nodes.find(n => n.id === i).text).sort().join());
    const hold = async (c, dx) => { await p.mouse.move(c[0], c[1]); await p.mouse.down(); await p.mouse.move(c[0] + dx / 3, c[1], { steps: 3 }); await p.mouse.move(c[0] + dx, c[1], { steps: 6 }); await sleep(100); };
    const d0 = await dates(), s0 = await st(p);
    // 複数のバー
    let c = await box('設計'); await p.mouse.click(c[0], c[1]); await sleep(300); await key(p, 'a', 'Control'); await sleep(150);
    await hold(c, 130); ck('（準備）複数を選択してドラッグすると、日付が動いている', await dates() !== d0);
    await key(p, 'Escape'); await sleep(150); let h = await hintOf(p);
    ck('工程表の複数のバーのドラッグ中の Esc で、全部が掴む前の日付に戻る', await dates() === d0, await dates());
    ck('選択は掴む前のまま（3 件）・案内は取りやめの文（「3件を動かしました」を出さない）', await selNames() === '検査,製作,設計' && h === CANCEL, [await selNames(), h]);
    await p.mouse.move(c[0] + 200, c[1], { steps: 4 }); ck('Esc の後は、ボタンを離すまでバーが付いてこない', await dates() === d0);
    await p.mouse.up(); await sleep(350); h = await hintOf(p);
    ck('ボタンを離しても動かない・履歴と未保存の状態は変わらない・案内に「動かしました」が出ない', await dates() === d0 && (await st(p)).hi === s0.hi && await J(p, () => !isDirty()) && !/動かしました/.test(h), [h, await st(p)]);
    // 1 本（選択していないバーを掴む）
    await J(p, () => { S.sel = []; render(); }); c = await box('製作'); await hold(c, 120); await key(p, 'Escape'); await sleep(150);
    ck('1 本のバーのドラッグ中の Esc でも、掴む前の日付と選択（選択なし）に戻る', await dates() === d0 && await selNames() === '' && await hintOf(p) === CANCEL, [await selNames(), await hintOf(p)]);
    await p.mouse.up(); await sleep(300);
    c = await box('製作'); await hold(c, 120); await p.mouse.up(); await sleep(400);
    ck('その後のドラッグは、これまでどおり動く', await dates() !== d0 && (await st(p)).hi === s0.hi + 1);
    await key(p, 'z', 'Control'); await sleep(200);
    // マインドマップ
    await J(p, async () => { hideNewModal(); const r = await MDM.run('import.text', { format: 'outline-mindmap', text: '論点\n  課題A\n    対策A1\n  課題B', force: true }); if (!r.ok) throw new Error(r.error); S.sel = []; render(); markSaved(); }); await sleep(400);
    const pos = () => J(p, () => JSON.stringify(S.nodes.map(n => [n.text, Math.round(n.x), Math.round(n.y), n.parent || ''])));
    const p0 = await pos(), m0 = await st(p); c = await at(p, '課題A');
    await p.mouse.move(c[0], c[1]); await p.mouse.down(); await p.mouse.move(c[0] + 40, c[1] + 30, { steps: 4 }); await p.mouse.move(c[0] + 150, c[1] + 120, { steps: 6 }); await sleep(100);
    ck('（準備）マインドマップのドラッグで、トピックと子が動いている', await pos() !== p0);
    await key(p, 'Escape'); await sleep(150);
    ck('マインドマップのドラッグ中の Esc で、掴む前の位置と選択（選択なし）に戻る', await pos() === p0 && (await st(p)).sel === 0 && await hintOf(p) === CANCEL, [await hintOf(p), (await st(p)).sel]);
    await p.mouse.move(c[0] + 200, c[1] + 160, { steps: 4 }); await p.mouse.up(); await sleep(350);
    ck('ボタンを離しても動かない（親も変わらない）・履歴と未保存の状態は変わらない', await pos() === p0 && (await st(p)).hi === m0.hi && await J(p, () => !isDirty()), await st(p));
  });

  // ── A-2 の残り: 帯のレーンの選択欄を閉じた後の案内 ──
  group('監査の修正10: レーンの選択欄を閉じた後の案内', async (p, ck) => {
    await setup(p, 'swimlane', [{ op: 'node.add', ref: 'k', type: 'crosslane', text: '共同作業', fromLane: 0, toLane: 2, props: { mainPos: 160 } }, node('a', 'rect', '申請', 60, 320)]);
    const TARGET = /^接続先のシェイプをクリック/, cs = () => J(p, () => ({ choice: !!document.getElementById('lane-choice'), conn: !!S.conn, hover: !!hoverConn, mode: S.mode, e: S.edges.length }));
    const base = await J(p, () => { setMode('connect'); return modeHint(); });
    await tap(p, '申請'); ck('試験の前提: 接続元を押すと、案内は「接続先のシェイプをクリック…」', TARGET.test(await hintOf(p)), await hintOf(p));
    await tap(p, '共同作業'); ck('試験の前提: 帯を接続先に押すと、レーンの選択欄が出る', (await cs()).choice);
    await key(p, 'Escape'); await sleep(200); let s = await cs(), h = await hintOf(p);
    ck('レーンの選択欄を Esc で閉じた後は、案内が接続モードの最初の案内に戻る（接続元は消えている）', !s.choice && !s.conn && s.e === 0 && !TARGET.test(h) && h === base, [s, h]);
    await tap(p, '申請'); await tap(p, '共同作業'); await press(p, '#lane-choice .lc-cancel'); s = await cs(); h = await hintOf(p);
    ck('［キャンセル］で閉じた後も、同じ', !s.choice && !s.conn && s.e === 0 && h === base, [s, h]);
    await tap(p, '申請'); await tap(p, '共同作業'); await press(p, '#lane-choice button:not(.lc-cancel)'); await sleep(200); s = await cs();
    ck('レーンを選んだ時は、これまでどおり接続する', s.e === 1 && !s.choice, s);
    await J(p, () => setMode('select'));
  });
};
