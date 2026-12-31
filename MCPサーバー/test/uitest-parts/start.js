// 開始画面（v9.2.0）の画面の試験。uitest.js から読み込む。ファイルのハンドルは IndexedDB に入れられる本物を作れないので、読み出しの関数を差し替える
'use strict';

module.exports = function registerStartGroups({ group, setup, node, link, key, click, J, sleep, TMP }) {
  const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
  const FLOW = [node('a', 'rect', '申請', 60, 120), node('b', 'rect', '承認', 60, 260), link('a', 'b')];
  const IDS = ['approval', 'inquiry', 'organization', 'system', 'works'];
  const settle = p => J(p, () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(async () => { await _keepQ; r(); }))));
  const clear = p => J(p, async () => { await _keepQ; await keepTx('readwrite', s => { ['items', 'bodies', 'docs'].forEach(k => s(k).clear()); }); });
  const shown = p => J(p, () => startShown());
  const open = async p => { await J(p, () => uiPane('file', true)); await click(p, '[data-pane="file"] [onclick="showNewModal()"]'); await settle(p); await sleep(150); };
  const gone = p => p.waitForFunction(() => !startShown(), { timeout: 15000 });
  const now = p => J(p, () => ({ type: S.diagramType, name: S_diagramName, n: S.nodes.length, hi: S.hi, dirty: isDirty(), doc: S.docId, file: fileHandle && fileHandle.name, hint: document.getElementById('hint').textContent, title: document.title }));
  // 図を作り、保管まで済ませる。days は何日前に使ったことにするか
  const keep = async (p, type, name, list, days, docId) => {
    await setup(p, type, list); await J(p, async (name, days, docId) => { S_diagramName = name; document.getElementById('diagram-name').value = name; if (docId) S.docId = docId; keepAuto(''); await _keepQ; const id = keepNow.id; await keepTx('readwrite', async s => { const d = await keepAsk(s('docs').get(id)); d.at = Date.now() - days * 864e5; if (docId) d.docId = docId; s('docs').put(d); }); markSaved(); }, name, days, docId || '');
  };
  const cards = p => J(p, () => [...document.querySelectorAll('.nm-docs button')].map(b => b.querySelector('b').textContent + '／' + b.querySelector('span').textContent));
  // 記憶したファイルの差し替え
  const file = (p, name, html, perm = 'granted') => J(p, (name, html, perm) => { window._fhSaved = []; fhLoad = async () => ({ name, getFile: async () => { if (html == null) throw new DOMException('x', 'NotFoundError'); return new File([html], name); }, queryPermission: async () => perm, requestPermission: async () => perm }); fhSave = async (id, h) => { window._fhSaved.push(id + ':' + h.name); }; }, name, html, perm);

  group('開始画面: 表示と新規作成', async (p, ck) => {
    await clear(p); await J(p, () => startDraw()); await sleep(100);
    ck('開いた直後に表示し、図がまだない間は閉じられない', await shown(p) && await J(p, () => document.getElementById('btn-nm-close').style.display === 'none'));
    await key(p, 'Escape'); await p.mouse.click(8, 400); ck('Esc と窓の外のクリックで閉じない', await shown(p));
    ck('保管した図がない時は「最近使用した図」を表示しない', await J(p, () => !document.getElementById('nm-recent').childElementCount && !document.getElementById('new-modal-box').textContent.includes('最近使用した図')));
    ck('新規作成 5 種類とテンプレート 5 種類を表示する', await J(p, () => [...document.querySelectorAll('.dtype-card')].map(b => b.textContent.trim()).join() === 'スイムレーン図,フローチャート,樹状図,ガントチャート,マインドマップ' && [...document.querySelectorAll('.nm-tpls b')].map(b => b.textContent).join() === '申請・承認フロー,問い合わせ対応フロー,部門別組織図,システム導入工程表,工事工程表'));
    await key(p, 'Tab'); ck('Tab で［ファイルを開く］へ移動する', await J(p, () => document.activeElement.textContent === 'ファイルを開く')); await key(p, 'Tab', 'Shift'); ck('Shift+Tab で最後のボタンへ移動する', await J(p, () => document.activeElement.id === 'btn-nm-claude'));
    await key(p, 'Tab'); await key(p, 'Tab'); await key(p, 'Enter'); await settle(p); ck('Enter で図種を選択できる', !await shown(p) && (await now(p)).type === 'swimlane');
    await J(p, list => MDM.run('ops.apply', { ops: list }), FLOW); await J(p, () => { S.sel = [S.nodes[0].id]; render(); }); const a = await now(p); await open(p);
    ck('［新規作成］で同じ窓を開き、［閉じる］を表示する', await shown(p) && await J(p, () => document.getElementById('btn-nm-close').offsetWidth > 0));
    for (const k of ['Delete', 'F2', 'ArrowRight']) await key(p, k); for (const k of ['z', 'v', 'd', 's', 'k', 'f']) await key(p, k, 'Control'); const b = await now(p);
    ck('表示中のキーで、後ろの図を変えない', b.n === a.n && b.hi === a.hi && await J(p, () => [...document.querySelectorAll('.uimenu,#search-bar,#print-pop')].every(x => !x.offsetParent) && !document.getElementById('dlg-modal')), b);
    await key(p, 'Escape'); ck('図がある時は Esc で閉じる', !await shown(p) && (await now(p)).n === 2); await open(p); await p.mouse.click(8, 400); ck('図がある時は、窓の外のクリックで閉じる', !await shown(p));
    await open(p); await click(p, '.dtype-card[onclick*="flowchart"]'); await sleep(100); ck('未保存の時は、4 つの選択肢を表示する', await J(p, () => document.getElementById('save4-modal') && getComputedStyle(document.getElementById('save4-modal')).display !== 'none') && (await now(p)).n === 2);
    await key(p, 'Enter'); await click(p, '#save4-cancel'); await sleep(80); ck('Enter を押しても、後ろのボタンは動かない。取りやめると、図は変わらない', (await now(p)).n === 2 && (await now(p)).type === 'swimlane');
    await J(p, () => { hideNewModal(); S.docId = 'doc-1'; fileHandle = { name: '前の図.html' }; document.title = '前の図'; S_diagramName = '前の図'; markSaved(); }); await open(p); await click(p, '.dtype-card[onclick*="flowchart"]'); await gone(p); const c = await now(p);
    ck('保存済みなら確認せずに作成する', c.type === 'flowchart' && c.n === 0 && !c.dirty, c); ck('前のファイルを、上書き保存の対象にしない', !c.doc && !c.file && c.name === '' && c.title.startsWith('MultipurposeDiagramMaker'), c);
    const html = await J(p, () => { showNewModal(); return buildSaveHtml().html; }); ck('保存した HTML に、開始画面の中身を残さない', !html.includes('data-tpl="approval"') && /id="new-modal" style="display: ?none/.test(html));
  });

  group('開始画面: テンプレート', async (p, ck) => {
    await clear(p);
    for (const id of IDS) {
      await J(p, () => { if (!startShown()) showNewModal(); }); await click(p, '[data-tpl="' + id + '"]'); await gone(p); await settle(p); const a = await now(p), t = await J(p, id => ({ name: TEMPLATES[id].name, type: TEMPLATES[id].type }), id);
      ck(t.name + ': 名称・図種・保存状態・履歴', a.name === t.name && a.type === t.type && !a.dirty && a.hi === 0 && a.n > 8, a);
      ck(t.name + ': 作図点検の指摘がない', await J(p, () => diagramCheck().length === 0), await J(p, () => diagramCheck()));
      ck(t.name + ': シェイプが重ならず、文字が全部入っている', await J(p, () => { const r = S.nodes.filter(n => !isGanttShape(n.type)); return r.every((a, i) => (a.text || a.sections) && r.every((b, j) => j <= i || a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y)); }));
    }
    ck('工程表は、フェーズの色・担当・日付があり、開始日と終了日が土日にならない', await J(p, () => { const t = S.nodes.filter(n => n.type === 'gantt_task'), day = d => ganttParseDate(d).getDay() % 6; return t.length === 10 && t.every(n => n.assignee && n.phaseId && n.color && day(n.startDate) && day(n.endDate) && n.endDate <= S.gantt.endDate && n.startDate >= S.gantt.startDate); }));
    ck('作成直後は、保管しない', await J(p, async () => { keepTick(); await _keepQ; return !keepNow.rows.length; })); await key(p, 'z', 'Control'); ck('Ctrl+Z を押しても、作成直後の図のまま', (await now(p)).n > 8);
    const f = path.join(TMP, 'start-tpl.html'); fs.writeFileSync(f, await J(p, () => buildSaveHtml(S_diagramName).html)); const a = await J(p, () => JSON.stringify([S.nodes.length, S.edges.length, S_diagramName, S.gantt.endDate]));
    await p.goto(pathToFileURL(f).href, { waitUntil: 'load' }); await p.waitForFunction(() => window.MDM); await sleep(200); ck('保存して開き直しても同じ図になる', await J(p, () => JSON.stringify([S.nodes.length, S.edges.length, S_diagramName, S.gantt.endDate])) === a && !await shown(p));
  });

  group('開始画面: 命令からの作成', async (p, ck) => {
    const run = (o, c = 'doc.new') => J(p, (c, o) => MDM.run(c, o).then(r => ({ ok: r.ok, error: r.error || '' })), c, { force: true, ...o });
    for (const id of IDS) for (const orientation of ['vertical', 'horizontal']) { const r = await run({ template: id, orientation }); ck(id + '（' + orientation + '）を作成し、点検の指摘がない', r.ok && await J(p, () => diagramCheck().length === 0), r); }
    ck('名称とレーン名を指定できる', (await run({ template: 'approval', name: '出張申請', lanes: ['社員', '課長', '人事課', '部長'] })).ok && await J(p, () => S_diagramName === '出張申請' && S.lanes.map(l => l.name).join() === '社員,課長,人事課,部長' && S.hi === 0));
    ck('レーン名が足りない時は、誤りを返す', /4 本以上/.test((await run({ template: 'approval', lanes: ['社員'] })).error)); ck('図種の食い違いは、誤りを返す', /type は省いて/.test((await run({ template: 'approval', type: 'gantt' })).error));
    ck('図種もテンプレートもない時は、誤りを返す', /指定してください/.test((await run({})).error) && !(await run({ template: 'none' })).ok); ck('誤りの時は、図を変えない', await J(p, () => S_diagramName === '出張申請' && S.nodes.length === 11));
  });

  group('開始画面: 最近使用した図', async (p, ck) => {
    await clear(p); await keep(p, 'swimlane', '購入申請', FLOW, 0); await keep(p, 'flowchart', '受付', FLOW, 1); await keep(p, 'orgchart', '組織', [node('a', 'org_node', '社長', 60, 60)], 2.2); await keep(p, 'mindmap', '', [{ op: 'node.add', type: 'mind_topic', text: '課題' }], 5); await keep(p, 'er', '古い図', [node('a', 'entity', '商品', 60, 60)], 9);
    await J(p, () => location.reload()); await p.waitForFunction(() => window.MDM && document.querySelector('.nm-docs button')); const l = await cards(p);
    ck('新しい順に 4 件を表示する', l.length === 4 && l[0].startsWith('購入申請／スイムレーン図・今日 ') && l[1].startsWith('受付／フローチャート・昨日 ') && /^組織／樹状図・(\d+年)?\d+月\d+日$/.test(l[2])   /* 年が今年と違う日（年の初めに実行した時）は、年も表示する */ && /^名称未入力／マインドマップ・/.test(l[3]), l);
    ck('縮小画像を表示し、先頭を強調する', await J(p, () => [...document.querySelectorAll('.nm-docs img')].every(i => i.complete && i.naturalWidth === 480) && document.querySelectorAll('.nm-docs .first').length === 1));
    const id = await J(p, () => keepTx('readonly', s => keepAsk(s('docs').getAll())).then(d => d.find(x => x.name === '受付').id)); await p.click('.nm-docs button:nth-child(2)'); await gone(p); await settle(p); const a = await now(p);
    ck('ファイルが不明の時は、保管した図を開く', a.type === 'flowchart' && a.name === '受付' && a.n === 2 && a.hi === 0 && a.title === '受付', a); ck('保管した日時と、保存先の指定が必要なことを知らせる', /\d+月\d+日 \d+:\d\d に保管した図を開きました/.test(a.hint) && a.dirty && !a.file, a.hint);
    ck('保管の履歴が続く', await J(p, () => keepNow.id) === id && await J(p, () => keepNow.rows.length) >= 1); await J(p, () => markSaved()); await open(p); ck('表示中の図は、一覧に出さない', !(await cards(p)).some(x => x.startsWith('受付'))); await key(p, 'Escape');
    await J(p, () => { placeShape('rect', 300, 400); }); await open(p); await p.click('.nm-docs button'); await sleep(120); ck('未保存の時は、4 つの選択肢を表示する', await J(p, () => getComputedStyle(document.getElementById('save4-modal')).display !== 'none') && (await now(p)).name === '受付');
    await click(p, '#save4-cancel'); await J(p, () => markSaved()); await J(p, () => keepTx('readwrite', async s => { const d = (await keepAsk(s('docs').getAll())).find(x => x.name === '購入申請'); d.name = '<img src=x onerror=window._ran=1>'; s('docs').put(d); }));
    await J(p, () => { hideNewModal(); showNewModal(); }); await sleep(200); ck('名称の中の HTML を、文字として表示する', await J(p, () => !window._ran && document.querySelector('.nm-docs b').textContent.startsWith('<img')), await cards(p));
    await J(p, () => { keepTx = async () => { throw new Error('x'); }; hideNewModal(); showNewModal(); }); await sleep(120); ck('保管を使えない時も、窓を表示する', await shown(p) && !(await cards(p)).length && await J(p, () => document.querySelectorAll('.nm-tpls button').length === 5));
  });

  group('開始画面: ファイルを使って開く', async (p, ck) => {
    await clear(p); await keep(p, 'swimlane', '購入申請', FLOW, 0, 'doc-a'); await J(p, () => MDM.run('ops.apply', { ops: [{ op: 'node.add', type: 'rect', text: '登録', x: 60, y: 400 }] })); const html = await J(p, () => { S.docId = 'doc-a'; return buildSaveHtml('購入申請').html; });
    const again = async () => { await J(p, () => { markSaved(); doSelectDiagramType('flowchart'); fileHandle = null; markSaved(); showNewModal(); }); await settle(p); await p.waitForSelector('.nm-docs button'); await J(p, () => [...document.querySelectorAll('.nm-docs button')].find(b => b.textContent.includes('購入申請')).click()); await gone(p); await settle(p); return now(p); };
    await file(p, '購入申請.html', html); const a = await again(); ck('ファイルの最新の中身を開く', a.n === 3 && a.file === '購入申請.html' && !a.dirty && a.title === '購入申請', a);
    ck('ファイルを開いたことと、上書きの対象を知らせる', a.hint.startsWith('ファイル「購入申請.html」を開きました'), a.hint); ck('上書き保存の対象を記憶する', await J(p, () => window._fhSaved.join()) === 'doc-a:購入申請.html' && a.doc === 'doc-a');
    await file(p, '購入申請.html', null); const b = await again(); ck('ファイルが見つからない時は、保管した図を開く', b.n >= 2 && !b.file && b.dirty && b.hint.startsWith('ファイル「購入申請.html」が見つからなかったため、'), b.hint);
    await file(p, '購入申請.html', html, 'denied'); ck('許可がない時は、理由を知らせる', (await again()).hint.includes('を開く許可がなかったため、')); await file(p, '購入申請.html', '<html></html>'); ck('図のデータがない時は、理由を知らせる', (await again()).hint.includes('図のデータがなかったため、'));
    await file(p, '購入申請.html', html.replace('"docId":"doc-a"', '"docId":"doc-z"')); const c = await again(); ck('別の図に置き換えられたファイルは使わない', c.hint.includes('別の図に置き換えられていたため、') && !c.file, c.hint);
  });
};
