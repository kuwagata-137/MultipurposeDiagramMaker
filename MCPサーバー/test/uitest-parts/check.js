// 作図点検の修正案・確認済み（v9.2.0）の画面の試験。uitest.js から読み込む。
'use strict';

module.exports = function registerCheckGroups({ group, setup, node, link, click, key, st, J, sleep }) {
  // 行き止まり・到達不可・分岐・表記の指摘が 1 件ずつ出る図。at＝流れの向きの位置
  const STEPS = [['a', 'rect', '備品購入申請', 90, 0], ['b', 'rect', '申請内容の登録', 190, 1], ['c', 'diamond', '10万円以上', 290, 1], ['d', 'rect', '決裁', 400, 2], ['e', 'rect', '納品検収', 520, 1], ['f', 'rect', '支払登録', 620, 3], ['g', 'terminal', '終了', 720, 3]];
  const LINKS = [link('a', 'b'), link('b', 'c'), link('c', 'd', 'はい'), link('e', 'f'), link('f', 'g')];
  const faulty = async (p, dir, type = 'swimlane') => {
    await setup(p, type, []); await J(p, d => { if (isV() !== (d === 'v')) toggleOrientation(); }, dir);
    await J(p, async (steps, links, type) => {
      const v = isV(), lanes = type === 'swimlane'; if (lanes) while (S.lanes.length < 4) addLane();
      const r = await MDM.run('ops.apply', { ops: [...steps.map(([ref, t, text, at, l]) => Object.assign({ op: 'node.add', ref, type: t, text }, lanes ? { lane: l } : { [v ? 'x' : 'y']: 60 + l * 220 }, { [v ? 'y' : 'x']: v ? at : at * 1.5 })), ...links] });
      if (!r.ok) throw new Error(r.error); S.sel = []; render(); snap(); uiPane('check', true);
    }, STEPS, LINKS, type); await sleep(120);
  };
  const kinds = p => J(p, () => [...document.querySelectorAll('#check-list .ck:not(.done) i')].map(x => x.textContent).join());
  const card = (p, i, sel = '.m') => p.evaluate((i, s) => document.querySelectorAll('#check-list .ck:not(.done)')[i].querySelector(s).click(), i, sel).then(() => sleep(140));
  const mark = p => J(p, () => ({ red: document.querySelectorAll('#g-mark rect[stroke="#dc2626"]').length, line: [...document.querySelectorAll('#g-mark path[stroke-dasharray]')].length, text: [...document.querySelectorAll('#g-mark text')].map(t => t.textContent) }));
  const names = p => J(p, () => S.edges.map(e => [e.from, e.to].map(i => S.nodes.find(n => n.id === i).text).join('>') + (e.label ? ':' + e.label : '')));
  const confirmLast = p => p.evaluate(() => { const c = [...document.querySelectorAll('#check-list .ck:not(.done)')].at(-1); [...c.querySelectorAll('.b button')].at(-1).click(); }).then(() => sleep(120));

  for (const [dir, label] of [['v', '縦'], ['h', '横']]) for (const type of ['swimlane', 'flowchart']) group('作図点検の修正案: ' + label + ' ' + type, async (p, ck) => {
    await faulty(p, dir, type); ck('4 種類の指摘を表示する', await kinds(p) === '行き止まり,到達不可,分岐,表記', await kinds(p));
    const t = await J(p, () => document.getElementById('check-list').innerText.replace(/\s+/g, '')); ck('指摘文に工程名を表示する', ['「決裁」の後に続く工程がありません', '「納品検収」に、開始からたどれません', '「10万円以上」から出る接続線が1本だけです', '「申請内容の登録」「支払登録」で、「の登録」と「登録」が混在しています'].every(x => t.includes(x)), t);
    ck('件数を表示する', /指摘 4 件/.test(await J(p, () => document.getElementById('check-sum').textContent)));
    await card(p, 0); let m = await mark(p); ck('指摘を選択すると、該当箇所を枠で囲む', m.red >= 2 && m.text.includes('行き止まり') && m.text.includes('到達不可'), m); ck('修正案を点線で表示する', m.line === 1 && m.text.includes('修正案'), m);
    ck('選択しただけでは図を変更しない', (await names(p)).length === 5); ck('該当シェイプを選択する', await J(p, () => S.nodes.find(n => n.id === S.sel[0]).text) === '決裁');
    ck('予告の線が、ほかの工程の上を通らない', await J(p, () => { const q = document.querySelector('#g-mark path[stroke-dasharray]'), L = q.getTotalLength(), ids = ['決裁', '納品検収']; for (let i = 8; i < L - 8; i += 4) { const a = q.getPointAtLength(i); if (S.nodes.some(n => !ids.includes(n.text) && a.x > n.x && a.x < n.x + n.w && a.y > n.y && a.y < n.y + n.h)) return false; } return true; }));
    const before = await st(p); await card(p, 0, '.pri'); ck('［修正案を適用］で接続線を追加する', (await names(p)).includes('決裁>納品検収'), await names(p)); ck('解消した指摘が一覧から消える', await kinds(p) === '分岐,表記', await kinds(p));
    ck('図の上の表示が消える', (await mark(p)).red === 0); await J(p, () => undo()); await sleep(120); ck('元に戻す 1 回で、適用の前に戻る', (await st(p)).hi === before.hi && (await names(p)).length === 5 && await kinds(p) === '行き止まり,到達不可,分岐,表記'); await J(p, () => redo()); await sleep(120);
    await card(p, 0); m = await mark(p); ck('分岐の修正案に、接続線の文字を表示する', m.text.includes('修正案: いいえ'), m); await card(p, 0, '.pri'); ck('分岐の接続線を「いいえ」で追加する', (await names(p)).includes('10万円以上>納品検収:いいえ'), await names(p));
    await card(p, 0); m = await mark(p); ck('表記の修正案に、変更後の名称を表示する', m.text.includes('修正案: 申請内容登録'), m); await card(p, 0, '.pri'); ck('名称を統一する', await J(p, () => S.nodes.some(n => n.text === '申請内容登録') && !S.nodes.some(n => n.text === '申請内容の登録')));
    ck('すべて修正すると、指摘がなくなる', /指摘はありません/.test(await J(p, () => document.getElementById('check-sum').textContent)));
  });

  group('作図点検の確認済み', async (p, ck) => {
    await faulty(p, 'v'); const fp = await J(p, () => docFingerprint()), hi = (await st(p)).hi; ck('確認済みがない図では、保存する中身に項目を追加しない', !/checkOk/.test(fp));
    await confirmLast(p); ck('［確認済み］の指摘を一覧から外す', await kinds(p) === '行き止まり,到達不可,分岐', await kinds(p)); ck('確認済みの件数を表示する', await J(p, () => document.querySelector('#check-list .ol-h').textContent.includes('確認済み1 件'))); ck('履歴は 1 段', (await st(p)).hi === hi + 1);
    await click(p, '#check-list .ol-h'); ck('確認済みの一覧を開く', await J(p, () => document.querySelectorAll('#check-list .ck.done').length) === 1);
    const back = await J(p, async () => { const { html } = await buildSaveHtml(); await MDM.run('doc.new', { type: 'flowchart', name: '別の図', force: true }); S.checkOk = ['別の図の指摘']; const r = await MDM.run('doc.importHtml', { html, force: true }); return { ok: r.ok, n: S.checkOk.length }; }); await sleep(150); ck('保存して開き直しても、確認済みが残る', back.ok && back.n === 1 && await kinds(p) === '行き止まり,到達不可,分岐', back);
    await J(p, () => { if (!document.querySelector('#check-list .ck.done')) document.querySelector('#check-list .ol-h').click(); document.querySelector('#check-list .ck.done .b button').click(); }); await sleep(120); ck('［確認済みを取消］で指摘に戻す', await kinds(p) === '行き止まり,到達不可,分岐,表記' && await J(p, () => S.checkOk.length) === 0);
    await confirmLast(p); await J(p, () => undo()); await sleep(120); ck('元に戻すで、確認済みも戻る', await J(p, () => S.checkOk.length) === 0 && /表記/.test(await kinds(p)));
    await confirmLast(p); await J(p, async () => { await MDM.run('doc.new', { type: 'flowchart', name: '別の図', force: true }); }); ck('新しい図に確認済みを引き継がない', await J(p, () => S.checkOk.length) === 0);
  });

  group('作図点検の表示と書き出し', async (p, ck) => {
    await faulty(p, 'v'); await card(p, 0); ck('書き出しに点検の表示が入らない', await J(p, async () => { const r = await MDM.run('export.svg', {}); const t = JSON.stringify(r); return r.ok && !t.includes('行き止まり') && !t.includes('修正案'); }));
    ck('保存ファイルに点検の表示が入らない', await J(p, async () => { const d = new DOMParser().parseFromString((await buildSaveHtml()).html, 'text/html'); return !d.querySelector('#g-mark').childNodes.length && !d.querySelector('#check-list').childNodes.length; }));
    ck('点検の表示中は、簡易書式を表示しない', await J(p, () => !document.querySelector('.quick-fmt') || document.querySelector('.quick-fmt').style.display === 'none'));
    await J(p, () => { S.sel = [S.nodes[0].id]; render(); }); await sleep(120); ck('ほかのシェイプを選択すると、表示が消える', (await mark(p)).red === 0 && await J(p, () => !document.querySelector('#check-list .ck.cur')));
    await card(p, 0); await click(p, '.nv[data-pane="check"]'); await sleep(120); ck('欄を閉じると、表示が消える', (await mark(p)).red === 0);
    await setup(p, 'flowchart', [node('a', 'rect', '<img src=x onerror=window.hit=1>', 60, 60), node('b', 'rect', 'B', 60, 160), node('c', 'rect', 'C', 60, 260), link('a', 'b')]); await J(p, () => uiPane('check', true)); await sleep(100); await card(p, 0); ck('名称の中の HTML を実行しない', await J(p, () => !window.hit && !document.querySelector('#check-list img')));
  });

  group('作図点検の修正案の種類', async (p, ck) => {
    const find = kind => J(p, k => { const f = diagramCheck().find(x => x.kind === k); return f && { key: f.key, message: f.message, fix: f.fix ? f.fix.text : '' }; }, kind), fix = async kind => { const f = await find(kind); return J(p, keys => MDM.run('doc.fixFindings', { keys }), [f.key]); };
    const V = async (ops, type = 'flowchart') => { await setup(p, type, ops); await J(p, () => { if (!isV()) toggleOrientation(); }); };
    await V([node('a', 'rect', '受付', 60, 60), node('b', 'rect', '確認', 60, 160), node('c', 'rect', '登録', 60, 260), node('x', 'rect', '照合', 260, 190), link('a', 'b'), link('b', 'c')]);
    ck('接続線のない工程は、前後の間に接続する', (await find('未接続')).fix === '「確認」と「登録」の間に接続', await find('未接続')); await fix('未接続'); ck('前後の間に接続した結果', (await names(p)).join() === '受付>確認,確認>照合,照合>登録', await names(p));
    await V([node('a', 'rect', '受付', 60, 60), node('b', 'diamond', '判定', 40, 160), node('c', 'rect', '登録', 60, 300), node('d', 'rect', '却下', 300, 300), node('e', 'terminal', '終了', 60, 420), link('a', 'b'), link('b', 'c', '可'), link('b', 'd'), link('c', 'e'), link('d', 'e')]);
    ck('文字のない分岐に、対になる文字を提案する', (await find('分岐')).fix === '接続線に「否」を入力', await find('分岐')); await fix('分岐'); ck('分岐の文字を入力した結果', (await names(p)).includes('判定>却下:否'));
    await V([node('a', 'rect', '受付', 60, 60), node('b', 'rect', '確認', 70, 75), node('c', 'rect', '登録', 60, 240), link('a', 'b'), link('b', 'c')]);
    ck('重なりは、以降の工程を移動して解消する', /以降の工程を移動/.test((await find('重なり')).fix)); await fix('重なり'); ck('重なりがなくなり、順序が変わらない', !(await find('重なり')) && await J(p, () => { const [a, b, c] = S.nodes; return a.y + a.h < b.y && b.y + b.h < c.y; }));
    await setup(p, 'swimlane', [node('a', 'rect', '受付', undefined, 90, { lane: 0 }), node('b', 'rect', '確認', undefined, 190, { lane: 1 }), link('a', 'b')]); await J(p, () => { const n = S.nodes[1]; n[isV() ? 'x' : 'y'] -= 60; snap(); render(); });
    ck('レーンからのはみ出しは、レーンの中へ移動する', /の中へ移動/.test((await find('配置') || {}).fix || ''), await find('配置')); await fix('配置'); ck('はみ出しがなくなる', !(await find('配置')));
    await V([node('a', 'rect', 'データ登録', 60, 60), node('b', 'rect', 'デ−タ確認', 60, 160), node('c', 'rect', 'ＩＤ発行', 60, 260), node('d', 'rect', 'ID発行', 60, 360), node('e', 'rect', 'サーバー確認', 60, 460), node('f', 'rect', 'サーバ停止', 60, 560), link('a', 'b'), link('b', 'c'), link('c', 'd'), link('d', 'e'), link('e', 'f')]);
    const w = await J(p, () => diagramCheck().filter(x => x.kind === '表記').map(x => x.message + '→' + (x.fix || {}).text)); ck('全角と半角、長音記号の有無を指摘する', w.some(x => x.includes('「ＩＤ発行」と「ID発行」')) && w.some(x => x.includes('「サーバー」と「サーバ」') && x.includes('「サーバー」に統一')), w);
    await V([node('a', 'rect', '見積書を作成する', 60, 60), node('b', 'rect', '発注登録', 60, 160), node('c', 'rect', '納品検収', 60, 260), link('a', 'b'), link('b', 'c')]); await fix('表記'); ck('文末の「する」を統一する', await J(p, () => S.nodes[0].text) === '見積書の作成', await J(p, () => S.nodes[0].text));
  });

  group('作図点検の判定範囲', async (p, ck) => {
    const count = () => J(p, () => diagramCheck().filter(x => x.kind === '行き止まり' || x.kind === '到達不可').map(x => x.kind + x.message));
    await setup(p, 'flowchart', [node('a', 'terminal', '開始', 60, 60), node('b', 'rect', '受付', 60, 160), node('c', 'terminal', '終了', 60, 260), node('x', 'rect', '月次集計', 400, 90), node('y', 'rect', '報告', 400, 190), node('g', 'group_box', '月次の手順', 360, 40, { w: 200, h: 220 }), link('a', 'b'), link('b', 'c'), link('x', 'y')]);
    ck('グループ枠の中で完結する流れは、独立した手順とみなす', (await count()).length === 0, await count());
    await J(p, () => { S.nodes = S.nodes.filter(n => n.type !== 'group_box'); snap(); }); ck('グループ枠がなければ、到達不可と行き止まりを指摘する', (await count()).length === 2, await count());
    await setup(p, 'flowchart', [node('a', 'terminal', '開始', 60, 60), node('b', 'diamond', '判定', 40, 160), node('c', 'rect', '登録', 60, 300), node('d', 'terminal', '終了', 60, 400), link('a', 'b'), link('b', 'c', 'はい'), link('c', 'b', 'いいえ'), link('b', 'd', '完了')]); ck('繰り返しのある流れを、誤って指摘しない', (await count()).length === 0, await count());
    for (const t of ['er', 'orgchart', 'mindmap', 'gantt', 'sequence', 'uml']) { await setup(p, t, []); await J(p, () => uiPane('check', true)); const r = await J(p, () => diagramCheck().every(x => x.key && x.ids)); ck('ほかの図種でも点検できる: ' + t, r); }
    await faulty(p, 'v'); const c = await J(p, async () => { const a = await MDM.run('doc.check', {}), keys = a.result.findings.map(x => x.key), fixed = await MDM.run('doc.fixFindings', { keys }), b = await MDM.run('doc.check', {}); return { n: keys.length, fixes: a.result.findings.every(x => typeof x.fix === 'string'), fixed: fixed.result, left: b.result.findings.length, bad: (await MDM.run('doc.fixFindings', { keys: ['ない'] })).ok }; });
    ck('命令で一覧の取得と修正ができる', c.n === 4 && c.fixes && c.left === 0 && c.fixed.applied.length === 3 && c.bad === false, c); await J(p, () => undo()); ck('命令 1 回は、元に戻す 1 回で戻る', await J(p, () => diagramCheck().length) === 4);
    const k = await J(p, async () => { const key = diagramCheck()[0].key, r = await MDM.run('doc.confirmFindings', { keys: [key] }), a = await MDM.run('doc.check', {}), b = await MDM.run('doc.check', { all: true }); return [r.result.confirmed, a.result.findings.length, b.result.findings.length, a.result.confirmed]; }); ck('命令で確認済みにできる', k.join() === '1,3,4,1', k);
  });
};
