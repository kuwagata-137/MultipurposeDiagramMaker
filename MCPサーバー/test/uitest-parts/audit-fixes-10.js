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
};
