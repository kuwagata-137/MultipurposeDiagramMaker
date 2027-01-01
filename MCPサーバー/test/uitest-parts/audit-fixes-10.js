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
    const hit = plans.filter(q => /図の(左|上)の余白だけのページができるため/.test(q.note));
    ck('先頭が余白だけになる指定では、倍率を下げた理由（図の左・上の余白だけのページができるため）を案内に出す', hit.length > 0 && hit.every(q => /^縦.×横.ページの指定に対して、倍率を\d+%にしました（\d+%では、図の(左|上)の余白だけのページができるため。実際は縦\d+×横\d+ページ）$/.test(q.note)), plans.map(q => q.k + ' ' + q.scale + '% ' + q.rows + 'x' + q.cols + ' ' + q.note.slice(-30)));
    ck('指定したページ数を超えない', plans.every(q => { const [t, w] = q.k.split(':')[1].split('x'); return (t === '-' || q.rows <= +t) && (w === '-' || q.cols <= +w); }));
    // 分けられる図（先頭にも最後にも中身がある）は変わらない
    await setup(p, 'flowchart', [node('a', 'rect', '申請', 100, 120), node('b', 'rect', '承認', 100, 1400), link('a', 'b')]);
    const q = await J(p, () => { S.printPaper = 'A4'; S.printOrient = 'portrait'; S.printFitTall = 2; S.printFitWide = null; syncPrintPaperUI(); const q = printPagePlan(100); const r = { scale: q.scale, pages: q.pages, note: q.fitNote, head: printPlanHeadEmpty(q) }; S.printFitTall = null; syncPrintPaperUI(); return r; });
    ck('分けられる図（先頭の行にも中身がある図）の倍率・ページ数・案内は変わらない', q.scale === 43 && q.pages === 2 && q.head === false && /^縦2×横－ページに合わせて倍/.test(q.note), q);
  });
};
