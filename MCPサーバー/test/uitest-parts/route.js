// 経路確認（v9.2.0）の画面の試験。uitest.js から読み込む。
'use strict';

module.exports = function registerRouteGroups({ group, setup, node, link, click, key, st, J, sleep }) {
  const ANSWER = [node('a', 'terminal', '受付', 240, 40), node('b', 'rect', '内容確認', 240, 130), node('c', 'diamond', '回答実績あり', 210, 230), node('d', 'rect', '担当部署へ照会', 520, 230), node('e', 'rect', '回答案の作成', 520, 330),
    node('f', 'diamond', '内容承認', 490, 430), node('g', 'rect', '回答文の送付', 240, 440), node('h', 'sys_input', '対応記録の登録', 240, 540), node('i', 'terminal', '完了', 240, 630),
    link('a', 'b'), link('b', 'c'), link('c', 'd', 'いいえ'), link('c', 'g', 'はい'), link('d', 'e'), link('e', 'f'), link('f', 'g', '承認'), link('f', 'e', '差戻し'), link('g', 'h'), link('h', 'i')];
  const open = async p => { await J(p, () => { snap(); uiPane('route', true); }); await sleep(120); };
  const text = p => J(p, () => document.getElementById('pane-route').innerText.replace(/\s*\n\s*/g, '|'));
  const card = async (p, i) => { await J(p, i => document.querySelectorAll('#pane-route .rt')[i].scrollIntoView({ block: 'nearest' }), i); const c = await J(p, i => { const r = document.querySelectorAll('#pane-route .rt')[i].getBoundingClientRect(); return [r.x + 30, r.y + 12]; }, i); await p.mouse.click(...c); await sleep(120); };
  const mark = p => J(p, () => { const g = document.getElementById('g-mark'); return { no: [...g.querySelectorAll('circle')].length, texts: [...g.querySelectorAll('text')].map(t => t.textContent), lines: [...g.querySelectorAll('path')].filter(x => x.getAttribute('fill') === 'none' && x.getAttribute('stroke') === '#2563eb').length }; });

  group('経路確認: 経路と繰り返し', async (p, ck) => {
    await setup(p, 'flowchart', ANSWER); await open(p); const before = await J(p, () => JSON.stringify([S.nodes, S.edges, S.hi]));
    const t = await text(p); ck('経路・工程数・条件・繰り返し・経路にない工程を表示する', t.includes('開始から完了までの経路 2 件|経路 1|6 工程|回答実績あり：はい|経路 2|9 工程|回答実績あり：いいえ／内容承認：承認|繰り返し 1 件|回答案の作成 ⇄ 内容承認|内容承認：差戻し|経路にない工程|なし|経路ごとに画像を保存'), t);
    ck('選ぶ前は、図に印を付けない', (await mark(p)).no === 0); await card(p, 1); const m = await mark(p);
    ck('経路を選ぶと、通過する 9 工程に番号を付け、接続線 8 本を強調する', m.no === 9 && m.lines === 8 && ['1', '9', 'いいえ', '承認'].every(x => m.texts.includes(x)) && !m.texts.includes('差戻し'), m);
    ck('選んだ経路を、一覧で示す', await J(p, () => document.querySelectorAll('#pane-route .rt')[1].getAttribute('aria-pressed') === 'true' && document.querySelectorAll('#pane-route .rt.cur').length === 1));
    await card(p, 2); const l = await mark(p); ck('繰り返しを選ぶと、戻る接続線を含めて強調する', l.no === 2 && l.lines === 2 && l.texts.includes('差戻し'), l);
    await card(p, 2); ck('もう一度選ぶと、強調を消す', (await mark(p)).no === 0);
    await card(p, 0); await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); await sleep(120); ck('Tab と Enter でも経路を選べる', (await mark(p)).no === 9);
    ck('図のデータと履歴は変わらない', before === await J(p, () => JSON.stringify([S.nodes, S.edges, S.hi])));
    ck('保存する写しと書き出しに、強調表示が入らない', await J(p, async () => { const h = (await buildSaveHtml()).html, d = new DOMParser().parseFromString(h, 'text/html'); return !d.querySelector('#pane-route').children.length && !d.querySelector('#g-mark circle') && !buildExportSvg().svg.querySelector('#g-mark circle'); }));
    await J(p, () => { S.edges.find(x => x.label === 'はい').label = 'あり'; render(); snap(); }); await sleep(150); ck('図を変えると、一覧も変わる', (await text(p)).includes('回答実績あり：あり')); ck('変えた後も、選んだ経路の強調が残る', (await mark(p)).no === 9);
    await J(p, () => uiPane('parts', true)); await sleep(120); ck('ほかの欄に替えると、強調を消す', (await mark(p)).no === 0);
  }, [1280, 800]);

  group('経路確認: 横に流れる図', async (p, ck) => {
    await setup(p, 'flowchart', []); await J(p, () => { if (isV()) toggleOrientation(); }); await J(p, async ops => { const r = await MDM.run('ops.apply', { ops }); if (!r.ok) throw new Error(r.error); S.sel = []; render(); }, ANSWER.map(o => o.x == null ? o : Object.assign({}, o, { x: o.y * 1.8, y: o.x * .9 })));
    await open(p); await card(p, 1); const m = await mark(p); ck('横に流れる図でも、経路を強調する', m.no === 9 && m.lines === 8, m);
    ck('番号の丸は、接続線の文字より手前に表示する', await J(p, () => { const g = document.getElementById('g-mark'), all = [...g.querySelectorAll('*')], lab = all.findLastIndex(x => x.tagName === 'text' && x.textContent === 'い'), c = all.findIndex(x => x.tagName === 'circle'); return lab >= 0 && c > lab; }));
  }, [1280, 800]);

  group('経路確認: 途切れた図', async (p, ck) => {
    await setup(p, 'flowchart'); await open(p); ck('図が空の時は、使い方を表示する', (await text(p)).includes('工程を配置すると'));
    await setup(p, 'flowchart', [node('a', 'terminal', '開始', 240, 40), node('b', 'diamond', '判定', 210, 130), node('c', 'rect', '登録', 240, 240), node('d', 'terminal', '終了', 240, 340), node('x', 'rect', '孤立した工程', 560, 240), node('y', 'rect', '再調査', 520, 130), link('a', 'b'), link('b', 'c'), link('c', 'd'), link('b', 'y')]); await open(p);
    const t = await text(p); ck('文字のない分岐は、次の工程の名称で示す', t.includes('判定：→ 登録'), t); ck('完了へ続かない工程と、つながっていない工程を示す', t.includes('経路にない工程 2 件') && t.includes('孤立した工程') && t.includes('再調査'), t);
    const c = await J(p, () => { const r = [...document.querySelectorAll('#pane-route .ol-r')].find(b => b.textContent.includes('孤立')).getBoundingClientRect(); return [r.x + 40, r.y + r.height / 2]; }); await p.mouse.click(...c); await sleep(120); ck('経路にない工程を選ぶと、図のシェイプを選択する', await J(p, () => S.nodes.find(n => n.id === S.sel[0]).text === '孤立した工程'));
    await setup(p, 'flowchart', [node('a', 'terminal', '開始', 240, 40), node('b', 'rect', '甲', 240, 130), node('c', 'rect', '乙', 240, 230), link('a', 'b'), link('b', 'c'), link('c', 'b')]); await open(p); const u = await text(p);
    ck('完了へ続く経路がない時は、理由を示し、画像の保存を押せない', u.includes('経路がありません') && await J(p, () => document.querySelector('#pane-route .fbtn').disabled), u); ck('経路がなくても、繰り返しは示す', u.includes('繰り返し 1 件'), u);
    await setup(p, 'swimlane'); ck('スイムレーン図には、経路確認の欄を表示しない', await J(p, () => { const b = document.querySelector('.nv[data-pane="route"]'); return !b.offsetParent; }));
  }, [1280, 800]);

  group('経路確認: 多い経路と画像の保存', async (p, ck) => {
    const many = [node('s', 'terminal', '開始', 240, 40)]; let prev = 's';
    for (let i = 0; i < 7; i++) { const y = 130 + i * 200; many.push(node('q' + i, 'diamond', '判定' + (i + 1), 210, y), node('r' + i, 'rect', '処理' + (i + 1), 520, y + 100), link(prev, 'q' + i), link('q' + i, 'r' + i, 'はい')); if (i) many.push(link('r' + (i - 1), 'q' + i)); prev = 'q' + i; }
    many.push(node('z', 'terminal', '終了', 240, 1560), link('q6', 'z'), link('r6', 'z')); await setup(p, 'flowchart', many); const ms = await J(p, () => { const t = performance.now(); routeData(); return performance.now() - t; }); await open(p); const t = await text(p);
    ck('経路が多い時は 60 件までにし、続きがあることを示す', t.includes('経路 60 件以上') && t.includes('先頭の 60 件だけ') && await J(p, () => document.querySelectorAll('#pane-route .rt').length === 60), t.slice(0, 80)); ck('経路の計算は 0.3 秒以内', ms < 300, ms);
    await J(p, () => { window._saved = []; dl = (b, n) => _saved.push([n, b.type, b.size]); }); await J(p, () => document.querySelector('#pane-route .fbtn').click()); await sleep(100);
    ck('10 件を超える画像は、件数を確かめてから保存する', await J(p, () => document.body.innerText.includes('画像を 60 件保存します') && !_saved.length)); await key(p, 'Escape'); ck('Esc で取りやめる', await J(p, () => !document.body.innerText.includes('画像を 60 件保存します') && !_saved.length));
    await setup(p, 'flowchart', ANSWER); await open(p); await click(p, '#pane-route .fbtn'); await p.waitForFunction(() => _saved.length === 2, { timeout: 10000 }); const s = await J(p, () => _saved);
    ck('経路ごとに PNG を保存する', s[0][0] === '試験図_経路1.png' && s[1][0] === '試験図_経路2.png' && s.every(x => x[1] === 'image/png' && x[2] > 10000), s);
  }, [1280, 800]);

  group('経路確認: AI 連携の命令', async (p, ck) => {
    await setup(p, 'flowchart', ANSWER); const r = await J(p, () => MDM.run('flow.routes', {})), h = await st(p);
    ck('flow.routes は、経路・条件・繰り返しを返す', r.ok && r.result.routes.length === 2 && r.result.routes[1].steps.length === 9 && r.result.routes[0].conditions[0] === '回答実績あり：はい' && r.result.loops.length === 1 && !r.result.unreached.length, r);
    const i = await J(p, async () => { const a = await MDM.run('export.png', { route: 2 }), b = await MDM.run('export.png', {}); return [a.ok && a.result.fileName, a.ok && a.result.base64.length > 10000, b.ok && b.result.fileName, a.result.base64 !== b.result.base64]; }); ck('export.png の route で、経路を強調した画像を返す', i[0] === '試験図_経路2.png' && i[1] && i[2] === 'diagram.png' && i[3], i);
    const e = await J(p, async () => [(await MDM.run('export.png', { route: 9 })).error, S.hi]); ck('存在しない経路の番号は誤りにする', /経路が見つかりません/.test(e[0]) && e[1] === h.hi, e);
    await setup(p, 'swimlane'); ck('フローチャート以外では、理由を返す', /フローチャートだけ/.test((await J(p, () => MDM.run('flow.routes', {}))).error));
    await setup(p, 'flowchart', [node('g', 'group_box', '準備', 60, 40, { w: 260, h: 230 }), node('a', 'rect', '調査', 110, 90), node('b', 'rect', '設計', 110, 190), node('c', 'terminal', '開始', 400, 90), node('d', 'terminal', '終了', 400, 300), link('a', 'b'), link('c', 'g'), link('g', 'd')]);
    const g = await J(p, () => MDM.run('flow.routes', {})); ck('グループ枠につないだ接続線は、枠の中の最初と最後の工程につながるものとする', g.ok && g.result.routes.length === 1 && g.result.routes[0].steps.join() === '開始,調査,設計,終了', g);
  }, [1280, 800]);

  group('経路確認: 欄の切り替えと発表表示', async (p, ck) => {
    await setup(p, 'flowchart', ANSWER); const png = await J(p, async () => { const a = await MDM.run('export.png', { route: 1 }), b = await MDM.run('export.png', { route: 1 }); return a.ok && a.result.base64 === b.result.base64; }); ck('経路の画像は、1 回目から矢印の先端まで出力する（2 回目と同じ画像）', png);
    await open(p); await card(p, 0); const on = (await mark(p)).no; await J(p, () => uiPane('outline', true)); await sleep(120); const off = (await mark(p)).no; await click(p, '#side-nav .nv[data-pane="route"]'); await sleep(150);
    const back = await mark(p), cur = await J(p, () => document.querySelectorAll('#pane-route .rt.cur').length); ck('ほかの欄から戻ると、一覧の選択と図の強調が一致する', on === 6 && off === 0 && (cur === 1 ? back.no === 6 : back.no === 0), [on, off, back.no, cur]);
    if (!cur) await card(p, 0); await J(p, () => showStart()); await sleep(300); ck('発表表示の間は、経路の強調を表示しない', (await mark(p)).no === 0 && await J(p, () => showOn())); await key(p, 'Escape'); await sleep(300); ck('発表表示を終えると、経路の強調が戻る', (await mark(p)).no === 6, (await mark(p)).no);
  }, [1280, 800]);
};
