// 全体監査（v9.2.4）の保留の指摘 D-1・D-2 の修正（v9.2.6）の画面の試験。uitest.js から読み込む
//   上書き保存で書く直前に、保存先のファイルがほかで変更されていないかを確かめる。
//   保存先は代役（Node 側の Map を「ディスク」とし、同じブラウザの 2 つのページが同じ「ディスク」を読み書きする）
'use strict';
const fs = require('fs'), path = require('path');
const { pathToFileURL } = require('url');

module.exports = function registerAuditFixGroups6({ group, setup, node, link, key, idOf, at, J, sleep, TMP }) {
  const FLOW = [node('a', 'rect', '申請', 60, 120), node('b', 'rect', '承認', 60, 260), link('a', 'b')];
  const TAG = '<script id="swimlane-state">';
  const stateOf = html => { if (!html) return null; const i = html.lastIndexOf(TAG), j = html.indexOf(';</scr' + 'ipt>', i); if (i < 0 || j < 0) return null; return JSON.parse(html.slice(i + TAG.length + 'window.__SWIMLANE_STATE__='.length, j)); };
  const texts = html => { const s = stateOf(html); return s ? s.nodes.map(n => n.text).join('|') : ''; };
  // 保存先の代役を入れる。_readFail＝ファイルを読めない
  const mount = async (p, disk, log) => {
    await p.exposeFunction('diskRead', n => disk.has(n) ? disk.get(n) : null);
    await p.exposeFunction('diskWrite', (n, t) => { disk.set(n, t); log.push(n); });
    await J(p, () => {
      window._pickSave = null; window._pickOpen = null; window._pickLog = []; window._readFail = false;
      window._mk = name => ({ name, kind: 'file', getFile: async () => { if (window._readFail) throw new DOMException('x', 'NotReadableError'); const t = await diskRead(name); if (t == null) throw new DOMException('x', 'NotFoundError'); return new File([t], name); },
        queryPermission: async () => 'granted', requestPermission: async () => 'granted', isSameEntry: async o => !!o && o.name === name,
        createWritable: async () => { let buf = ''; return { write: async t => { buf = typeof t === 'string' ? t : await t.text(); }, close: async () => { await diskWrite(name, buf); }, abort: async () => {} }; } });
      window.showSaveFilePicker = async o => { window._pickLog.push('save'); if (window._pickSave === 'abort') throw new DOMException('x', 'AbortError'); return window._mk(window._pickSave || o.suggestedName || 'x.html'); };
      window.showOpenFilePicker = async () => { window._pickLog.push('open'); if (!window._pickOpen) throw new DOMException('x', 'AbortError'); return [window._mk(window._pickOpen)]; };
    });
  };
  // 同じブラウザに、もう 1 つのページ（タブ）を開く
  const tab = async (p, url) => {
    const q = await p.browserContext().newPage(); q._errs = [];
    await (await q.createCDPSession()).send('Emulation.setFocusEmulationEnabled', { enabled: true });
    q.on('pageerror', e => q._errs.push(e.message)); q.on('dialog', d => d.accept().catch(() => {})); await q.setViewport({ width: 1440, height: 860 });
    await q.goto(url || p.url(), { waitUntil: 'load', timeout: 60000 }); await q.waitForFunction(() => window.MDM); return q;
  };
  const openFile = async (p, name) => { await J(p, n => { hideNewModal(); window._pickOpen = n; return openImportFile(true); }, name); await sleep(400); };
  const saveAs = async (p, name) => { await J(p, n => { window._pickSave = n; return saveAsWithPicker(); }, name); await sleep(300); };
  // 実際のダブルクリックと入力で、シェイプの文字を変える
  const rename = async (p, from, to) => { const c = await at(p, from); await p.mouse.click(c[0], c[1], { count: 2, delay: 40 }); await sleep(400); await key(p, 'a', 'Control'); await p.keyboard.type(to); await key(p, 'Enter'); await sleep(250); };
  const ctrlS = async p => { await key(p, 's', 'Control'); await sleep(600); };
  const dlg = p => J(p, () => { const m = document.getElementById('save-changed-modal'); if (!m) return null; const a = document.activeElement;
    return { title: m.querySelector('.dlg-head').textContent, body: m.querySelector('.dlg-body').textContent, buttons: [...m.querySelectorAll('.dlg-foot button')].map(b => b.textContent).join('|'), focus: a && m.contains(a) ? a.textContent : '' }; });
  const press = async (p, label) => { const c = await J(p, t => { const b = [...document.querySelectorAll('#save-changed-modal .dlg-foot button')].find(x => x.textContent === t); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, label); if (!c) throw new Error('ボタンがありません: ' + label); await p.mouse.click(c[0], c[1]); await sleep(600); };
  const said = p => J(p, () => document.getElementById('toast').textContent + '／' + document.getElementById('hint').textContent);
  const dirty = p => J(p, () => isDirty());

  // ── D-1: 同じファイルを 2 つのタブで開いて、順に上書き保存する ──
  group('監査の修正6: 2 つのタブの上書き保存', async (p, ck) => {
    const disk = new Map(), log = [], F = '共有.html';
    await setup(p, 'swimlane', FLOW); await mount(p, disk, log); await saveAs(p, F);
    const q = await tab(p); await mount(q, disk, log); await openFile(q, F);
    ck('準備: 2 つのタブが、同じファイルを上書き先にしている', await J(p, () => fileHandle && fileHandle.name) === F && await J(q, () => fileHandle && fileHandle.name) === F && texts(disk.get(F)) === '申請|承認', [texts(disk.get(F))]);
    // タブ 1 で変更して保存（2 回）。自分の保存の後は、窓を出さない
    await p.bringToFront(); let n = log.length; await rename(p, '申請', 'タブ1の変更'); await ctrlS(p);
    ck('自分が保存したファイルへの上書き保存は、窓を出さずに書く', !await dlg(p) && log.length === n + 1 && texts(disk.get(F)) === 'タブ1の変更|承認' && !await dirty(p), [await dlg(p), log.length - n, texts(disk.get(F))]);
    n = log.length; await rename(p, '承認', 'タブ1の変更2'); await ctrlS(p);
    ck('続けて保存しても、窓を出さない', !await dlg(p) && log.length === n + 1 && texts(disk.get(F)) === 'タブ1の変更|タブ1の変更2', [await dlg(p), texts(disk.get(F))]);
    // タブ 2（開いた時のまま）で変更して保存
    await q.bringToFront(); n = log.length; await rename(q, '承認', 'タブ2の変更'); await ctrlS(q); let d = await dlg(q);
    ck('後から保存するタブに、「ほかで変更されています」の窓が出て、まだ書かない', !!d && d.title === 'このファイルは、ほかで変更されています' && /上書きすると、その変更は消えます/.test(d.body) && d.body.includes(F) && log.length === n && texts(disk.get(F)) === 'タブ1の変更|タブ1の変更2', [d, log.length - n]);
    ck('ボタンは左から［上書きする］［名前をつけて保存］［キャンセル］。開いた時のフォーカスは［キャンセル］', !!d && d.buttons === '上書きする|名前をつけて保存|キャンセル' && d.focus === 'キャンセル', d);
    await key(q, 'Enter'); await sleep(500);
    ck('Enter では上書きしない（窓を閉じ、未保存のまま）', !await dlg(q) && log.length === n && await dirty(q) && /保存を中止しました/.test(await said(q)), [await dlg(q), log.length - n, await said(q)]);
    await ctrlS(q); const again = !!await dlg(q); await key(q, 'Escape'); await sleep(400);
    ck('もう一度保存すると窓が出て、Esc で書かずに閉じる', again && !await dlg(q) && log.length === n && await dirty(q) && texts(disk.get(F)) === 'タブ1の変更|タブ1の変更2', [again, log.length - n]);
    await ctrlS(q); await press(q, 'キャンセル');
    ck('［キャンセル］で書かずに閉じる', !await dlg(q) && log.length === n && await dirty(q));
    // 名前をつけて保存
    await J(q, () => { window._pickSave = '別名.html'; window._pickLog = []; }); await ctrlS(q); await press(q, '名前をつけて保存');
    ck('［名前をつけて保存］で保存画面へ進み、選んだファイルに書く。元のファイルは変えない', await J(q, () => window._pickLog.join()) === 'save' && texts(disk.get('別名.html')) === '申請|タブ2の変更' && texts(disk.get(F)) === 'タブ1の変更|タブ1の変更2' && await J(q, () => fileHandle.name) === '別名.html' && !await dirty(q), [await J(q, () => window._pickLog.join()), texts(disk.get('別名.html')), texts(disk.get(F))]);
    n = log.length; await rename(q, '申請', 'タブ2の変更2'); await ctrlS(q);
    ck('名前をつけて保存した後の上書き保存は、窓を出さない', !await dlg(q) && log.length === n + 1 && texts(disk.get('別名.html')) === 'タブ2の変更2|タブ2の変更');
    // 上書きする
    await openFile(q, F); await p.bringToFront(); await rename(p, 'タブ1の変更', 'タブ1の変更3'); await ctrlS(p);
    await q.bringToFront(); n = log.length; await rename(q, 'タブ1の変更2', 'タブ2が上書き'); await ctrlS(q); d = await dlg(q); await press(q, '上書きする');
    ck('［上書きする］で、このタブの図を書く', !!d && !await dlg(q) && log.length === n + 1 && texts(disk.get(F)) === 'タブ1の変更|タブ2が上書き' && !await dirty(q) && /上書き保存しました/.test(await said(q)), [d, log.length - n, texts(disk.get(F)), await said(q)]);
    n = log.length; await rename(q, 'タブ1の変更', 'タブ2の次の変更'); await ctrlS(q);
    ck('上書きした後の次の保存では、窓が出ない', !await dlg(q) && log.length === n + 1 && texts(disk.get(F)) === 'タブ2の次の変更|タブ2が上書き', [await dlg(q), texts(disk.get(F))]);
    // タブ 1 は、タブ 2 が上書きした後に保存する
    await p.bringToFront(); n = log.length; await rename(p, 'タブ1の変更3', 'タブ1の変更4'); await ctrlS(p); const d1 = !!await dlg(p); await key(p, 'Escape'); await sleep(300);
    ck('先に保存したタブも、ほかのタブが上書きした後は窓が出る', d1 && log.length === n);
    // 中身が同じまま書き直された時（同期のソフトなど）と、比べられない時は、これまでどおり保存する
    disk.set(F, disk.get(F).replace('</html>', '</html>\n<!-- 同期 -->')); n = log.length; await q.bringToFront(); await rename(q, 'タブ2の次の変更', '同期の後'); await ctrlS(q);
    ck('図のデータが同じまま書き直されたファイルには、窓を出さない', !await dlg(q) && log.length === n + 1 && texts(disk.get(F)) === '同期の後|タブ2が上書き', [await dlg(q), log.length - n]);
    await p.bringToFront(); n = log.length; await J(p, () => { window._readFail = true; }); await ctrlS(p);
    ck('ファイルを読めない時は、これまでどおり保存する', !await dlg(p) && log.length === n + 1 && texts(disk.get(F)).startsWith('タブ1の変更4') && !await dirty(p), [await dlg(p), log.length - n, await said(p)]);
    await J(p, () => { window._readFail = false; }); disk.set(F, ''); n = log.length; await q.bringToFront(); await rename(q, '同期の後', '空の後'); await ctrlS(q);
    ck('ファイルが空（図のデータが無い）の時も、これまでどおり保存する', !await dlg(q) && log.length === n + 1 && texts(disk.get(F)) === '空の後|タブ2が上書き', [await dlg(q), log.length - n]);
    // 「保存していない変更があります」の窓の［上書き保存］から
    await p.bringToFront(); await rename(p, 'タブ1の変更4', 'タブ1の変更5'); n = log.length; await J(p, () => guardDiscard('試験', () => { window._went = true; })); await sleep(200);
    const c = await J(p, () => { const r = document.getElementById('save4-over').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); await p.mouse.click(c[0], c[1]); await sleep(600);
    const top = await J(p, () => { const b = [...document.querySelectorAll('#save-changed-modal .dlg-foot button')].at(-1); if (!b) return false; const r = b.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b; });
    await key(p, 'Escape'); await sleep(400);
    ck('「保存していない変更があります」の窓から上書き保存した時も、手前に窓が出て、取りやめると先へ進まない', top && !await dlg(p) && log.length === n && !await J(p, () => window._went) && await J(p, () => getComputedStyle(document.getElementById('save4-modal')).display) === 'flex', [top, log.length - n]);
    await J(p, () => save4Pick('cancel'));
    ck('2 つ目のタブで、画面のエラーが0件', q._errs.length === 0, q._errs); await q.close().catch(() => {});
  });

  // ── 編集中の Ctrl+S ──
  group('監査の修正6: 編集中の保存と、ほかでの変更', async (p, ck) => {
    const disk = new Map(), log = [], F = '共有.html';
    await setup(p, 'swimlane', FLOW); await mount(p, disk, log); await saveAs(p, F);
    const q = await tab(p); await mount(q, disk, log); await openFile(q, F);
    await p.bringToFront(); await rename(p, '申請', 'タブ1の変更'); await ctrlS(p);
    await q.bringToFront(); const n = log.length, c = await at(q, '承認'); await q.mouse.click(c[0], c[1], { count: 2, delay: 40 }); await sleep(400); await key(q, 'a', 'Control'); await q.keyboard.type('編集中'); await ctrlS(q);
    const open = () => J(q, () => svgEditorActive());
    ck('文字の編集中の Ctrl+S でも窓が出て、編集欄は開いたまま', !!await dlg(q) && await open() && log.length === n, [await dlg(q), await open(), log.length - n]);
    await key(q, 'Escape'); await sleep(400); await q.keyboard.type('の続き');
    ck('Esc で書かずに閉じ、続けて打った文字が編集欄に入る', !await dlg(q) && await open() && log.length === n && await J(q, () => (uiEl('svg-editor').querySelector('textarea,input') || {}).value) === '編集中の続き', [await open(), await J(q, () => (uiEl('svg-editor').querySelector('textarea,input') || {}).value)]);
    await ctrlS(q); await press(q, '上書きする'); await q.keyboard.type('X'); await key(q, 'Enter'); await sleep(200);
    ck('［上書きする］で入力中の文字を保存し、編集を続けられる', log.length === n + 1 && texts(disk.get(F)) === '申請|編集中の続き' && await J(q, () => S.nodes.map(x => x.text).join('|')) === '申請|編集中の続きX', [log.length - n, texts(disk.get(F)), await J(q, () => S.nodes.map(x => x.text).join('|'))]);
    // 図を別の図に置き換えた後は、前のファイルの基準を残さない
    await J(q, () => MDM.run('doc.new', { type: 'flowchart', name: '別の図', force: true })); await sleep(200);
    ck('新しい図にした後は、基準が無く、上書き先も無い', await J(q, () => saveKnown === null && fileHandle === null));
    ck('2 つ目のタブで、画面のエラーが0件', q._errs.length === 0, q._errs); await q.close().catch(() => {});
  });

  // ── D-2: 同じ名前の写しを別のフォルダーで開き、原本へ上書きする ──
  group('監査の修正6: 写しを開いて原本へ上書き', async (p, ck) => {
    const disk = new Map(), log = [], F = '備品購入フロー.html';
    await setup(p, 'swimlane', FLOW); await mount(p, disk, log); await saveAs(p, F);
    const copy = disk.get(F), dir = fs.mkdtempSync(path.join(TMP, 'copy-')), file = path.join(dir, F); fs.writeFileSync(file, copy);
    // 原本は、写しを作った後に変更されている（docId は同じ）
    disk.set(F, copy.split('申請').join('原本だけにある工程'));
    const q = await tab(p, pathToFileURL(file).href); await mount(q, disk, log); await sleep(300);
    // このブラウザが、同じ図（docId）の保存先として、元のフォルダーのファイルを覚えている状態にする
    await J(q, n => { hideBind(); window.fhLoad = async () => window._mk(n); fileHandleTried = false; fileHandle = null; return askBindSaveTarget(); }, F); await sleep(300);
    const yes = await J(q, () => { const r = document.getElementById('bind-yes').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, document.getElementById('bind-yes').textContent]; }); await q.mouse.click(yes[0], yes[1]); await sleep(500);
    ck('準備: 写しを開き、［このファイルに上書きする］で原本が上書き先になる', yes[2] === 'このファイルに上書きする' && await J(q, () => fileHandle && fileHandle.name) === F && texts(disk.get(F)) === '原本だけにある工程|承認', [yes[2], texts(disk.get(F))]);
    let n = log.length; await rename(q, '承認', '写しに加えた変更'); await ctrlS(q); const d = await dlg(q);
    ck('写しから原本へ上書きする時に、窓が出て、原本を変えない', !!d && d.focus === 'キャンセル' && log.length === n && texts(disk.get(F)) === '原本だけにある工程|承認', [d, log.length - n, texts(disk.get(F))]);
    await key(q, 'Escape'); await sleep(300); ck('取りやめた後も、開いていた写しは変わらない', fs.readFileSync(file, 'utf8') === copy && await dirty(q));
    // 原本が、写しを開いた時の中身と同じ時は、窓を出さない
    disk.set(F, copy); n = log.length; await ctrlS(q);
    ck('原本が写しと同じ中身の時は、窓を出さずに上書きする', !await dlg(q) && log.length === n + 1 && texts(disk.get(F)) === '申請|写しに加えた変更' && !await dirty(q), [await dlg(q), log.length - n, texts(disk.get(F))]);
    ck('2 つ目のタブで、画面のエラーが0件', q._errs.length === 0, q._errs); await q.close().catch(() => {});
  });
};
