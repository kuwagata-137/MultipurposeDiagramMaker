// 別の図への置き換え（v9.2.0）の画面の試験。uitest.js から読み込む。前の図の入力途中の文字・設定・履歴が、次の図に残らないかを確かめる
'use strict';

module.exports = function registerReplaceDocumentGroups({ group, setup, node, link, click, J, sleep }) {
  const FLOW = [node('a', 'rect', '申請', 60, 120), node('b', 'rect', '承認', 60, 260), link('a', 'b')];
  const STATE = (name, text) => ({ diagramType: 'swimlane', diagramName: name, lanes: [{ id: 'l1', name: '総務課', w: 220, bg: '#f8fafc', hd: '#334155' }], nodes: [{ id: 'a', type: 'rect', text, x: 40, y: 120, w: 140, h: 48, lid: 'l1' }], edges: [] });
  const load = async (p, name, text) => { await J(p, s => MDM.run('doc.load', { state: s, force: true }, { live: true }), STATE(name, text)); await sleep(200); };
  const tick = p => J(p, async () => { keepTick(); await _keepQ; return keepNow.rows.map(r => r.what); });
  const shown = (p, id) => J(p, id => { const m = document.getElementById(id); return !!m && getComputedStyle(m).display !== 'none'; }, id);
  const fresh = async p => { await p.reload({ waitUntil: 'load' }); await p.waitForFunction(() => window.MDM); await sleep(200); };

  group('図の置き換え: 開始画面の表示中に命令で作った図', async (p, ck) => {
    for (const [name, args] of [['doc.load', { state: STATE('AI図', '受付') }], ['import.text', { format: 'mermaid-flowchart', text: 'flowchart TD\nA[受付]-->B[登録]' }]]) {
      await fresh(p); const r = await J(p, (n, a) => MDM.run(n, a, { live: true }).then(r => r.ok || r.error), name, args); await sleep(200);
      ck(name + ': 開始画面を閉じ、未保存の図として扱う', r === true && await J(p, () => !startShown() && isDirty()), r);
      await J(p, () => showNewModal()); await sleep(150); await click(p, '.dtype-card:nth-child(2)'); await sleep(150); ck(name + ': 図種を選択すると、置き換える前に確認する', await shown(p, 'save4-modal') && await J(p, () => S.nodes.length) > 0);
      await J(p, () => { document.getElementById('save4-cancel').click(); hideNewModal(); markSaved(); });
    }
  });

  group('図の置き換え: 自動バックアップ', async (p, ck) => {
    await setup(p, 'flowchart'); await J(p, () => text2DiagramCore('mermaid-flowchart', 'flowchart TD\nA[受付]-->B[登録]')); ck('テキスト作図の図を、変更を待たずに保管する', (await tick(p)).length === 1);
    await setup(p, 'swimlane', FLOW); await tick(p); await J(p, () => MDM.run('ops.apply', { ops: [{ op: 'node.add', type: 'rect', text: '追加', x: 60, y: 400 }] })); const n = (await tick(p)).length;
    const r = await J(p, async () => { const r = await clApply([{ command: 'ops.apply', args: { ops: [{ op: 'node.delete', id: 'ない' }] } }]); return r.ok; }); await sleep(150); ck('Claude の指示が失敗しても、バックアップの一覧が残る', r === false && (await tick(p)).length === n && n === 2, [r, n]);
    await J(p, async () => { const r = await clApply([{ command: 'ops.apply', args: { ops: [{ op: 'node.add', type: 'rect', text: 'X', x: 300, y: 100 }] } }]); clRestore(r.before); }); await sleep(150); ck('Claude の変更を元に戻しても、バックアップの一覧が残る', (await tick(p)).length === n);
    const back = await J(p, async () => { S.checkOk = ['K1']; S.printPaper = 'A4'; S_diagramName = '元の名称'; snap(); await keepAuto(''); await _keepQ; const row = keepNow.rows[0]; S.checkOk = ['K2']; S.printPaper = 'A3'; S_diagramName = '新しい名称'; snap(); render(); await keepAuto(''); await _keepQ; return row.id; });
    await J(p, () => uiPane('backup', true)); await sleep(150); await J(p, () => document.querySelectorAll('.kp-row')[1].click()); await sleep(300); await click(p, '.fv-act .fb.pri'); await sleep(250);
    ck('［この図に戻す］で、名称・用紙・確認済みも戻す', await J(p, () => S.checkOk.join() === 'K1' && S.printPaper === 'A4' && S_diagramName === '元の名称'), [back, await J(p, () => [S.checkOk, S.printPaper, S_diagramName])]);
  });

  group('図の置き換え: 新規作成と開けなかった図', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await J(p, () => { S.docId = null; S_diagramName = '前の図の名称'; document.getElementById('diagram-name').value = '前の図の名称'; document.title = '前の図の名称'; markSaved(); showNewModal(); }); await sleep(150); await click(p, '.dtype-card:nth-child(2)'); await sleep(250);
    ck('新しい図に、前の図の名称と題名を残さない', await J(p, () => S.nodes.length === 0 && S_diagramName === '' && document.getElementById('diagram-name').value === '' && document.title.startsWith('MultipurposeDiagramMaker')), await J(p, () => [S_diagramName, document.title]));
    await setup(p, 'swimlane', FLOW); await tick(p); await J(p, async () => { markSaved(); await _keepQ; await keepTx('readwrite', s => { s('bodies').clear(); }); doSelectDiagramType('flowchart'); markSaved(); showNewModal(); }); await sleep(300);
    await J(p, () => document.querySelector('.nm-docs button').click()); await sleep(400); ck('保管した図を開けない時は、理由を表示する', await J(p, () => startShown() && document.getElementById('toast').textContent.includes('図を開けませんでした')));
    await click(p, '.dtype-card:nth-child(1)'); await sleep(200); await J(p, () => MDM.run('ops.apply', { ops: [{ op: 'node.add', type: 'rect', text: '新', x: 60, y: 100 }] })); const rows = await tick(p); ck('その後に作った図を、開けなかった図の履歴につなげない', rows.length === 1, rows);
    const again = await J(p, async () => { const o = indexedDB.open; const d = await _keepDB; d.close(); _keepDB = null; const real = IDBFactory.prototype.open; IDBFactory.prototype.open = () => { throw new DOMException('x', 'UnknownError'); }; try { await keepTx('readonly', s => keepAsk(s('docs').getAll())); } catch (e) {} IDBFactory.prototype.open = real; await sleep0(); try { return Array.isArray(await keepTx('readonly', s => keepAsk(s('docs').getAll()))); } catch (e) { return e.message; } function sleep0() { return new Promise(r => setTimeout(r, 50)); } });
    ck('保管先を 1 回開けなくても、次の保管で開き直す', again === true, again);
  });

  group('図の置き換え: 入力の途中', async (p, ck) => {
    await load(p, '図1', '見積書作成'); await J(p, () => { markSaved(); S.sel = ['a']; render(); uiDock('info'); }); await sleep(200); await J(p, () => document.querySelector('#info-pane [data-f=system]').focus()); await p.keyboard.type('OLD-SYSTEM'); await load(p, '図2', '契約書作成');
    await J(p, () => { S.sel = ['a']; render(); uiDock('info'); }); await sleep(200); ck('工程情報の入力途中の文字を、別の図に書き込まない', await J(p, () => !S.nodes[0].info && document.querySelector('#info-pane [data-f=system]').value === ''), await J(p, () => S.nodes[0].info));
    await J(p, () => { markSaved(); openManual(); }); await sleep(200); await load(p, '図3', '検収'); ck('業務手順書の窓を開いている間に別の図に替わると、窓を閉じる', !await shown(p, 'manual-modal'));
    await setup(p, 'gantt'); await J(p, async () => { await MDM.run('ops.apply', { ops: [{ op: 'node.add', type: 'gantt_task', text: 'A', props: { startDate: '2026-12-01', endDate: '2026-12-04' } }] }); uiPane('progress', true); }); await sleep(150);
    const base = () => J(p, () => document.getElementById('pg-base').value), today = await base(); await J(p, () => { const i = document.getElementById('pg-base'); i.value = '2027-03-10'; i.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(100); ck('進捗確認の基準日を変更できる', await base() === '2027-03-10');
    await J(p, () => MDM.run('doc.new', { type: 'gantt', force: true })); await sleep(150); await J(p, async () => { await MDM.run('ops.apply', { ops: [{ op: 'node.add', type: 'gantt_task', text: 'B', props: { startDate: '2026-12-01', endDate: '2026-12-04' } }] }); }); await sleep(150); ck('別の図では、基準日を今日に戻す', await base() === today, await base());
  });
};
