// 自動バックアップ（v9.2.0）の画面の試験。uitest.js から読み込む。5 分の待ちは、時計の関数 keepTick を直接呼んで短くする
'use strict';

module.exports = function registerBackupGroups({ group, setup, node, link, key, click, J, sleep, TMP }) {
  const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
  const FLOW = [node('a', 'rect', '申請', 60, 120), node('b', 'rect', '承認', 60, 260), link('a', 'b')];
  const rows = p => J(p, async () => { await _keepQ; return keepNow.rows.map(r => (r.kind === 'save' ? '保存' : '自動') + ':' + r.what); });
  const tick = p => J(p, async () => { keepTick(); await _keepQ; });
  const act = p => J(p, () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(async () => { await _keepQ; r(); }))));
  const ops = (p, list) => J(p, async list => { const r = await MDM.run('ops.apply', { ops: list }); if (!r.ok) throw new Error(r.error); }, list);
  const now = p => J(p, () => ({ s: JSON.stringify(docState()), h: S.hist.length, hi: S.hi, dirty: isDirty(), title: document.title, doc: S.docId, sel: S.sel.join() }));
  const same = (a, b) => Object.keys(a).filter(k => a[k] !== b[k]);
  // 保存画面の差し替え。書いた中身は window._saved に残る
  const picker = p => J(p, () => { window._saved = []; window._pick = 'a.html'; window.showSaveFilePicker = async o => { const name = window._pick || o.suggestedName; window._asked = o.suggestedName; if (window._cancel) throw new DOMException('x', 'AbortError');
    return { name, kind: 'file', getFile: async () => new File([window._saved.at(-1) || ''], name), queryPermission: async () => 'granted', requestPermission: async () => 'granted', isSameEntry: async () => false, createWritable: async () => ({ write: async t => window._saved.push(typeof t === 'string' ? t : await t.text()), close: async () => {} }) }; }; });
  const open = async p => { if (!await J(p, () => paneShown('backup'))) await click(p, '.nv[data-pane="backup"]'); await p.waitForSelector('#pane-backup .kp-sw'); await sleep(150); };
  const view = async (p, i) => { await open(p); const b = (await p.$$('.kp-row'))[i]; await b.click(); await p.waitForSelector('#fig-view'); await sleep(120); };

  group('自動バックアップ: 保管と一覧', async (p, ck) => {
    await setup(p, 'swimlane', []); await tick(p); ck('白紙の図は保管しない', (await rows(p)).length === 0);
    await open(p); ck('保管した図がない時は、保管の時期を説明する', await J(p, () => document.getElementById('pane-backup').textContent.includes('保管した図はありません') && document.getElementById('side-title').textContent === '自動バックアップ'));
    await ops(p, FLOW); await tick(p); await tick(p); ck('5 分ごとに保管し、同じ中身は 2 回保管しない', (await rows(p)).join('|') === '自動:シェイプ 2 件・接続線 1 件を追加' || (await rows(p)).length === 1, await rows(p));
    await ops(p, [node('c', 'rect', '登録', 60, 400), node('d', 'doc', '伝票', 240, 400)]); await tick(p); ck('追加した件数を要約する', (await rows(p))[0] === '自動:シェイプ 2 件を追加', await rows(p));
    await ops(p, [{ op: 'lane.add', name: '経理課' }]); await tick(p); ck('レーンの追加は、レーンの名称を表示する', (await rows(p))[0] === '自動:レーン「経理課」を追加', await rows(p));
    await J(p, () => { S.edges[0].label = '承認'; snap(); render(); }); await tick(p); ck('接続線の変更を要約する', (await rows(p))[0] === '自動:接続線 1 件を変更', await rows(p));
    ck('一覧に「今日」の見出しと時刻と札を表示する', await J(p, () => document.querySelector('.kp-day').textContent === '今日' && /^\d+:\d\d$/.test(document.querySelector('.kp-row b').textContent) && document.querySelector('.kp-tag').textContent === '自動'));
    await click(p, '.swt'); await ops(p, [node('e', 'rect', '追加', 60, 520)]); const n = (await rows(p)).length; await tick(p);
    ck('スイッチを切ると、5 分ごとの保管をしない', (await rows(p)).length === n && await J(p, () => ui.keepAuto === false && JSON.parse(localStorage.getItem('mdm-ui')).keepAuto === false)); await click(p, '.swt');
    await tick(p); ck('スイッチを入れると、保管を再開する', (await rows(p)).length === n + 1);
    await J(p, () => { S.drag = { id: 'x' }; keepTick(); S.drag = null; clearTimeout(_keepWait); }); ck('ドラッグの途中では保管しない', (await rows(p)).length === n + 1);
    ck('縮小画像を保管する', await J(p, async () => { const d = await keepTx('readonly', s => keepAsk(s('docs').getAll())); return d.length === 1 && /^data:image\/webp/.test(d[0].thumb) && d[0].thumb.length > 1500; }));
  });

  group('自動バックアップ: 保存との関係', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await picker(p); await J(p, () => saveAsWithPicker()); await act(p);
    ck('名前をつけて保存した時に保管する', (await rows(p))[0] === '保存:名前をつけて保存', await rows(p));
    await ops(p, [node('c', 'rect', '登録', 60, 400)]); await tick(p); await J(p, () => overwriteSave()); await act(p);
    ck('上書き保存は、中身が同じ自動保管の行を［保存］に変える', (await rows(p)).join('|') === '保存:上書き保存|保存:名前をつけて保存', await rows(p));
    const id = await J(p, () => keepNow.id); await J(p, () => { window._pick = 'b.html'; return saveAsWithPicker(); }); await act(p);
    ck('別のファイルに保存しても、前の履歴を続けて表示する', await J(p, () => keepNow.id) !== id && (await rows(p)).length === 3, await rows(p));
    const html = await J(p, () => window._saved.at(-1)), f = path.join(TMP, 'keep-b.html'); fs.writeFileSync(f, html);
    ck('保存した HTML に、欄の中身を残さない', !html.includes('class="kp-row') && !html.includes('id="fig-view"'));
    await p.goto(pathToFileURL(f).href, { waitUntil: 'load' }); await p.waitForFunction(() => window.MDM); await sleep(200); await act(p);
    ck('保存したファイルを開くと、履歴が続く', (await rows(p)).length === 3, await rows(p));
    await setup(p, 'flowchart', FLOW); await act(p); await tick(p); ck('新しい図には、前の図の履歴を表示しない', (await rows(p)).length === 1, await rows(p));
  });

  group('自動バックアップ: 表示中の図', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await tick(p); await ops(p, [node('c', 'rect', '登録', 60, 400), { op: 'lane.add', name: '経理課' }]); await tick(p); await J(p, () => { S.sel = [S.nodes[0].id]; render(); });
    const a = await now(p); await view(p, 1); const b = await now(p); ck('表示しても、図・履歴・選択・未保存の判定・題名を変えない', !same(a, b).length, same(a, b));
    ck('帯に日時とボタン 3 つを表示する', await J(p, () => /^\d+月\d+日 \d+:\d\d の図を表示中/.test(document.querySelector('.fv-band').innerText) && [...document.querySelectorAll('.fv-act button')].map(x => x.textContent).join() === 'この図に戻す,別名で保存,閉じる'));
    ck('その時点の図を表示する', await J(p, () => { const t = document.querySelector('.fv-fig').textContent; return t.includes('承認') && !t.includes('登録') && !t.includes('経理課'); }));
    ck('id が重複しない', await J(p, () => { const c = {}; document.querySelectorAll('[id]').forEach(x => { c[x.id] = (c[x.id] || 0) + 1; }); return Object.values(c).every(n => n === 1); }));
    await p.mouse.click(700, 400); for (const k of ['Delete', 'Backspace', 'ArrowRight', 'F2']) await key(p, k); for (const k of ['z', 'y', 'v', 'x', 'd', 'g', 'a', 's', 'p', 'k', 'f']) await key(p, k, 'Control');
    await J(p, () => { for (const t of ['paste', 'copy', 'cut']) document.body.dispatchEvent(new ClipboardEvent(t, { bubbles: true, cancelable: true, clipboardData: new DataTransfer() })); });
    await click(p, '#btn-align'); await click(p, '#btn-save'); const c = await now(p); ck('キー・貼り付け・見出しバーのボタンで、図を変えられない', !same(a, c).length && !await J(p, () => uiModalOpen()), same(a, c));
    ck('止めた時に、理由を知らせる', await J(p, () => document.getElementById('hint').textContent.includes('表示中は編集できません')));
    await click(p, '#app-title-bar [aria-label="拡大"]'); ck('［拡大］は、表示中の図の倍率を変える', await J(p, () => _fv.z > 1 && zoomLevel === 1 && document.getElementById('zoom-label').textContent === Math.round(_fv.z * 100) + '%'));
    await key(p, 'Escape'); ck('Esc で閉じ、倍率の表示を元に戻す', await J(p, () => !_fv && !document.getElementById('fig-view') && document.getElementById('zoom-label').textContent === '100%'));
    await view(p, 1); await click(p, '.nv[data-pane="lane"]'); await sleep(120); ck('ほかの欄を開くと閉じる', await J(p, () => !_fv));
    await view(p, 1); await p.type('.kp-pick .fin', '会議で使用'); await key(p, 'Enter'); await act(p); await sleep(80); ck('メモを付けられる', await J(p, () => document.querySelector('.kp-row.cur .kp-what').textContent.endsWith('・会議で使用')), await rows(p));
  });

  group('自動バックアップ: 戻す・別名で保存', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await tick(p); await ops(p, [node('c', 'rect', '登録', 60, 400)]); const a = await now(p); await view(p, 0);
    await click(p, '.fv-act .fb.pri'); await act(p); ck('［この図に戻す］で、その時点の図になる', await J(p, () => !_fv && S.nodes.map(n => n.text).join() === '申請,承認'));
    ck('戻す前の図と、戻した図を保管する', (await rows(p)).length === 3 && /の図に復元$/.test((await rows(p))[0]), await rows(p));
    await key(p, 'z', 'Control'); const b = await now(p); ck('Ctrl+Z 1 回で、戻す前の図になる', a.s === b.s && b.hi === a.hi, [a.hi, b.hi]);
    await picker(p); await J(p, () => { window._pick = ''; }); await view(p, 2); await J(p, () => { window._cancel = true; }); await click(p, '.fv-act .fb:nth-child(2)'); await sleep(150); ck('保存画面を取りやめると、何も保存しない', await J(p, () => _saved.length) === 0);
    await J(p, () => { window._cancel = false; }); await click(p, '.fv-act .fb:nth-child(2)'); await p.waitForFunction(() => window._saved.length === 1); await act(p); const c = await now(p);
    ck('［別名で保存］は、表示中の図・上書き先・未保存の判定を変えない', !same(b, c).length && await J(p, () => !fileHandle && !!_fv), same(b, c));
    ck('ファイル名は、図の名称と日時', await J(p, () => /^試験図_\d{8}_\d{4}\.html$/.test(_asked)), await J(p, () => _asked));
    const st = await J(p, () => { const s = extractSavedState(_saved[0]); return [s.nodes.length, s.docId !== S.docId, s.diagramName]; }); ck('保存した中身は、その時点の図', st[0] === 2 && st[1] && st[2] === '試験図', st);
    const f = path.join(TMP, 'keep-c.html'); fs.writeFileSync(f, await J(p, () => _saved[0])); await J(p, () => markSaved()); await p.goto(pathToFileURL(f).href, { waitUntil: 'load' }); await p.waitForFunction(() => window.MDM); await sleep(200); await act(p);
    ck('別名で保存した図を開くと、分かれる前の履歴も表示する', (await rows(p)).some(r => r.includes('を別名で保存')) && (await rows(p)).length >= 2, await rows(p));
  });

  group('自動バックアップ: 全図種と上限', async (p, ck) => {
    for (const type of ['swimlane', 'bpmn', 'flowchart', 'orgchart', 'gantt', 'mindmap', 'er', 'uml', 'statechart', 'sequence']) {
      await setup(p, type); await J(p, async () => { const t = getDT().palette.find(t => SD[t] && !isGroupType(t)); if (S.nodes.length < 2) await MDM.run('ops.apply', { ops: [{ op: 'node.add', type: t, text: '試験', x: 100, y: 100 }] }); }); await tick(p); await act(p); await open(p);
      const a = await now(p), svg = await J(p, () => document.getElementById('diagram-svg').outerHTML); const n = (await rows(p)).length; if (!n) { ck(type + ' を保管する', false); continue; } await view(p, 0); const b = await now(p);
      const r = await J(p, () => { const f = document.querySelector('.fv-fig svg').getBoundingClientRect(), t = document.querySelector('.fv-fig').textContent; return [f.width > 100, f.height > 100, t.length > 0]; });
      ck(type + ': 保管した図を表示し、今の図を変えない', r.every(Boolean) && !same(a, b).length && svg === await J(p, () => document.getElementById('diagram-svg').outerHTML), [r, same(a, b)]); await key(p, 'Escape');
    }
    const n = await J(p, async () => { const k = keepNow.id, t = Date.now(); await keepTx('readwrite', async s => { for (let i = 0; i < 130; i++) { s('items').put({ id: 'z' + i, doc: k, at: t - 1e6 - i, kind: 'auto', what: 'x', size: 10 }); s('bodies').put('{}', 'z' + i); } }); await keepPrune(); const a = (await keepRows()).length; await keepTx('readwrite', async s => { s('items').put({ id: 'big', doc: 'old', at: t - 1e9, kind: 'auto', what: 'x', size: KEEP_CHARS }); s('docs').put({ id: 'old', docId: 'o', at: 1 }); }); await keepPrune(); return [a, await keepTx('readonly', async s => [await keepAsk(s('items').get('big')), await keepAsk(s('docs').get('old'))].filter(Boolean).length)]; });
    ck('図ごとに 100 件、全体は容量の上限まで残す', n[0] === 100 && n[1] === 0, n);
  });

  group('自動バックアップ: 保管できない環境', async (p, ck) => {
    await p.evaluateOnNewDocument(() => { Object.defineProperty(window, 'indexedDB', { value: { open() { throw new DOMException('x', 'SecurityError'); } } }); });
    await p.reload({ waitUntil: 'load' }); await p.waitForFunction(() => window.MDM); await setup(p, 'swimlane', FLOW); await tick(p); await open(p);
    ck('保管できないことを欄に表示する', await J(p, () => document.querySelector('.kp-err').textContent === 'このブラウザでは、バックアップを保管できません。'));
    await picker(p); await J(p, () => saveAsWithPicker()); await sleep(80); ck('保存はそのまま使える', await J(p, () => _saved.length === 1 && !isDirty()));
  });
};
