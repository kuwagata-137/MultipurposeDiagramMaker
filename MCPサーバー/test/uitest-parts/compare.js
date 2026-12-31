// 新旧比較（v9.2.0）の画面の試験。uitest.js から読み込む。比較元の選択画面は、読み込みの画面だけを差し替える
'use strict';

module.exports = function registerCompareGroups({ group, setup, node, link, key, click, J, sleep }) {
  const run = (p, c, a) => J(p, async (c, a) => { const r = await MDM.run(c, a || {}); if (!r.ok) throw new Error(c + ': ' + r.error); return r.result; }, c, a);
  const ops = (p, list) => run(p, 'ops.apply', { ops: list }), state = p => J(p, () => JSON.parse(JSON.stringify(docState())));
  const now = p => J(p, () => JSON.stringify([docState(), S.hist.length, S.hi, isDirty(), document.title, S.docId, S.sel, !!fileHandle, uid]));
  const list = p => J(p, () => [...document.querySelectorAll('.cmp-row')].map(r => r.querySelector('.cmp-tag').textContent + ' ' + r.querySelector('b').textContent));
  const rows = p => J(p, () => cmp.res.rows.map(r => CMP_KIND[r.kind].name + ' ' + r.name + r.details.map(d => '｜' + d.item + ':' + d.before + '>' + d.after).join('')));
  const frame = p => J(p, () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))), start = async (p, s, name = '前の図.html') => { await J(p, (n, s) => cmpStart(n, s), name, s); await frame(p); };
  const edit = async (p, f, ...a) => { await p.evaluate(f, ...a); await J(p, () => { snap(); render(); }); await frame(p); }, id = (p, t) => J(p, t => (S.nodes.find(n => cmpLine(uiNodeName(n)) === t) || {}).id, t);
  // 読み込みの画面の差し替え。window._file に、選んだファイルの中身を入れておく（null は取りやめ）
  const picker = (p, html, name) => J(p, (html, name) => { window.showOpenFilePicker = async () => { if (html === null) throw new DOMException('x', 'AbortError'); return [{ name, getFile: async () => new File([html], name) }]; }; }, html, name || '備品購入_現行.html');
  const N = (ref, type, text, lane, cy, dx = 0) => ({ op: 'node.add', ref, type, text, cx: 110 + 220 * lane + dx, cy, lane });
  const OLD = [N('s', 'terminal', '開始', 0, 90), N('a', 'rect', '購入申請書の作成', 0, 170), N('p', 'doc', '購入申請書', 0, 240, 60), N('b', 'sys_input', '申請内容の登録', 1, 250), N('c', 'diamond', '10万円以上', 1, 340), N('d', 'rect', '決裁', 3, 340), N('o', 'rect', '発注', 1, 440), N('n', 'rect', '納品検収', 0, 540), N('z', 'terminal', '完了', 2, 640),
    link('s', 'a'), link('a', 'b'), link('b', 'c'), link('c', 'd', 'はい'), link('c', 'o', 'いいえ'), link('d', 'o'), link('o', 'n'), link('n', 'z')];
  const SIX = ['追加 発注書の自動送信', '変更 購入申請の入力', '変更 電子決裁', '削除 購入申請書', '削除 申請内容の登録', '変更 納品検収への接続線'];
  const old = async p => { await setup(p, 'swimlane', OLD, ['申請部署', '総務課', '経理課', '総務部長']); return state(p); };
  // 提案画像と同じ改善: 名称の変更 2 件、工程の追加 1 件、削除 2 件
  const renew = async p => {
    await ops(p, [{ op: 'node.update', id: await id(p, '購入申請書の作成'), text: '購入申請の入力' }, { op: 'node.update', id: await id(p, '決裁'), text: '電子決裁' }]);
    await run(p, 'flow.remove', { ids: [await id(p, '申請内容の登録')] }); await ops(p, [{ op: 'node.delete', id: await id(p, '購入申請書') }]);
    await run(p, 'flow.insert', { edge: await J(p, () => S.edges.find(e => S.nodes.find(n => n.id === e.to).text === '納品検収').id), type: 'sys_input', text: '発注書の自動送信' }); await J(p, () => { S.sel = []; render(); });
  };
  const open = async p => { await click(p, '.nv[data-pane="compare"]'); await frame(p); };

  group('新旧比較: 変更点の一覧と図の表示', async (p, ck) => {
    await old(p); const html = await J(p, () => buildSaveHtml('備品購入業務フロー').html); await renew(p); await open(p); const before = await now(p);
    ck('比較元を選ぶ前は、使い方を説明する', await J(p, () => document.getElementById('side-title').textContent === '新旧比較' && document.getElementById('pane-compare').innerText.includes('比較元の図を選択すると') && !document.querySelector('.cmp-row')));
    await picker(p, null); await click(p, '.cmp-src'); await click(p, '.uimenu.ui-dyn button'); await sleep(80); ck('選択を取りやめると、何も変わらない', await J(p, () => !cmp.base) && await now(p) === before);
    await picker(p, '<html>図ではない</html>'); await click(p, '.cmp-src'); await click(p, '.uimenu.ui-dyn button'); await sleep(80); ck('編集データのないファイルは、理由を表示する', await J(p, () => document.getElementById('toast').innerText.includes('比較元のファイルを読み込めませんでした') && document.getElementById('toast').innerText.includes('編集データが見つかりません') && !cmp.base));
    await picker(p, html); await click(p, '.cmp-src'); await click(p, '.uimenu.ui-dyn button'); await p.waitForSelector('.cmp-row'); await frame(p); const l = await list(p);
    ck('変更点 6 件を、追加・変更・削除・接続線の順に表示する', l.join() === SIX.join() && await J(p, () => document.querySelector('.cmp-list .cmp-cap').textContent === '変更点 6 件' && document.querySelector('.cmp-src').innerText.includes('備品購入_現行.html')), l);
    ck('比較しても、図・履歴・選択・上書き先・未保存の判定を変えない', await now(p) === before);
    const m = await J(p, () => { const g = [...document.querySelectorAll('#g-mark g,#g-mark')].at(-1).closest('#g-mark'), q = s => g.querySelectorAll(s); return { green: q('rect[stroke="#16a34a"]').length, orange: q('rect[stroke="#ea580c"]').length, red: q('rect[stroke="#dc2626"][stroke-dasharray]').length, line: q('path[stroke="#ea580c"]').length, strike: [...q('text[text-decoration="line-through"]')].map(t => t.textContent).join('') }; });
    ck('図に、追加は緑・変更は橙の枠、削除は赤の点線の箱と取り消し線の名称、変更した接続線は橙で表示する', m.green === 1 && m.orange === 2 && m.red === 2 && m.line === 1 && m.strike === '購入申請書申請内容の登録', m);
    ck('削除した物の箱は、今のシェイプに重ならず、同じレーンの中にある', await J(p, () => [...cmp.res.ghosts].every(([id, q]) => S.nodes.every(n => q.x + q.w <= n.x || n.x + n.w <= q.x || q.y + q.h <= n.y || n.y + n.h <= q.y) && Math.floor(q.x / 220) === Math.floor(cmp.res.A.by.get(id).n.x / 220) && Math.floor((q.x + q.w) / 220) === Math.floor(q.x / 220))));
    await J(p, () => { document.getElementById('canvas-wrap').style.height = '260px'; }); await sleep(60); await J(p, () => document.querySelectorAll('.cmp-row')[5].click()); await frame(p); const at = await J(p, () => { const w = document.getElementById('canvas-wrap'), n = S.nodes.find(n => n.text === '納品検収'); return { top: w.scrollTop, seen: n.y * zoomLevel >= w.scrollTop && (n.y + n.h) * zoomLevel <= w.scrollTop + w.clientHeight, sel: S.sel.length, cur: document.querySelector('.cmp-row.cur b').textContent }; });
    ck('一覧の行を押すと、該当箇所へ移動する（シェイプは選択しない）', at.top > 0 && at.seen && at.sel === 0 && at.cur === '納品検収への接続線', at); await J(p, () => { document.getElementById('canvas-wrap').style.height = ''; });
    await ops(p, [{ op: 'node.update', id: await id(p, '電子決裁'), text: '決裁' }]); await frame(p); await frame(p); ck('図を編集すると、比べ直す', (await list(p)).length === 5, await list(p)); await key(p, 'z', 'Control'); await frame(p); await frame(p); ck('Ctrl+Z でも比べ直す', (await list(p)).length === 6);
    await J(p, () => { window._cap = [buildExportSvg(true).svg.outerHTML, buildSaveHtml('x').html]; }); ck('書き出しと保存した HTML に、比較の表示を残さない', await J(p, () => !_cap[0].includes('line-through') && !_cap[0].includes('#16a34a" stroke-width="2.5') && !_cap[1].includes('備品購入_現行.html') && !/class="cmp-row/.test(_cap[1])));
    await click(p, '.nv[data-pane="compare"]'); await frame(p); ck('欄を閉じると、図の表示を消す', await J(p, () => !document.querySelector('#g-mark *'))); await open(p); await frame(p); ck('もう一度開くと、同じ比較元で表示する', (await list(p)).length === 6 && await J(p, () => !!document.querySelector('#g-mark rect')));
  });

  group('新旧比較: 対応付け', async (p, ck) => {
    const a = await old(p); await open(p); await start(p, a); ck('同じ図は 0 件で、Excel 出力を押せない', (await rows(p)).length === 0 && await J(p, () => document.querySelector('.cmp-list').textContent === '変更点はありません' && [...document.querySelectorAll('.cmp-mode')].at(-1).disabled));
    await edit(p, () => { S.nodes.forEach((n, i) => { n.y += 40 + i * 3; }); S.nodes[1].w += 40; S.nodes[1].color = { fill: '#fee2e2', stroke: '#dc2626' }; S.lanes[0].w += 40; S.nodes.forEach(n => { if (n.x > 230) n.x += 40; }); }); ck('位置・大きさ・色の違いは数えない', (await rows(p)).length === 0, await rows(p));
    await J(p, () => toggleOrientation()); await frame(p); await frame(p); ck('向きを変えても数えない', (await rows(p)).length === 0, await rows(p)); await J(p, () => toggleOrientation());
    await edit(p, () => { const n = t => S.nodes.find(n => n.text === t); n('発注').info = { min: 15, count: 40, system: '購買システム' }; n('納品検収').type = 'note'; n('納品検収').note = '数量を確認する'; const c = n('完了'); c.lid = S.lanes[1].id; c.x -= 220; S.edges.find(e => e.label === 'いいえ').label = '10万円未満'; S.lanes[3].name = '部長'; });
    const r = await rows(p); ck('担当・説明欄・工程情報・ラベル・レーンの名称の変更を、項目ごとに表示する', r.length === 5 && r.some(x => x === '変更 発注｜作業時間:>15 分／件｜処理件数:>40 件／月｜使用システム:>購買システム') && r.some(x => x.startsWith('変更 納品検収') && x.includes('｜説明欄:>数量を確認する')) && r.some(x => x === '変更 完了｜担当:経理課>総務課') && r.some(x => x === '変更 発注への接続線｜ラベル:いいえ>10万円未満') && r.some(x => x === '変更 部長｜名称:総務部長>部長'), r);
    await renew(p).catch(() => {}); await old(p); await renew(p); const other = JSON.parse(JSON.stringify(a).replace(/"([a-z]*)(\d+)"/g, (m, k, n) => '"' + k + (+n * 3 + 500) + '"')); await start(p, other, '別の図.html');
    const s = await rows(p); ck('別々に作った図でも、名称で対応付ける', s.map(x => x.split('｜')[0]).join() === SIX.join(), s);
    await start(p, a); await J(p, () => { document.getElementById('diagram-name').value = '別'; }); await run(p, 'doc.new', { type: 'flowchart', force: true }); await frame(p); await frame(p); ck('図種が変わった時は、比較できない理由を表示する', await J(p, () => cmp.why.includes('図種') && document.getElementById('pane-compare').innerText.includes('図種') && !document.querySelector('.cmp-row') && !document.querySelector('#g-mark *')));
    ck('図種の違う比較元は、誤りにする', /図種が違うため/.test(await J(p, a => { try { cmpStart('x', a); return ''; } catch (e) { return e.message; } }, a)));
  });

  group('新旧比較: 並べて表示', async (p, ck) => {
    const a = await old(p); await renew(p); await open(p); await start(p, a); const before = await now(p); await click(p, '.cmp-two .cmp-mode:nth-child(2)'); await frame(p);
    const t = await J(p, () => ({ title: [...document.querySelectorAll('.fv-title')].map(x => x.textContent), left: _fv.panes[0].f.over.innerHTML, right: _fv.panes[1].f.over.innerHTML, on: document.querySelector('.cmp-mode.on').textContent }));
    ck('左に比較元、右に表示中の図を並べる', t.title.join() === '比較元: 前の図.html,比較先: 表示中の図' && t.on === '並べて表示', t.title); ck('左は変更と削除、右は追加と変更を表示する', t.left.includes('#dc2626') && !t.left.includes('#16a34a') && t.right.includes('#16a34a') && !t.right.includes('#dc2626'));
    await J(p, () => { figZoom(1); const s = _fv.panes[0].scroll; s.scrollTop = 150; s.scrollLeft = 120; }); await sleep(120); ck('拡大率と位置が連動する', await J(p, () => { const [x, y] = _fv.panes; return x.z === y.z && y.scroll.scrollTop === 150 && y.scroll.scrollLeft === 120; }));
    for (const k of ['Delete', 'F2']) await key(p, k); for (const k of ['z', 'v', 'd']) await key(p, k, 'Control'); ck('並べて表示している間は、キーで図を変えない', await now(p) === before);
    await J(p, () => document.querySelectorAll('.cmp-row')[5].click()); await sleep(80); ck('一覧を押すと、両方の図が同じ位置へ移動する', await J(p, () => { const [x, y] = _fv.panes; return x.scroll.scrollTop > 0 && x.scroll.scrollTop !== 150 && x.scroll.scrollTop === y.scroll.scrollTop; }));
    await key(p, 'Escape'); await frame(p); ck('Esc で重ねて表示に戻る', await J(p, () => !_fv && !cmp.side && document.querySelector('.cmp-mode.on').textContent === '重ねて表示' && !!document.querySelector('#g-mark rect')) && await now(p) === before);
    await click(p, '.cmp-two .cmp-mode:nth-child(2)'); await click(p, '.cmp-two .cmp-mode:nth-child(1)'); await frame(p); ck('［重ねて表示］でも戻る', await J(p, () => !_fv && !cmp.side)); await click(p, '.cmp-two .cmp-mode:nth-child(2)'); await click(p, '.nv[data-pane="shape"]'); await frame(p); ck('別の欄を開くと、並べて表示を終える', await J(p, () => !_fv && !cmp.side && !document.querySelector('#g-mark *')));
  });

  group('新旧比較: 全図種', async (p, ck) => {
    const text = (format, text) => run(p, 'import.text', { format, text, force: true }), gone = t => edit(p, t => { const n = S.nodes.find(n => uiNodeName(n) === t); S.edges = S.edges.filter(e => e.from !== n.id && e.to !== n.id); S.nodes.splice(S.nodes.indexOf(n), 1); }, t);
    const T = {
      flowchart: [() => setup(p, 'flowchart', [node('a', 'rect', '受付', 200, 80), node('b', 'rect', '対応', 200, 200), node('c', 'rect', '報告', 200, 320), link('a', 'b'), link('b', 'c')]), async () => { await gone('報告'); await edit(p, () => { S.nodes[0].dashed = true; }); }, ['変更 受付｜枠線:実線>点線', '削除 報告']],
      bpmn: [() => setup(p, 'bpmn', [node('a', 'rect', '在庫確認', 60, 120), node('b', 'rect', '出荷', 60, 240), link('a', 'b')], ['営業', '倉庫']), async () => { await run(p, 'ops.apply', { ops: [{ op: 'lane.add', name: '経理' }] }); }, ['追加 経理']],
      sequence: [() => text('mermaid-sequence', 'sequenceDiagram\nparticipant A as 申請者\nparticipant B as 受付\nA->>B: 申請を登録\nB->>B: 内容を確認\nB-->>A: 結果を通知'), () => edit(p, () => { const e = S.edges.find(e => e.label === '結果を通知'); e.label = '承認結果を通知'; S.edges.splice(S.edges.findIndex(e => e.label === '内容を確認'), 1); }), ['変更 メッセージ「承認結果を通知」｜ラベル:結果を通知>承認結果を通知', '削除 メッセージ「内容を確認」｜接続元:受付>｜接続先:受付>']],
      er: [() => text('mermaid-er', 'erDiagram\nCUSTOMER ||--o{ ORDER : places\nCUSTOMER {\nstring name\n}\nORDER {\nint no\n}'), () => edit(p, () => { S.nodes[0].sections.find(s => s.rows).rows.push('mail: string'); S.edges[0].label = 'has'; }), ['変更 CUSTOMER｜項目:>mail: string', '変更 ORDERへの接続線｜ラベル:places>has']],
      uml: [() => text('mermaid-class', 'classDiagram\nclass Order {\n+int no\n+total() int\n}\nclass Customer {\n+String name\n}\nCustomer --> Order'), () => edit(p, () => { S.edges[0].umlType = 'composition'; S.nodes.find(n => uiNodeName(n) === 'Order').abstract = true; }), ['変更 Order｜抽象クラス:>あり', '変更 Orderへの接続線｜関係の種類:関連>コンポジション']],
      statechart: [() => text('mermaid-state', 'stateDiagram-v2\n[*] --> 受付\n受付 --> 完了: 解決\n完了 --> [*]'), () => edit(p, () => { S.edges.find(e => e.label === '解決').label = '回答済み'; }), ['変更 完了への接続線｜ラベル:解決>回答済み']],
      mindmap: [() => text('outline-mindmap', '論点\n\t費用\n\t\t初期費用\n\t\t運用費用\n\t日程'), async () => { await edit(p, () => { const n = t => S.nodes.find(x => x.text === t); S.edges.find(e => e.to === n('運用費用').id).from = n('日程').id; n('日程').status = 'agreed'; n('日程').task = { who: '総務課', due: '2027-01-15', pri: 'high' }; }); await gone('初期費用'); }, ['変更 日程｜合意状態:>合意済｜担当:>総務課｜期限:>2027/01/15｜優先度:>高', '変更 運用費用｜上位ノード:費用>日程', '削除 初期費用']],
      orgchart: [() => run(p, 'doc.new', { template: 'organization', force: true }), () => edit(p, () => { const u = S.nodes.filter(n => !S.edges.some(e => e.from === n.id)), x = u[0], e = S.edges.find(e => e.to === x.id), up = S.edges.find(v => v.to === u.at(-1).id).from; window._org = [uiNodeName(x), uiNodeName(S.nodes.find(n => n.id === e.from)), uiNodeName(S.nodes.find(n => n.id === up))]; e.from = up; }), null],
    };
    await run(p, 'doc.new', { template: 'organization', force: true }); const org = await state(p); await edit(p, () => { S.nodes[1].dept = '経営企画部'; }); await start(p, org); ck('orgchart: データに持つ部門の変更を表示する', (await rows(p)).length === 1 && (await rows(p))[0].endsWith('｜部門:>経営企画部'), await rows(p));
    for (const k of Object.keys(T)) {
      await T[k][0](); await J(p, () => { S.sel = []; render(); }); const a = await state(p); await start(p, a); const zero = (await rows(p)).length; await T[k][1](); await start(p, a); const r = await rows(p), want = T[k][2] || await J(p, () => ['変更 ' + _org[0] + '｜上位ノード:' + _org[1] + '>' + _org[2]]);
      ck(k + ': 同じ図は 0 件、変更した所だけを一覧にする', zero === 0 && r.join() === want.join(), [zero, r]); const b = await now(p), g = await J(p, () => document.querySelectorAll('#g-mark rect,#g-mark path').length); await J(p, () => cmpSide(true)); await frame(p); const o = await J(p, () => _fv.panes.map(x => x.f.over.childNodes.length)); await J(p, () => { cmp.res.rows.forEach(cmpGo); cmpSide(false); cmp.res.rows.forEach(cmpGo); });
      ck(k + ': 図の上と、並べた図に表示し、図を変えない', g >= r.length && o[0] + o[1] > 0 && await now(p) === b, [g, o]);
    }
  });

  group('新旧比較: 工程表', async (p, ck) => {
    await run(p, 'doc.new', { template: 'system', force: true }); await J(p, () => { S.sel = []; render(); }); const a = await state(p); await open(p); await start(p, a); ck('同じ工程表は 0 件', (await rows(p)).length === 0, await rows(p));
    await edit(p, () => { const n = t => S.nodes.find(n => n.text === t); Object.assign(n('製品比較'), { progress: 60, assignee: '総務課' }); window._mvEnd = n('データ移行').endDate = ganttFmtDate(ganttAddUnit(n('データ移行').endDate, 7, 'day'));   /* 実行する日で決まる日付の 7 日後（決まった日付を入れると、同じ日付になる日がある） */ n('導入製品決定').date = '2027-01-06'; n('稼働後支援').phaseId = n('データ移行').phaseId; const d = n('環境構築'); S.edges = S.edges.filter(e => e.from !== d.id && e.to !== d.id); S.nodes.splice(S.nodes.indexOf(d), 1); });
    const r = await rows(p), has = s => r.some(x => x.includes(s)); ck('日付・進捗・担当・フェーズの変更と、タスクの削除を表示する', r.length === 5 && has('変更 製品比較｜進捗:0%>60%｜担当:情報システム課>総務課') && has('変更 データ移行｜終了日:') && has('>' + (await J(p, () => _mvEnd)).replace(/-/g, '/')) && has('変更 導入製品決定｜日付:') && has('変更 稼働後支援｜フェーズ:稼働>移行・研修') && has('削除 環境構築'), r);
    const ghost = () => J(p, () => [...cmp.res.ghosts.values()].every(q => q.x >= ganttLeftW() && q.x + q.w <= ganttRightEdge() && cmp.res.B.nodes.every(n => n.at.filter(s => s.bar).every(s => q.x + q.w <= s.x || s.x + s.w <= q.x || q.y + q.h <= s.y || s.y + s.h <= q.y))));
    ck('削除したタスクは、日付の位置に、バーを避けて表示する', await ghost()); await edit(p, () => { S.gantt.wrap = 'month'; }); const w = await J(p, () => ganttWrapOn()); ck('折り返し表示でも、位置が合う', w && await ghost() && await J(p, () => { const n = S.nodes.find(n => n.text === '製品比較'), s = cmp.res.B.by.get(n.id).at.filter(q => q.bar); return s.length > 0 && s.every(q => q.w > 1); }), w);
    await J(p, () => cmpSide(true)); await frame(p); ck('並べて表示できる', await J(p, () => _fv.panes.length === 2 && _fv.panes[0].f.over.childNodes.length > 0)); await key(p, 'Escape');
  });

  group('新旧比較: Excel 出力・命令・取り込みの検査', async (p, ck) => {
    const a = await old(p); await renew(p); await open(p); await start(p, a, '備品購入_現行.html'); await J(p, () => { S_diagramName = document.getElementById('diagram-name').value = '備品購入'; }); const b = await now(p);
    const x = await J(p, async () => { window._dlCapture = []; let f = null; const keep = window.dl; const wait = new Promise(r => { const c = URL.createObjectURL; URL.createObjectURL = v => { f = v; URL.createObjectURL = c; r(); return c(v); }; }); _dlCapture = null; [...document.querySelectorAll('.cmp-mode')].at(-1).click(); await wait; const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await f.arrayBuffer()); const ws = wb.worksheets[0], out = []; ws.eachRow(r => out.push(r.values.slice(1).map(v => v == null ? '' : String(v)))); return { name: ws.name, rows: out }; });
    ck('変更一覧を Excel に出力する', x.name === '変更一覧' && x.rows[0][0] === '変更一覧' && x.rows[1][0].includes('比較元: 備品購入_現行.html') && x.rows.some(r => r.join() === '番号,区分,対象,名称,担当,変更項目,変更前,変更後') && x.rows.some(r => r.slice(1, 8).join() === '変更,シェイプ,電子決裁,総務部長,名称,決裁,電子決裁') && x.rows.some(r => r[1] === '変更' && r[2] === '接続線' && r[6] === '発注' && r[7] === '発注書の自動送信'), x.rows);
    const c = await run(p, 'doc.compare', { state: a }); ck('命令 doc.compare は、同じ変更点を返す', c.counts.total === 6 && c.counts.added === 1 && c.counts.changed === 3 && c.counts.deleted === 2 && c.changes[0].name === '発注書の自動送信' && c.changes[1].details[0].before === '購入申請書の作成', c.counts); ck('命令は、図を変えない', await now(p) === b);
    const html = await J(p, () => buildSaveHtml('x').html); ck('保存した HTML も渡せる', (await run(p, 'doc.compare', { html })).counts.total === 0); const err = o => J(p, o => MDM.run('doc.compare', o).then(r => r.ok ? '' : r.error), o);
    ck('引数の不足・図種の違い・編集データなしは、誤りを返す', /どちらか一方/.test(await err({})) && /どちらか一方/.test(await err({ html, state: a })) && /図種が違う/.test(await err({ state: { ...a, diagramType: 'er' } })) && /編集データ/.test(await err({ html: '<p>' })) && /編集データ/.test(await err({ state: {} })));
    const evil = JSON.parse(JSON.stringify(a)); evil.nodes[1].text = '<img src=x onerror="window._hacked=1">'; evil.nodes[1].color = { fill: '"><script>window._hacked=1</script>', stroke: 'url(javascript:1)' }; evil.lanes[0].name = '"><svg onload="window._hacked=1">'; evil.edges[0].label = '<b onclick="window._hacked=1">x</b>';
    await start(p, evil, '<img src=x onerror="window._hacked=1">.html'); await J(p, () => { cmpSide(true); cmp.res.rows.forEach(cmpGo); cmpSide(false); }); await sleep(120); ck('細工した比較元の文字を、HTML として扱わない', await J(p, () => !window._hacked && !document.querySelector('#pane-compare img,#pane-compare svg[onload],#g-mark img,#fig-view img') && document.getElementById('pane-compare').textContent.includes('<img src=x')));
    const big = await J(p, () => { const st = JSON.parse(JSON.stringify(docState())), n0 = st.nodes[1]; for (let i = 0; i < 300; i++) st.nodes.push({ ...n0, id: 'big' + i, text: '工程' + i + '番の作業', y: 700 + i * 60 }); const t = performance.now(); cmpStart('大きな図', st); return Math.round(performance.now() - t); }); ck('300 件の削除がある図でも、3 秒以内に比べる', big < 3000 && (await rows(p)).length >= 300, big);
  });

  group('新旧比較: 自動バックアップとの比較', async (p, ck) => {
    await old(p); await J(p, async () => { keepTick(); await _keepQ; }); await renew(p); await click(p, '.nv[data-pane="backup"]'); await sleep(150); await click(p, '.kp-row'); await p.waitForSelector('.kp-cmp'); const b = await now(p);
    await click(p, '.kp-cmp'); await p.waitForSelector('.cmp-row'); await frame(p); ck('［この図と比較］で、保管した図を比較元にする', (await list(p)).join() === SIX.join() && await J(p, () => paneShown('compare') && !_fv && /^\d+月\d+日 \d+:\d\d の図$/.test(document.querySelector('.cmp-src span').textContent)) && await now(p) === b, await list(p));
    await click(p, '.cmp-src'); ck('比較元のメニューに、ファイルとバックアップを表示する', await J(p, () => [...document.querySelectorAll('.uimenu.ui-dyn button')].map(x => x.innerText.trim()).join() === 'ファイルを選択,バックアップから選択')); await click(p, '.uimenu.ui-dyn button:nth-of-type(2)'); await sleep(100); ck('［バックアップから選択］で、自動バックアップの欄を開く', await J(p, () => paneShown('backup')));
  });

  // 印の位置を比べるための読み取り。印は、シェイプの外側に 6px（図の倍率で割った長さ）離れた枠
  const boxes = (p, color, root = '#g-mark') => J(p, (color, root) => [...document.querySelector(root).querySelectorAll('rect[stroke="' + color + '"]')].map(r => ['x', 'y', 'width', 'height'].map(k => +r.getAttribute(k))), color, root);
  const around = (b, r) => !!b && b[0] <= r.x && b[1] <= r.y && b[0] + b[2] >= r.x + r.w && b[1] + b[3] >= r.y + r.h && b[2] - r.w < 40 && b[3] - r.h < 40;

  group('新旧比較: 表示の変化への追従', async (p, ck) => {
    const task = (ref, text, startDate, endDate, more) => ({ op: 'node.add', ref, type: 'gantt_task', text, props: { startDate, endDate, ...more } });
    const bar = () => J(p, () => { const n = S.nodes.find(n => n.text === '設計'); return { x: n.x, y: n.y, w: n.w, h: n.h }; });
    await setup(p, 'gantt'); await run(p, 'gantt.set', { scale: 'day', startDate: '2026-12-01', endDate: '2027-01-31', header: { show: true, collapsed: false, title: '試験工事' } });
    await ops(p, [task('a', '調査', '2026-12-01', '2026-12-04', { desc: '現状を確認' }), task('b', '設計', '2026-12-07', '2026-12-11', { desc: '画面' }), task('c', '製作', '2026-12-14', '2026-12-18', { desc: '部材' })]);
    const a = await state(p); await edit(p, () => { S.nodes.find(n => n.text === '設計').endDate = '2026-12-15'; }); await open(p); await start(p, a);
    const fit = async () => { await frame(p); await frame(p); return around((await boxes(p, '#ea580c'))[0], await bar()); };
    ck('工程表の変更の枠は、バーを囲む', await fit()); const y = (await bar()).y;
    await J(p, () => { S.gantt.header.collapsed = true; render(); }); ck('見出しを隠しても、枠がバーに付いて動く', await fit() && (await bar()).y < y, [await boxes(p, '#ea580c'), await bar()]);
    const x = (await bar()).w; await J(p, () => ganttZoom(1)); ck('列幅を変えても、枠がバーに付いて動く', await fit() && (await bar()).w > x, [await boxes(p, '#ea580c'), await bar()]);
    await run(p, 'gantt.set', { scale: 'month', endDate: '2027-05-31' }); const v = p.viewport(); await p.setViewport({ width: v.width + 500, height: v.height }); await sleep(250); ck('画面の幅を変えても、枠がバーに付いて動く', await fit(), [await boxes(p, '#ea580c'), await bar()]);
    await J(p, () => cmpSide(true)); await frame(p);
    const off = await J(p, () => _fv.panes.map((q, i) => { const at = (i ? cmp.res.B : cmp.res.A).nodes.find(n => n.name === '設計').at[0]; return [...q.p.svg.querySelectorAll('path,rect,polygon')].map(r => r.getBBox()).some(r => Math.abs(r.x - at.x) < 1.5 && Math.abs(r.width - at.w) < 1.5 && r.y >= at.top && r.y + r.height <= at.bottom); }));
    ck('画面の幅を変えた後に並べて表示しても、左右の枠が写しのバーと合う', off.join() === 'true,true', off); await key(p, 'Escape'); await p.setViewport(v); await sleep(200);
    await start(p, await state(p)); await edit(p, () => { S.gantt.cols[0].r3Label = '作業内容'; }); const r = await rows(p);
    ck('情報欄の項目名だけの変更は、タスクの変更に数えず、1 件で表示する', r.length === 1 && r[0] === '変更 作業内容｜項目名:概要>作業内容', r); await J(p, () => cmpGo(cmp.res.rows[0])); ck('項目名の変更の行を押しても、図と選択は変わらない', await J(p, () => S.sel.length === 0));
    await edit(p, () => { S.nodes.find(n => n.text === '製作').desc = '部品'; }); const q = await rows(p); ck('項目名と本文を両方変えた時は、本文を変えたタスクだけを加える', q.length === 2 && q.some(t => t === '変更 製作｜作業内容:部材>部品'), q);
  });

  group('新旧比較: 接続位置とマインドマップ', async (p, ck) => {
    await setup(p, 'swimlane', [N('a', 'rect', '受付', 0, 120), N('b', 'rect', '対応', 1, 320), link('a', 'b', '依頼')], ['営業', '総務']);
    await edit(p, () => { const e = S.edges[0]; e.fromPin = { side: 'right', frac: .25 }; e.toPin = { side: 'right', frac: .75 }; }); const a = await state(p); a.appVer = await J(p, () => APP_VER);
    await edit(p, () => { S.edges[0].label = '至急依頼'; }); await open(p); await start(p, a); const d = await J(p, () => _edgeD[S.edges[0].id]); await J(p, () => cmpSide(true)); await frame(p);
    ck('並べて表示の左右の図でも、手で決めた接続位置を保つ', (await J(p, d => _fv.panes.map(q => [...q.p.svg.querySelectorAll('path')].some(x => !q.f.over.contains(x) && x.getAttribute('d') === d)).join(), d)) === 'true,true', d); await key(p, 'Escape');
    await run(p, 'import.text', { format: 'outline-mindmap', text: '論点\n\t費用\n\t\t初期費用\n\t\t運用費用\n\t日程\n\t\t着手\n\t体制', force: true }); await sleep(80); const m = await state(p);
    await edit(p, () => { const n = t => S.nodes.find(n => n.text === t); n('運用費用').text = '保守費用'; n('初期費用').text = '初期投資費用'; n('着手').text = '着手日'; });
    await J(p, () => mindAddChild(S.nodes.find(n => n.text === '日程').id)); await J(p, () => { closeSvgEditor(); S.nodes.at(-1).text = '期限'; S.sel = []; snap(); mindFocusId = S.nodes.at(-1).id; render(); }); await frame(p); const dim = () => J(p, () => [mindFocusId === S.nodes.find(n => n.text === '期限').id, document.querySelectorAll('.mind-dim').length].join()); const f = await dim();
    await start(p, m); ck('比較を始めても、集中表示を解除しない', await dim() === f && f.startsWith('true,') && f !== 'true,0', [f, await dim()]); await J(p, () => { mindFocusId = null; render(); });
    ck('マインドマップの変更は、ノードごとに枠を付ける', (await rows(p)).length === 4 && (await boxes(p, '#ea580c')).length === 3, await rows(p));
    await J(p, () => mindToggleCollapse(S.nodes.find(n => n.text === '費用').id)); await frame(p); await frame(p); const b = await boxes(p, '#ea580c'), host = await J(p, () => { const n = S.nodes.find(n => n.text === '費用'); return { x: n.x, y: n.y, w: n.w, h: n.h }; });
    ck('折りたたんだ枝の中の変更は、表示されている上位ノードに、枠を 1 つだけ付ける', (await rows(p)).length === 4 && b.length === 2 && b.filter(q => around(q, host)).length === 1, [b, host]);
    await J(p, () => { cmpGo(cmp.res.rows.find(r => r.name === '保守費用')); }); await frame(p); ck('隠れたノードの行を押すと、上位ノードへ移動する', (await boxes(p, '#ea580c')).some(q => around(q, host)) && await J(p, () => cmp.cur && cmp.res.rows.find(r => r.key === cmp.cur).name === '保守費用'));
  });
};
