// 一覧編集（樹状図・v9.2.0）の画面の試験。uitest.js から読み込む。
'use strict';

module.exports = function registerOrgTableGroups({ group, click, key, J, sleep }) {
  const CSV = '役職,氏名,上司\n社長,青木,\n総務部長,井上,青木\n営業部長,上田,青木\n総務課長,遠藤,井上\n経理課長,小川,井上\n営業一課長,加藤,上田\n営業二課長,木村,上田';
  const load = async (p, text) => { await J(p, async t => { hideNewModal(); const r = await MDM.run('import.text', { format: 'csv-orgchart', force: true, text: t }); if (!r.ok) throw new Error(r.error); await MDM.run('doc.set', { name: '部門別組織図' }); }, text); await sleep(120); };
  const open = async p => { await p.waitForFunction(() => uiEl('org-tools').style.display !== 'none'); if (!await J(p, () => sheetShown('org'))) await click(p, '#btn-org-sheet'); await p.waitForFunction(() => sheetShown('org') && document.querySelector('#sheet-body .tbl')); await sleep(60); };
  const table = p => J(p, async () => { const r = (await MDM.run('org.table')).result; return { rows: r.rows.map(x => [x.name, x.title, x.bossName, x.dept, x.count].join('/')), depts: r.depts.map(d => (d.dept || '未設定') + d.count).join(' '), total: r.total }; });
  const row = async (p, name) => (await table(p)).rows.find(r => r.startsWith(name + '/')) || '';
  const at = (p, who, k) => J(p, (who, k) => { const tr = [...document.querySelectorAll('#sheet-body tbody tr[data-id]')].find(r => r.querySelector('input').value === who); if (!tr) return null; const x = tr.querySelector(k === 'count' ? 'td.num' : '[data-k^="' + k + ':"]'); x.scrollIntoView({ block: 'nearest' }); const b = x.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }, who, k);
  const cell = async (p, who, k, count) => { const c = await at(p, who, k); if (!c) throw new Error('行がありません: ' + who); await p.mouse.click(c[0], c[1], { count: count || 1 }); await sleep(120); };
  const type = async (p, who, k, v) => { await cell(p, who, k, 3); await p.keyboard.type(v); };
  const button = async (p, t) => { const c = await J(p, t => { const b = [...document.querySelectorAll('#sheet-head button,.dlg-foot button')].find(x => x.textContent === t); if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, t); if (!c) throw new Error('ボタンがありません: ' + t); await p.mouse.click(c[0], c[1]); await sleep(260); };
  const boss = async (p, who, name) => { await cell(p, who, 'count'); await J(p, (who, name) => { const tr = [...document.querySelectorAll('#sheet-body tbody tr[data-id]')].find(r => r.querySelector('input').value === who), x = tr.querySelector('select'); x.focus(); x.value = [...x.options].find(o => o.textContent === name).value; x.dispatchEvent(new Event('change', { bubbles: true })); }, who, name); await sleep(220); };
  const names = p => J(p, () => S.sel.map(i => orgLabel(orgRead(S.nodes.find(n => n.id === i)))).join());
  const hi = p => J(p, () => S.hi);
  const pos = p => J(p, () => orgRows().map(r => [orgLabel(r), Math.round(r.n.x), Math.round(r.n.y)].join()));
  const badges = p => J(p, () => [...document.querySelectorAll('#g-mark text')].map(t => t.textContent).join());

  group('一覧編集: 表示と選択', async (p, ck) => {
    await load(p, CSV); ck('欄を閉じている時は、図に人数を表示しない', await badges(p) === '');
    await open(p);
    ck('見出し・説明・ボタンがある', await J(p, () => document.querySelector('#sheet-head').textContent) === '一覧編集表の変更を、図へ同時に反映行を追加行を削除Excel から貼り付けCSV 出力閉じる', await J(p, () => document.querySelector('#sheet-head').textContent));
    ck('列は 氏名・役職・上司・部門・人数', await J(p, () => [...document.querySelectorAll('#sheet-body .org-t th')].map(x => x.textContent).join()) === '氏名,役職,上司,部門,人数');
    const t = await table(p);
    ck('上司のすぐ後に部下が並び、部門と配下を含む人数を図から読み取る', JSON.stringify(t.rows) === JSON.stringify(['青木/社長//経営/7', '井上/総務部長/青木/総務部/3', '遠藤/総務課長/井上/総務部/1', '小川/経理課長/井上/総務部/1', '上田/営業部長/青木/営業部/3', '加藤/営業一課長/上田/営業部/1', '木村/営業二課長/上田/営業部/1']), t);
    ck('部門別人数と合計を表示する', await J(p, () => [...document.querySelectorAll('.org-cnt tbody tr')].map(r => r.textContent).join(' ')) === '経営1 人 総務部3 人 営業部3 人 合計7 人');
    ck('図のノードの右上に、配下を含む人数を表示する', (await badges(p)).split(',').sort().join() === '1 人,1 人,1 人,1 人,3 人,3 人,7 人', await badges(p));
    ck('7 人分の行が、スクロールなしで見える', await J(p, () => { const b = document.querySelector('#sheet-body .tbl'); return b.scrollHeight <= b.clientHeight + 1; }));
    await cell(p, '小川', 'title'); ck('行の欄を押すと、図のノードを選択する', await names(p) === '小川' && await J(p, () => document.querySelector('#sheet-body tr.cur input').value) === '小川');
    ck('表に入力している間は、簡易書式を出さない', await J(p, () => { const q = document.querySelector('.quick-fmt'); return !q || q.style.display === 'none'; }));
    const c = await J(p, () => { const b = document.querySelector('[data-nid="' + orgRows()[5].id + '"]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height * .3]; });
    await p.mouse.click(c[0], c[1]); await p.waitForFunction(() => (document.querySelector('#sheet-body tr.cur input') || {}).value === '加藤', { timeout: 3000 }).catch(() => {});   // 決まった時間を待つと、ほかの組と同時に実行した時に、選択の描画より先に確かめてしまう
    ck('図でノードを選択すると、行を強調する', await J(p, () => (document.querySelector('#sheet-body tr.cur input') || {}).value) === '加藤');
    await J(p, () => { const x = document.querySelector('[data-k="badge"]'); x.value = 'always'; x.dispatchEvent(new Event('change', { bubbles: true })); }); await button(p, '閉じる');
    ck('人数表示を「常時」にすると、欄を閉じても表示する', (await badges(p)).split(',').length === 7);
    ck('人数は PNG・SVG・印刷に入らない', await J(p, async () => { const a = (await MDM.run('export.svg')).result, b = (await MDM.run('export.printHtml')).result, s = JSON.stringify([a, b]); return s.length > 2000 && !s.includes('7 人'); }));
    ck('保存ファイルに、欄と人数が残らない', await J(p, () => { sheetOpen('org'); const h = buildSaveHtml().html, d = new DOMParser().parseFromString(h, 'text/html'); return !d.querySelector('#sheet-body').children.length && !(d.querySelector('#g-mark') || { textContent: '' }).textContent && d.querySelector('#sheet').style.display === 'none'; }));
    await J(p, () => { ui.orgBadge = 'sheet'; uiSave(); }); ck('図種を変えると、欄を閉じて入口を隠す', await J(p, async () => { await MDM.run('doc.new', { type: 'flowchart', force: true }); await new Promise(r => setTimeout(r, 120)); return !sheetShown('org') && uiEl('org-tools').style.display === 'none' && !uiEl('g-mark').textContent; }));
  });

  group('一覧編集: 値の変更', async (p, ck) => {
    await load(p, CSV); await open(p); const h0 = await hi(p), p0 = await pos(p);
    await type(p, '小川', 'title', '経理部長'); ck('確定する前は、図を変えない', await hi(p) === h0); await key(p, 'Enter'); await sleep(200);
    ck('役職を直すと、図の文字も変わる', await J(p, () => S.nodes.some(n => n.sections[0].text === '経理部長' && n.sections[1].rows[0][0] === '小川')) && await row(p, '小川') === '小川/経理部長/井上/経理部/1', await row(p, '小川'));
    ck('Enter で下の行の同じ列へ移る', await J(p, () => document.activeElement.value) === '営業部長'); ck('履歴は 1 つ増える', await hi(p) === h0 + 1);
    await key(p, 'z', 'Control'); await sleep(150); ck('表の中の Ctrl+Z 1 回で、図と表が元に戻る', await row(p, '小川') === '小川/経理課長/井上/総務部/1' && await J(p, () => document.querySelector('#sheet-body tbody tr:nth-child(4) [data-k^="title"]').value) === '経理課長');
    await key(p, 'y', 'Control'); await sleep(150); ck('Ctrl+Y でやり直す', (await row(p, '小川')).includes('経理部長')); await key(p, 'z', 'Control');
    await type(p, '小川', 'name', '小川 次郎'); await key(p, 'Escape'); ck('Esc で入力を取り消す', await hi(p) === h0 && await J(p, () => document.activeElement.value) === '小川');
    await type(p, '小川', 'name', '小川 次郎'); await key(p, 'Tab'); await sleep(200); ck('Tab で確定し、次の欄へ移る', !!await row(p, '小川 次郎') && await J(p, () => document.activeElement.dataset.k.startsWith('title:')));
    ck('文字だけの変更では、ノードの位置を変えない', JSON.stringify((await pos(p)).map(x => x.replace('小川 次郎', '小川'))) === JSON.stringify(p0));
    await cell(p, '小川 次郎', 'name'); await key(p, 'End'); await key(p, 'Delete'); await key(p, 'Backspace'); ck('欄の中の Delete・Backspace で、図のノードを消さない', await J(p, () => S.nodes.length) === 7); await key(p, 'Escape');
    await J(p, () => { document.querySelector('#sheet-body select').focus(); }); await key(p, 'Delete'); ck('上司の欄の Delete でも消さない', await J(p, () => S.nodes.length) === 7);
    // 上司
    const opts = await J(p, () => { const x = [...document.querySelectorAll('#sheet-body select')][1]; x.focus(); return [...x.options].map(o => o.textContent).join(); });
    ck('上司の候補に、本人と配下を出さない', opts === '－,青木,上田,加藤,木村', opts);
    const h1 = await hi(p); await boss(p, '遠藤', '上田');
    ck('上司を変えると、接続線を付け替えて並べ直す', await row(p, '遠藤') === '遠藤/総務課長/上田/営業部/1' && await row(p, '上田') === '上田/営業部長/青木/営業部/4' && await J(p, () => S.edges.length) === 6, await table(p));
    ck('ノードが重ならない', await J(p, () => S.nodes.every((a, i) => S.nodes.every((b, j) => i >= j || a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y))));
    ck('選択中の行が見える', await J(p, () => { const r = document.querySelector('#sheet-body tr.cur').getBoundingClientRect(), b = document.querySelector('#sheet-body .tbl').getBoundingClientRect(); return r.top >= b.top && r.bottom <= b.bottom + 1; }) && await names(p) === '遠藤');
    ck('上司の変更も Ctrl+Z 1 回', await hi(p) === h1 + 1 && await J(p, async () => { undo(); return orgRows().find(r => r.name === '遠藤').up.name; }) === '井上'); await sleep(100);
    await boss(p, '井上', '－'); ck('「－」で上司を外す', await row(p, '井上') === '井上/総務部長//総務部/3'); await J(p, () => undo()); await sleep(100);
    // 部門
    await type(p, '加藤', 'dept', '第一営業部'); await key(p, 'Enter'); await sleep(200);
    ck('部門を直すと、図の文字を変えずに持つ', (await row(p, '加藤')).endsWith('/第一営業部/1') && await J(p, () => { const n = orgRows().find(r => r.name === '加藤').n; return n.dept === '第一営業部' && !JSON.stringify(n.sections).includes('第一営業部'); }) && (await table(p)).depts === '経営1 総務部3 営業部2 第一営業部1', await table(p));
    await cell(p, '加藤', 'dept', 3); await key(p, 'Backspace'); await key(p, 'Enter'); await sleep(200); ck('部門を空欄にすると、図からの読み取りに戻る', (await row(p, '加藤')).endsWith('/営業部/1') && await J(p, () => !S.nodes.some(n => 'dept' in n)) && await J(p, () => document.querySelectorAll('#sheet-body [data-k^="dept"]')[5].value) === '営業部');
  });

  group('一覧編集: 行の追加と削除', async (p, ck) => {
    await load(p, CSV); await open(p); await cell(p, '遠藤', 'name'); await button(p, '行を追加');
    ck('［行を追加］で、選択した行の部下を追加し、氏名の欄に移る', await J(p, () => { const r = orgRows()[3]; return r.up.name === '遠藤' && !r.name && document.activeElement.dataset.k === 'name:' + r.id && S.sel[0] === r.id; }));
    await p.keyboard.type('佐藤'); await key(p, 'Tab'); await p.keyboard.type('係長'); await button(p, '行を追加');
    ck('入力の途中でボタンを押しても、入力した値とボタンの操作の両方が反映される', await row(p, '佐藤') === '佐藤/係長/遠藤/総務部/1' && await J(p, () => S.nodes.length) === 9, await table(p));
    ck('続けて追加した行は、同じ上司の部下になる', await J(p, () => { const r = orgRows().find(r => !r.name); return r.up.name === '遠藤'; }));
    ck('空の行は人数に数えない', (await table(p)).total === 8 && await row(p, '遠藤') === '遠藤/総務課長/井上/総務部/2');
    await button(p, '行を削除'); ck('［行を削除］で、選択した行のノードを削除する', await J(p, () => S.nodes.length) === 8);
    await cell(p, '井上', 'count'); const h = await hi(p); await button(p, '行を削除');
    ck('部下がいる行を削除すると、部下は残って上司なしになる', !await row(p, '井上') && await row(p, '遠藤') === '遠藤/総務課長//総務課/2' && (await J(p, () => uiEl('hint').textContent)).includes('部下 2 件は、上司なしになりました'), await table(p));
    await J(p, () => { document.activeElement.blur(); }); await key(p, 'z', 'Control'); ck('削除も Ctrl+Z 1 回で戻る', await hi(p) === h && !!await row(p, '井上'));
    await J(p, async () => { S.sel = []; render(); }); await sleep(80); await button(p, '行を追加'); ck('行を選択していない時は、上司のない行を追加する', await J(p, () => orgRows().some(r => !r.name && !r.up)));
    await J(p, async () => { await MDM.run('doc.new', { type: 'orgchart', force: true, name: '空の図' }); S.nodes = []; S.edges = []; snap(); render(); sheetOpen('org'); }); await sleep(120); ck('ノードがない図では、追加方法を案内する', (await J(p, () => document.querySelector('#sheet-body .tbl').textContent)).startsWith('ノードがありません'));
    await button(p, '行を追加'); await p.keyboard.type('一人目'); await key(p, 'Enter'); await sleep(150); ck('ノードがない図にも追加できる', (await table(p)).rows.join() === '一人目////1', await table(p));
  });

  group('一覧編集: 貼り付けと CSV', async (p, ck) => {
    await load(p, CSV); await open(p); const h = await hi(p);
    const paste = (sel, text) => J(p, (sel, text) => { const d = new DataTransfer(); d.setData('text/plain', text); const x = document.querySelector(sel); x.focus(); return x.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, sel, text);
    ck('1 つのセルの貼り付けは、入力欄に任せる', await paste('#sheet-body input', '山田\r\n') === true && await J(p, () => !uiEl('org-paste-modal')));
    ck('表の上で 2 列以上を貼り付けると、確認の窓を開く', await paste('#sheet-body input', '氏名\t役職\t上司\t部門\n青木\t社長\t\t\n遠藤\t総務課長\t上田\t\n佐藤\t主任\t遠藤\t\n高橋\t"係長\n（兼務）"\t山本\t\n') === false && await J(p, () => !!uiEl('org-paste-modal')));
    ck('確認の窓を開いただけでは、図を変えない', await hi(p) === h);
    const view = await J(p, () => [...document.querySelectorAll('.org-paste tbody tr')].map(r => [...r.cells].map(c => c.textContent).join('|')));
    ck('追加・更新・変更なしと、注意を表示する', view.length === 4 && view[0].startsWith('変更なし|青木') && view[1].startsWith('更新|遠藤') && view[2].startsWith('追加|佐藤') && view[3] === '追加|高橋|係長 （兼務）|山本||上司「山本」が見つからないため、上司は変更しない', view);
    ck('［反映］は左、［キャンセル］は右', await J(p, () => [...document.querySelectorAll('.dlg-foot button')].map(b => b.textContent).join()) === '反映,キャンセル'); await button(p, '反映');
    ck('貼り付けた表の更新と追加を、1 回の操作で反映する', await hi(p) === h + 1 && await row(p, '遠藤') === '遠藤/総務課長/上田/営業部/2' && await row(p, '佐藤') === '佐藤/主任/遠藤/営業部/1' && await row(p, '高橋') === '高橋/係長 （兼務）///1', await table(p));
    await J(p, () => { document.activeElement.blur(); undo(); }); await sleep(120); ck('Ctrl+Z 1 回で戻る', (await table(p)).total === 7);
    await button(p, 'Excel から貼り付け'); ck('貼り付け欄が空の間は、［反映］を押せない', await J(p, () => document.querySelector('.dlg-foot button').disabled));
    const set = t => J(p, t => { const x = document.querySelector('.org-paste textarea'); x.value = t; x.dispatchEvent(new Event('input', { bubbles: true })); return [...document.querySelectorAll('.org-paste th select')].map(s => s.selectedOptions[0].textContent).join() + '|' + document.querySelector('.org-paste input[type=checkbox]').checked; }, t);
    ck('見出しのない表は、氏名・役職・上司・部門の順に読む', await set('田中\t主任\t井上\n中村\t主任\t井上') === '氏名,役職,上司|false'); ck('列の順が違う見出しにも対応する', await set('部署名\t上司\t社員名\t役職名\n総務部\t井上\t田中\t主任') === '部門,上司,氏名,役職|true', await set('部署名\t上司\t社員名\t役職名\n総務部\t井上\t田中\t主任'));
    ck('コンマ区切りも読む', await set('氏名,上司\n"田中, 一",井上') === '氏名,上司|true');
    ck('循環する上司は反映しない', await set('氏名\t上司\n井上\t遠藤') === '氏名,上司|true' && await J(p, () => document.querySelector('.org-paste tbody').textContent.includes('循環') && document.querySelector('.dlg-foot button').disabled));
    await set('氏名\t役職\n<img src=x onerror="window.__x=1">\t係長'); await button(p, '反映'); await sleep(150); ck('貼り付けた文字を HTML として扱わない', await J(p, () => !window.__x && !document.querySelector('#sheet-body img,#diagram-svg img') && orgRows().some(r => r.name.startsWith('<img')))); await J(p, () => undo());
    await J(p, async () => { const r = orgRows(); await uiRun('org.setTable', { rows: [{ id: r[2].id, name: '=HYPERLINK("http://example.com")' }, { id: r[3].id, name: '小川, "次郎"' }] }); });
    const csv = await J(p, async () => { let b = null; const f = URL.createObjectURL; URL.createObjectURL = x => { b = x; return f.call(URL, x); }; HTMLAnchorElement.prototype.click = function () { window.__name = this.download; }; [...document.querySelectorAll('#sheet-head button')].find(x => x.textContent === 'CSV 出力').click(); await new Promise(r => setTimeout(r, 80)); URL.createObjectURL = f; return { bom: [...new Uint8Array(await b.arrayBuffer())].slice(0, 3).join(), text: await b.text(), name: window.__name }; });
    ck('CSV は BOM 付き UTF-8 で、一覧と同じ列と順序', csv.bom === '239,187,191' && csv.text.startsWith('氏名,役職,上司,部門,人数\r\n青木,社長,,経営,7\r\n井上,総務部長,青木,総務部,3\r\n') && csv.name === '部門別組織図_一覧.csv', csv);
    ck('式になる文字は、文字として出力する', csv.text.includes('"\'=HYPERLINK(""http://example.com"")"') && csv.text.includes('"小川, ""次郎"""'), csv.text);
    ck('出力した CSV を貼り付けると、変更なしになる', await J(p, t => { const c = orgCells(t), m = orgPasteMap(c), r = orgPastePlan(c.slice(1), m.map); return m.head && r.rows.every(x => x.kind === 'same') && r.left === 0; }, csv.text));
  });

  group('一覧編集: 命令と保存', async (p, ck) => {
    await load(p, CSV); const run = (n, a) => J(p, async (n, a) => { const r = await MDM.run(n, a); return r.ok ? r.result : { error: r.error }; }, n, a), id = async n => (await run('org.table')).rows.find(r => r.name === n).id;
    const h = await hi(p), r = await run('org.setTable', { rows: [{ ref: 'k', name: '田中', title: '経理部長', boss: '青木' }, { name: '中村', title: '主任', boss: '@k' }, { id: await id('小川'), boss: '@k', dept: '経理部' }] });
    ck('ref と氏名で上司を指定し、追加と更新をまとめて反映する', r.ids.length === 3 && await row(p, '田中') === '田中/経理部長/青木/経理部/3' && await row(p, '中村') === '中村/主任/田中/経理部/1' && await hi(p) === h + 1, [r, await table(p)]);
    const before = await J(p, () => snapData()), bad = [await run('org.setTable', { rows: [{ id: await id('田中'), boss: await id('中村') }] }), await run('org.setTable', { rows: [{ name: '追加', boss: 'いない人' }] }), await run('org.setTable', { rows: [{ id: 'nothing', name: 'x' }] }), await run('org.setTable', { rows: [{ id: await id('田中'), boss: await id('田中') }] })];
    ck('循環・見つからない上司・ない id は誤りにし、図を変えない', bad.every(b => b.error) && bad[0].error.includes('配下は指定できません') && await J(p, () => snapData()) === before, bad);
    ck('org.table は図を変えない', await J(p, async () => { const h = S.hi; await MDM.run('org.table'); return S.hi === h && MDM.list ? true : S.hi === h; }));
    ck('ほかの図種では誤りにする', await J(p, async () => { const s = JSON.stringify(docState()); await MDM.run('doc.new', { type: 'flowchart', force: true }); const r = await MDM.run('org.table'); return !r.ok && /樹状図/.test(r.error); }));
    await load(p, CSV); await run('org.setTable', { rows: [{ id: await id('加藤'), dept: '特販部' }] });
    ck('保存ファイルに部門が残り、開き直しても同じ一覧になる', await J(p, async () => { const st = extractSavedState(buildSaveHtml().html), a = JSON.stringify((await MDM.run('org.table')).result.rows.map(r => [r.name, r.dept, r.count])); importState(st, true); const b = JSON.stringify((await MDM.run('org.table')).result.rows.map(r => [r.name, r.dept, r.count])); return a === b && a.includes('特販部'); }));
    ck('細工した部門の値を、文字以外なら取り除く', await J(p, () => { const st = extractSavedState(buildSaveHtml().html), n = st.nodes.find(n => n.dept); n.dept = ['<img src=x onerror=1>']; importState(st, true); const m = S.nodes.find(x => x.id === n.id); return m.dept === undefined || typeof m.dept === 'string'; }));
    // 部門枠・部署のノード・手で動かした配置・横の向き
    await load(p, CSV); await J(p, () => { const r = orgRows()[4]; S.sel = [r.id]; orgWrapSubtree(r.id); }); await sleep(120); await J(p, () => { const g = S.nodes.find(n => n.type === 'org_group'); g.text = '販売本部'; snap(); render(); });
    ck('部門枠の名称を、枠の中の部門として読み取る', (await table(p)).depts === '経営1 総務部3 販売本部3', await table(p)); await run('org.setTable', { rows: [{ id: await id('上田'), dept: '営業本部' }] }); ck('枠の上司の部門を直すと、枠の名称が変わる', await J(p, () => S.nodes.find(n => n.type === 'org_group').text) === '営業本部');
    await load(p, CSV); await J(p, () => { const r = orgRows(); r[6].n.x += 140; r[6].n.y += 90; snap(); render(); }); const a = await pos(p); await run('org.setTable', { rows: [{ id: await id('木村'), title: '営業三課長' }, { ref: 'n', name: '新人', boss: await id('遠藤') }] }); const b = await pos(p);
    ck('手で動かした図では、追加した行のほかのノードを動かさない', a.every(x => b.includes(x)) && b.length === 8, [a, b]);
    await load(p, CSV); await J(p, () => { toggleOrientation(); autoLayout(); }); await sleep(120); await run('org.setTable', { rows: [{ id: await id('遠藤'), boss: await id('上田') }] });
    ck('横の向きでも、上司の変更で並べ直す', await J(p, () => { const r = orgRows(), e = r.find(x => x.name === '遠藤'); return !isV() && e.up.name === '上田' && e.n.x > e.up.n.x + e.up.n.w && r.every(a => r.every(b => a === b || a.n.y + a.n.h <= b.n.y || b.n.y + b.n.h <= a.n.y || a.n.x + a.n.w <= b.n.x || b.n.x + b.n.w <= a.n.x)); }));
  });

  group('一覧編集: 150 人の速度', async (p, ck) => {
    const big = ['氏名,役職,上司', '社長 太郎,社長,']; for (let i = 1; i < 150; i++) big.push('社員' + i + ',' + (i < 7 ? '第' + i + '営業部長' : i < 31 ? i + '課長' : '主任') + ',' + (i < 7 ? '社長 太郎' : i < 31 ? '社員' + (i % 6 + 1) : '社員' + (i % 24 + 7))); await load(p, big.join('\n'));
    const t = await J(p, async () => { const a = performance.now(); orgSheetToggle(); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); return [Math.round(performance.now() - a), document.querySelectorAll('#sheet-body tbody tr[data-id]').length]; }); ck('表を 1 秒以内に表示する', t[0] < 1000 && t[1] === 150, t);
    await cell(p, '社員40', 'title', 3); const k = await J(p, () => { const x = document.activeElement; let m = 0; for (let i = 0; i < 20; i++) { const a = performance.now(); x.value += 'あ'; x.dispatchEvent(new Event('input', { bubbles: true })); x.getBoundingClientRect(); m = Math.max(m, performance.now() - a); } return Math.round(m); }); ck('入力が遅れない（1 文字 50 ミリ秒以内）', k < 50, k);
    const w = await J(p, async () => { const x = document.activeElement, a = performance.now(); x.dispatchEvent(new Event('change', { bubbles: true })); while (_sheetHi !== S.hist[S.hi] || !S.nodes.some(n => n.sections && n.sections[0].text.endsWith('ああ'))) await new Promise(r => setTimeout(r, 5)); return Math.round(performance.now() - a); }); ck('確定から図と表の更新まで 1 秒以内', w < 1000, w);
    const m = await J(p, async () => { const r = orgRows(), a = performance.now(); await uiRun('org.setTable', { rows: [{ id: r.find(x => x.name === '社員60').id, boss: r.find(x => x.name === '社員3').id }] }); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); return Math.round(performance.now() - a); }); ck('上司の変更と再配置も 1 秒以内', m < 1000, m);
  });

  group('一覧編集: 同名の上司と、式とみなされる文字', async (p, ck) => {
    const paste = async text => { await J(p, t => { orgPasteOpen(t); }, text); await sleep(150); };
    await load(p, '役職,氏名,上司\n社長,青木,\n課長,井上,青木\n課長,上田,青木\n主任,鈴木,井上'); await open(p); await paste('氏名\t役職\t上司\n鈴木\t係長\t課長\n'); ck('同じ役職の上司が 2 人いる時は、変更しないことを確認の表に表示する', await J(p, () => /複数いるため/.test(document.getElementById('org-paste-modal').innerText)));
    await button(p, '反映'); await sleep(150); ck('上司を変えずに、ほかの項目だけを反映する', await row(p, '鈴木') === '鈴木/係長/井上//1' || (await row(p, '鈴木')).startsWith('鈴木/係長/井上/'), await row(p, '鈴木'));
    await load(p, '役職,氏名,上司\n社長,青木,\n主任,鈴木,青木'); await open(p); await J(p, async () => { const n = orgRows().find(r => r.name === '鈴木'); await MDM.run('org.setTable', { rows: [{ id: n.id, title: '＝1+1' }] }); });
    const csv = await J(p, async () => (await (await mdmCapture(() => orgCsvOut())).blob.text())).catch(e => String(e)); ck('全角の「＝」で始まる値も、CSV では文字として出力する', /'＝1\+1/.test(csv), csv.slice(0, 200));
    await load(p, CSV); await open(p); const hit = await J(p, () => { const g = [...document.querySelectorAll('#g-mark g,#g-mark rect')].filter(x => x.tagName === 'rect' && +x.getAttribute('height') < 30).map(x => x.getBoundingClientRect()), n = [...document.querySelectorAll('#g-nodes [data-nid]')].map(x => x.getBoundingClientRect()); return [g.length, g.filter(b => n.filter(r => r.left < b.right - 1 && r.right > b.left + 1 && r.top < b.bottom - 1 && r.bottom > b.top + 1).length > 1).length]; });
    ck('人数の札が、隣のノードに重ならない', hit[0] > 0 && hit[1] === 0, hit);
  });
};
