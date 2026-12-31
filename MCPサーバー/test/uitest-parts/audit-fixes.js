// 監査で見つけた不具合（v9.2.1）の画面の試験。uitest.js から読み込む。実際のマウスとキーで、見つけた時と同じ操作をする
'use strict';

module.exports = function registerAuditFixGroups({ group, setup, node, link, click, key, mid, idOf, J, sleep }) {
  const FLOW = [node('a', 'rect', '申請', 60, 120), node('b', 'rect', '承認', 60, 260), link('a', 'b')];
  const shown = (p, id) => J(p, id => { const m = document.getElementById(id); return !!m && getComputedStyle(m).display !== 'none'; }, id);
  const dbl = async (p, sel) => { const c = await mid(p, sel); if (!c) throw new Error('見つかりません: ' + sel); await p.mouse.click(c[0], c[1], { count: 2, delay: 30 }); await sleep(350); };
  const hintText = p => J(p, () => document.getElementById('hint').textContent);

  group('監査の修正: ダブルクリック', async (p, ck) => {
    for (const h of [768, 650]) {
      await p.setViewport({ width: 1366, height: h }); const lost = [];
      const n = await J(p, () => { document.getElementById('new-modal').style.display = 'flex'; return document.querySelectorAll('#new-modal button').length; });
      for (let i = 0; i < n; i++) {
        await setup(p, 'swimlane', FLOW); await J(p, () => showNewModal()); await sleep(120);
        const c = await J(p, i => { const b = [...document.querySelectorAll('#new-modal button')].filter(x => x.offsetParent && !/ファイルを開く|閉じる|Claude/.test(x.textContent))[i]; if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, b.textContent.trim().slice(0, 14)]; }, i);
        if (!c) break; await p.mouse.click(c[0], c[1], { count: 2, delay: 30 }); await sleep(250);
        if (!await J(p, () => S.nodes.some(n => n.text === '申請'))) lost.push(c[2]);
        await J(p, () => { hideSave4(); hideConfirm(); hideNewModal(); });
      }
      ck('高さ' + h + ': 作成画面のどのボタンのダブルクリックでも、未保存の図を失わない', !lost.length, lost);
    }
    await setup(p, 'swimlane', FLOW); await J(p, () => showNewModal()); await sleep(100); await click(p, '#nm-templates button'); await sleep(600); ck('1 回のクリックで、保存の確認を表示する', await shown(p, 'save4-modal'));
    await click(p, '#save4-discard'); await sleep(400); ck('確認の［保存しない］は、1 回のクリックで動く', !await J(p, () => S.nodes.some(n => n.text === '申請')));
    await p.setViewport({ width: 1440, height: 860 });
    for (const t of ['swimlane', 'flowchart']) {
      await setup(p, t, FLOW); const r = await mid(p, '#g-nodes [data-nid="' + await idOf(p, '承認') + '"]'); await p.mouse.move(r[0], r[1]); await sleep(60);
      const q = await J(p, () => { const n = S.nodes.find(x => x.text === '承認'), o = document.getElementById('diagram-svg').getBoundingClientRect(); return [o.left + (n.x + n.w / 2) * zoomLevel, o.top + (n.y + n.h + 12) * zoomLevel]; });
      await p.mouse.move(q[0], q[1], { steps: 5 }); await sleep(80);
      const ic = await J(p, () => { const c = document.querySelector('#g-nodes .qc-icon[opacity="1"] circle'); if (!c) return null; const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }) || q;   // v9.2.5（監査 A-2）: 線が出ている辺では、○＋は線と重ならない位置にずれている
      await p.mouse.move(ic[0], ic[1], { steps: 2 }); await sleep(40); await p.mouse.click(ic[0], ic[1], { count: 2, delay: 30 }); await sleep(300);
      ck(t + ': ○＋のダブルクリックで、余計なシェイプを作らない', await J(p, () => S.nodes.length) === 2, await J(p, () => S.nodes.map(n => n.text))); await key(p, 'Escape');
      await J(p, () => { const w = document.getElementById('canvas-wrap'); w.scrollTo(0, 0); }); const c = await J(p, () => { const o = document.getElementById('diagram-svg').getBoundingClientRect(); return [o.left + 380 * zoomLevel, o.top + 400 * zoomLevel]; });
      await sleep(600); await p.mouse.click(c[0], c[1], { count: 2, delay: 30 }); await sleep(200); ck(t + ': 余白のダブルクリックでは、これまでどおり「プロセス」を作る', await J(p, () => S.nodes.length) === 3);
    }
  });

  group('監査の修正: 作図点検', async (p, ck) => {
    await setup(p, 'flowchart', [node('s', 'terminal', '開始', 60, 40), node('a', 'rect', '受付', 60, 140), node('b', 'rect', '審査', 60, 240), node('c', 'rect', '登録', 60, 340), node('d', 'rect', '通知', 60, 440), node('e', 'terminal', '終了', 60, 540), node('x', 'rect', '確認', 300, 190), node('y', 'rect', '照合', 300, 390), link('s', 'a'), link('a', 'b'), link('b', 'c'), link('c', 'd'), link('d', 'e')]);
    await J(p, () => uiPane('check', true)); await sleep(150); const before = await J(p, () => [S.hi, _ck.list.length]);
    await dbl(p, '#check-list .ck .pri'); ck('［修正案を適用］のダブルクリックで、修正は 1 件だけ', await J(p, () => S.hi) === before[0] + 1, before);
    ck('外した接続線を案内に表示する', /への接続線を外しました/.test(await hintText(p)), await hintText(p));
    await key(p, 'z', 'Control'); await sleep(150); await J(p, () => ckShow(_ck.list.find(f => f.fix && f.fix.cut))); await sleep(100); ck('修正案の説明に、外す接続線を表示する', /への接続線を外します/.test(await J(p, () => document.querySelector('#check-list .ck .f').textContent)));
  });

  group('監査の修正: 入力の保護', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await J(p, () => { markSaved(); openManual(); }); await sleep(250);
    const leave = () => J(p, () => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; });
    ck('手順書の文章を入力していない時は、離脱を確認しない', !await leave());
    await J(p, () => { mn.hand.add('試験'); mn.text.set('試験', '手で入力した文章'); }); ck('手順書の未保存の文章がある時は、離脱を確認する', await leave());
    await J(p, () => { mn.saved = manualHand(); }); ck('手順書を保存した後は、離脱を確認しない', !await leave());
    await J(p, () => { mn.dlg.close(); }); await sleep(1200); await J(p, () => hideSave4());   // 離脱をやめた後の保存の確認を片付ける

    for (const h of [768, 600]) {
      await p.setViewport({ width: 1366, height: h }); const foot = async (box, sel) => { const r = await J(p, (box, sel) => { const b = document.querySelector(box).getBoundingClientRect(); return [...document.querySelectorAll(sel)].map(x => { const r = x.getBoundingClientRect(), q = document.elementFromPoint(r.x + r.width / 2, r.bottom - 4); return [r.bottom <= Math.min(b.bottom, innerHeight) + 0.5 && (q === x || x.contains(q)), x.textContent, r.top, r.bottom, b.bottom, q && q.outerHTML.slice(0, 80)]; }); }, box, sel); if (!r.every(x => x[0])) console.log(JSON.stringify(r)); return r.every(x => x[0]); };
      await setup(p, 'gantt', [node('t', 'gantt_task', '設計', undefined, undefined, { props: { startDate: '2026-12-07', endDate: '2026-12-18' } })]); await J(p, () => openGanttEditor(S.nodes.find(n => n.type === 'gantt_task').id)); await sleep(150);
      ck('高さ' + h + ': 「タスクの編集」のボタンが、開いた時に全部見える', await foot('#gantt-modal-box', '#gantt-modal-footer button'));
      await J(p, () => { document.getElementById('gm-name').value = '入力の途中'; }); await p.mouse.click(5, 5); await sleep(100); ck('高さ' + h + ': タスクの編集は、枠の外を押しても閉じない', await shown(p, 'gantt-modal') && await J(p, () => document.getElementById('gm-name').value) === '入力の途中');
      await J(p, () => closeGanttModal()); await J(p, () => openGanttHeadEditor()); await sleep(120); ck('高さ' + h + ': 「見出しの編集」のボタンが全部見える', await foot('#gantt-head-modal .ghm-box', '.ghm-foot button')); await p.mouse.click(5, 5); await sleep(80); ck('高さ' + h + ': 見出しの編集は、枠の外を押しても閉じない', await shown(p, 'gantt-head-modal')); await key(p, 'Escape'); ck('Esc で閉じる', !await shown(p, 'gantt-head-modal'));
      await setup(p, 'orgchart', [node('o', 'org_node', '部長', 100, 100)]); await J(p, () => openOrgEditor(S.nodes[0].id)); await sleep(120); ck('高さ' + h + ': 「ノードの編集」のボタンが全部見える', await foot('#org-modal-box', '#org-modal-footer button')); await p.mouse.click(5, 5); await sleep(80); ck('高さ' + h + ': ノードの編集は、枠の外を押しても閉じない', await shown(p, 'org-modal')); await J(p, () => closeOrgModal());
    }
    await p.setViewport({ width: 1440, height: 860 });
  });

  group('監査の修正: 工程表', async (p, ck) => {
    await setup(p, 'gantt', [node('t', 'gantt_task', '設計', undefined, undefined, { props: { startDate: '2026-12-07', endDate: '2026-12-18' } })]);
    const task = () => J(p, () => { const n = S.nodes.find(x => x.type === 'gantt_task'); return n.startDate + '〜' + n.endDate + '|' + n.text; }), was = await task(), hi = await J(p, () => S.hi);
    await J(p, () => { openGanttEditor(S.nodes.find(n => n.type === 'gantt_task').id); document.getElementById('gm-end').value = '2026-12-01'; }); await click(p, '#gantt-modal-footer .btn-primary');
    ck('終了日が開始日より前の時は、適用せずに知らせる', await task() === was && await J(p, () => S.hi) === hi && await shown(p, 'gantt-modal') && /終了日が開始日より前/.test(await J(p, () => (document.querySelector('.gm-err') || {}).textContent)));
    await J(p, () => { document.getElementById('gm-end').value = '2026-12-10'; }); await click(p, '#gantt-modal-footer .btn-primary'); ck('日付を直すと適用できる', /12-07〜2026-12-10/.test(await task()), await task());
    await J(p, () => { S.sel = [S.nodes.find(n => n.type === 'gantt_task').id]; render(); uiPane('gantt', true); document.getElementById('gantt-scale-sb').focus(); }); const a = await task(), n0 = await J(p, () => S.nodes.length);
    ck('選択欄にフォーカスがある', await J(p, () => document.activeElement.tagName) === 'SELECT'); await key(p, 'Backspace'); await key(p, 'Delete'); await J(p, () => document.getElementById('gantt-scale-sb').focus()); await key(p, 'ArrowRight');
    ck('選択欄の操作中のキーで、タスクを動かさない・削除しない', await task() === a && await J(p, () => S.nodes.length) === n0, await task());
    ck('工程表では、中身のない「デザイン」を表示しない', await J(p, () => getComputedStyle(document.querySelector('#side-nav .nv[data-pane="design"]')).display) === 'none');
    await setup(p, 'swimlane', FLOW); ck('ほかの図種では「デザイン」を表示する', await J(p, () => getComputedStyle(document.querySelector('#side-nav .nv[data-pane="design"]')).display) !== 'none');
  });

  group('監査の修正: 樹状図の氏名', async (p, ck) => {
    await J(p, async () => { hideNewModal(); await MDM.run('doc.new', { template: 'organization', force: true }); });
    const r = await J(p, () => { const ns = S.nodes.filter(n => n.type === 'org_node'), out = []; ns.forEach((n, i) => { const rows = JSON.stringify((n.sections.find(s => s.style === 'table') || {}).rows || []).length, t = orgRead(n).title; orgWrite(n, 'name', '佐藤' + i); const s = JSON.stringify(n.sections); if (s.includes('"氏名"') || orgRead(n).name !== '佐藤' + i || orgRead(n).title !== t) out.push([t, s]); }); return out; });
    ck('テンプレートのすべてのノードで、「氏名」の位置に氏名が入る', !r.length, r);
  });

  group('監査の修正: 出力・書式・案内', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await J(p, () => { window._files = []; const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) _files.push(this.download); else c.call(this); }; });
    await J(p, () => { sheetOpen('steps'); }); await sleep(200); const sel = await J(p, () => { const b = [...document.querySelectorAll('#sheet button')].find(x => /Excel 出力/.test(x.textContent)); if (b) b.id = 'try-xlsx'; return !!b; });
    ck('工程一覧表に［Excel 出力］がある', sel); if (sel) { await dbl(p, '#try-xlsx'); await sleep(900); ck('［Excel 出力］のダブルクリックで、出力は 1 件だけ', await J(p, () => _files.length) === 1, await J(p, () => _files)); }
    const id = await idOf(p, '申請'), geo = () => J(p, id => { const n = S.nodes.find(x => x.id === id); return [n.x, n.y, n.w, n.h]; }, id), pick = () => J(p, id => { S.sel = [id]; render(); uiDock('fmt', true); }, id); await pick(); const g = await geo();
    for (const [k, v] of [['h', '1'], ['h', '-50'], ['w', '0']]) { await J(p, (k, v) => fmtGeom(k, v), k, v); const q = await geo(); ck('書式 ' + k + '=' + v + ': 位置がずれない', q[0] === g[0] && q[1] === g[1], [g, q]); }
    ck('最小の値にしたことを知らせる', /最小の値/.test(await hintText(p)), await hintText(p)); await J(p, () => fmtGeom('h', '99999')); ck('大きすぎる値は上限にする', (await geo())[3] === 5000, await geo()); await J(p, () => undo()); await pick(); await J(p, () => fmtGeom('h', '90')); ck('普通の値はそのまま入る', (await geo())[3] === 90 && (await geo())[1] === g[1], await geo());
    await setup(p, 'swimlane'); await J(p, () => uiPane('shape', true)); await click(p, '#ps-rect'); const c = await J(p, () => { const o = document.getElementById('canvas-wrap').getBoundingClientRect(); return [o.x + 150, o.y + 250]; }); await p.mouse.click(c[0], c[1]); await sleep(200);
    ck('配置した後も続けて配置できる間は、配置の案内を表示する', await J(p, () => activePal) === 'rect' && /クリックして配置/.test(await hintText(p)), await hintText(p)); await key(p, 'Escape'); ck('Esc の後は、通常の案内に戻る', !/「.*」: キャンバスをクリック/.test(await hintText(p)), await hintText(p));
  });

  group('監査の修正: 全体縮小図', async (p, ck) => {
    await setup(p, 'flowchart', Array.from({ length: 24 }, (_, i) => node('n' + i, 'rect', '工程' + i, 60 + (i % 3) * 420, 60 + Math.floor(i / 3) * 180))); await J(p, () => { ui.mini = true; render(); }); await sleep(400);
    const bad = []; for (let y = 0; y <= 700; y += 70) { await J(p, y => document.getElementById('canvas-wrap').scrollTo(300, y), y); await sleep(260);
      const r = await J(p, () => { const b = document.getElementById('mini'), m = b.getBoundingClientRect(), hit = [...document.querySelectorAll('#g-nodes [data-nid]')].some(g => { const q = g.getBoundingClientRect(); return q.left < m.right && q.right > m.left && q.top < m.bottom && q.bottom > m.top; }); return [getComputedStyle(b).display !== 'none', hit, b.classList.contains('over')]; }); if (!r[0] || (r[1] && !r[2])) bad.push([y, r]); }
    ck('縮小図がシェイプに重なる時は、位置を変えるか薄くする', !bad.length, bad);
  });

  group('監査の修正: 元に戻す・レーン', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); const id = await idOf(p, '申請'), name = () => J(p, () => S.lanes.map(l => l.name).join('/')), hi = () => J(p, () => S.hi);
    await J(p, id => { S.nodes.find(n => n.id === id).text = '申込'; snap(); S.sel = [id]; render(); }, id); const h0 = await hi(), x0 = await J(p, id => S.nodes.find(n => n.id === id).x, id);
    for (let i = 0; i < 85; i++) await p.keyboard.press('ArrowRight');
    ck('続けて押した矢印キーは、履歴 1 件になる', await hi() === h0 + 1, [h0, await hi()]); await key(p, 'z', 'Control'); ck('Ctrl+Z 1 回で、動かす前の位置に戻る', await J(p, id => S.nodes.find(n => n.id === id).x, id) === x0); await key(p, 'z', 'Control'); ck('その前の作業も元に戻せる', !!await idOf(p, '申請'));
    await J(p, id => { S.sel = [id]; render(); }, id); await key(p, 'ArrowDown'); await sleep(1100); const h1 = await hi(); await key(p, 'ArrowDown'); ck('時間をあけて押した時は、別の履歴になる', await hi() === h1 + 1);

    await setup(p, 'swimlane', FLOW); await J(p, () => uiPane('lane', true)); await sleep(100); const n0 = await J(p, () => S.nodes.length), was = await name();
    await click(p, '#lane-list .lr:nth-child(2) .lname'); await key(p, 'a', 'Control'); await p.keyboard.type('経理部'); await key(p, 'Enter'); await sleep(80); ck('Enter でレーン名を確定し、欄から離れる', /経理部/.test(await name()) && await J(p, () => document.activeElement.tagName) !== 'INPUT');
    await key(p, 'z', 'Control'); ck('レーン名の変更だけが元に戻る', await name() === was && await J(p, () => S.nodes.length) === n0, await name()); await key(p, 'y', 'Control'); ck('やり直すと、レーン名も戻る', /経理部/.test(await name())); await key(p, 'z', 'Control');
    const col = () => J(p, () => S.lanes[1].bg + S.lanes[1].hd), c0 = await col(); await click(p, '#lane-list .lr:nth-child(2) .ldot'); await sleep(80); await click(p, '#lane-choice .oc-style:nth-child(6)'); ck('レーンの色を変更できる', await col() !== c0); await key(p, 'z', 'Control'); ck('レーンの色の変更だけが元に戻る', await col() === c0 && await J(p, () => S.nodes.length) === n0);
    const ln = await J(p, () => S.lanes.length); await dbl(p, '#lane-list .lr:nth-child(1) .ldel'); ck('✕ のダブルクリックで、消えるレーンは 1 つだけ', await J(p, () => S.lanes.length) === ln - 1, [ln, await J(p, () => S.lanes.length)]);

    await setup(p, 'swimlane', FLOW); const long = '総務部門および経理部門の合同窓口担当チーム'; await J(p, long => { S.lanes[1].name = long; S.lanes[2].name = long + long + long; render(); }, long);
    const hd = () => J(p, () => [...document.querySelectorAll('#g-lane-hdr text')].map(t => { const b = t.getBBox(); return [t.textContent, b.x, b.x + b.width, b.y, b.y + b.height]; })); let r = await hd(), w = await J(p, () => S.lanes.map(l => [laneX(l.id), laneX(l.id) + l.w]));
    ck('長いレーン名は、見出しの中に収まる', r[1][0] === long && /…$/.test(r[2][0]) && r.every((t, i) => t[1] >= w[i][0] && t[2] <= w[i][1] && t[3] >= 0 && t[4] <= 44), r);
    await J(p, () => toggleOrientation()); r = await hd(); w = await J(p, () => S.lanes.map(l => [laneX(l.id), laneX(l.id) + l.w])); ck('横向きの図でも、長いレーン名が隣の見出しに重ならない', r.every(t => w.some(q => t[3] >= q[0] - 1 && t[4] <= q[1] + 1) && t[1] >= 0 && t[2] <= 44), r.filter(t => !w.some(q => t[3] >= q[0] - 1 && t[4] <= q[1] + 1)).slice(0, 5));
  });

  group('監査の修正: 書式の欄', async (p, ck) => {
    await p.setViewport({ width: 1366, height: 768 }); await setup(p, 'swimlane', FLOW); const id = await idOf(p, '申請'), pick = i => J(p, i => { S.sel = [i]; render(); uiDock('fmt', true); }, i); await pick(id); await sleep(100); const kind = () => J(p, id => { const n = S.nodes.find(x => x.id === id); return n.type + n.w + n.h; }, id), k0 = await kind();
    await dbl(p, '#fmt-type'); ck('［種類変更］のダブルクリックで、種類が変わらない', await kind() === k0, await kind()); await key(p, 'Escape'); await J(p, () => uiMenuClose());
    await click(p, '#fmt-type'); await sleep(350); await click(p, '.uimenu[style*="left"] button:not(:disabled)'); await sleep(200); ck('一覧の項目は、1 回のクリックで選べる', await kind() !== k0); await key(p, 'z', 'Control');
    const f0 = await J(p, id => nodeFontSize(S.nodes.find(n => n.id === id)), id); await pick(id); await dbl(p, '.fsstep'); ck('文字サイズの拡大は、続けて 2 回押せる', await J(p, id => nodeFontSize(S.nodes.find(n => n.id === id)), id) >= f0 + 4, f0); await J(p, () => applyFontSizeInput('200')); ck('文字サイズの上限を知らせる', /6〜48/.test(await hintText(p)), await hintText(p));
    await J(p, () => ocSetFill('#FF0000')); await dbl(p, '#btn-brush'); ck('［書式コピー］のダブルクリックで、続けて適用できる状態になる', await J(p, () => !!brush && brush.keep === true)); const b = await mid(p, '#g-nodes [data-nid="' + await idOf(p, '承認') + '"]'); await p.mouse.click(b[0], b[1]); await sleep(150);
    ck('書式を適用した後も、続けて適用できる', await J(p, () => !!brush && /ff0000/i.test(JSON.stringify(S.nodes.find(n => n.text === '承認').color)))); await key(p, 'Escape'); ck('Esc で終了する', await J(p, () => !brush));
    await J(p, () => { S.sel = [S.edges[0].id]; render(); uiSelNow(true); }); ck('接続線の選択中は、使えない項目を使えない表示にする', await J(p, () => [...document.querySelectorAll('#fmt-pane .nd')].every(x => getComputedStyle(x).opacity < 0.6) && document.querySelector('#fmt-pane .fsstep').disabled && getComputedStyle(document.getElementById('btn-dashed')).opacity === '1'));
    await pick(id); ck('シェイプを選ぶと、使える表示に戻る', await J(p, () => !document.querySelector('#fmt-pane .fsstep').disabled && !document.querySelector('#fmt-pane.edgeonly')));
    await click(p, '#oc-tools .osplit .od'); await sleep(100); await key(p, 'Escape'); ck('色の一覧を Esc で閉じても、選択は残る', await J(p, () => !document.getElementById('lane-choice') && S.sel.length === 1));
    await p.setViewport({ width: 1024, height: 650 }); await J(p, () => uiMenu('menu-edit', document.querySelector('#app-title-bar .ab'))); ck('幅 1024 の画面でも、拡大と縮小ができる', await J(p, () => ['zoomIn()', 'zoomOut()'].every(k => [...document.querySelectorAll('#menu-edit button')].some(b => b.getAttribute('onclick') === k && b.offsetParent)))); await p.setViewport({ width: 1440, height: 860 });
  });

  group('監査の修正: 揃え', async (p, ck) => {
    await setup(p, 'swimlane', [node('a', 'rect', '登録', 480, 200), node('b', 'rect', '完了', 500, 320), node('g', 'group_box', '枠', 400, 160, { w: 260, h: 260 })]); const at = () => J(p, () => S.nodes.filter(n => n.type === 'rect').map(n => [n.x, nodeLaneIdx(n), laneX(S.lanes[nodeLaneIdx(n)].id)]));
    const a = await at(); await J(p, () => uiAlign && (selectAll(), uiAlign('left'))); await sleep(150); const b = await at(); ck('グループ枠を含めて左揃えにしても、シェイプはレーンの中に残る', b[0][0] === b[1][0] && b.every((q, i) => q[1] === a[i][1] && q[0] >= q[2]), [a, b]);
  });

  group('監査の修正: テキスト作図', async (p, ck) => {
    const gen = async (fmt, text) => { await J(p, (f, t) => { openText2Diagram(); document.getElementById('t2d-format').value = f; document.getElementById('t2d-input').value = t || t2dSampleFor(f); runText2Diagram(); }, fmt, text || ''); await sleep(200); };
    await setup(p, 'swimlane', FLOW); await J(p, () => { markSaved(); S.nodes[0].text = '変更'; S.docId = 'doc-old'; S_diagramName = '元の図'; snap(); });
    await gen('outline-mindmap'); ck('別の図種になる時は、保存の確認を表示し、図を変えない', await shown(p, 'save4-modal') && await J(p, () => S.diagramType === 'swimlane' && S.nodes.length === 2));
    await click(p, '#save4-cancel'); ck('取りやめると、入力した文も残る', await shown(p, 't2d-modal') && await J(p, () => S.nodes.length === 2 && !!document.getElementById('t2d-input').value));
    await gen('outline-mindmap'); await click(p, '#save4-discard'); await sleep(250); ck('［保存しない］で作成し、元のファイルと切り離す', await J(p, () => S.diagramType === 'mindmap' && S.docId !== 'doc-old' && !fileHandle && S_diagramName !== '元の図'));
    await setup(p, 'flowchart', FLOW); await J(p, () => { markSaved(); S.nodes[0].text = '変更'; snap(); }); await gen('mermaid-flowchart', '受付→確認→承認'); ck('記法でない文は、図を変えずに知らせる', await J(p, () => S.nodes.length === 2 && /読み取れません/.test(document.getElementById('t2d-msg').textContent)));
    await gen('mermaid-flowchart'); ck('同じ図種は、確認なしで作成する', !await shown(p, 'save4-modal') && await J(p, () => S.nodes.length > 2)); await J(p, () => undo()); ck('Ctrl+Z で作成前に戻る', await J(p, () => S.nodes.some(n => n.text === '変更')));
  });

  group('監査の修正: 工程表の日付', async (p, ck) => {
    const T = { props: { startDate: '2026-12-07', endDate: '2026-12-18' } }; await setup(p, 'gantt', [node('t', 'gantt_task', '設計', undefined, undefined, T)]);
    await J(p, () => { ganttSetScale('day'); ganttSetStart('2026-12-01'); ganttSetEnd('2027-01-31'); uiPane('gantt', true); }); await sleep(200);
    const hi = await J(p, () => S.hi), t0 = Date.now(); await J(p, () => document.getElementById('gantt-start-sb').focus()); for (const c of '20261205') await p.keyboard.press(c); await sleep(100);
    ck('入力の途中では、図に反映しない', await J(p, () => S.gantt.startDate) === '2026-12-01'); await key(p, 'Enter'); await sleep(150);
    ck('Enter で反映し、履歴は 1 件', await J(p, () => S.hi) === hi + 1 && await J(p, () => S.gantt.startDate) !== '2026-12-01' && Date.now() - t0 < 5000, await J(p, () => [S.hi, S.gantt.startDate]));
    for (const v of ['0002-12-01', '2027-12-01']) { const b = await J(p, () => S.gantt.startDate); await J(p, v => ganttSetStart(v), v); ck('使えない開始日 ' + v + ' は、反映せずに知らせる', await J(p, () => S.gantt.startDate) === b && /1900|完了日/.test(await hintText(p))); }
    ck('日付欄の年は 4 桁まで', await J(p, () => document.getElementById('gantt-start-sb').max) === '9999-12-31');
    const apply = async (a, b) => { await J(p, (a, b) => { openGanttEditor(S.nodes.find(n => n.type === 'gantt_task').id); ganttAddSuspRow(); document.querySelector('.gm-susp-s').value = a; document.querySelector('.gm-susp-e').value = b; confirmGanttEdit(); }, a, b); const r = await J(p, () => [document.getElementById('gantt-modal').style.display !== 'none', (document.querySelector('#gantt-modal .gm-err') || {}).textContent || '']); await J(p, () => closeGanttModal()); return r; };
    let r = await apply('2026-12-08', ''); ck('休工期間の片方だけの入力は、適用せずに知らせる', r[0] && /両方/.test(r[1]), r); r = await apply('2027-03-01', '2027-03-03'); ck('タスクの期間の外の休工期間は、適用せずに知らせる', r[0] && /期間/.test(r[1]), r); r = await apply('2026-12-08', '2026-12-09'); ck('正しい休工期間は適用する', !r[0] && await J(p, () => S.nodes.find(n => n.type === 'gantt_task').suspensions.length === 1), r);
    await setup(p, 'gantt', [node('t', 'gantt_task', '前', undefined, undefined, { props: { startDate: '2026-12-02', endDate: '2026-12-04' } }), node('u', 'gantt_task', '後', undefined, undefined, { props: { startDate: '2026-12-16', endDate: '2026-12-18' } })]);
    await J(p, () => { ui.dock = false; ganttSetScale('day'); ganttSetStart('2026-12-01'); ganttSetEnd('2026-12-31'); S.gantt.wrap = 'week'; render(); S.sel = [S.nodes.find(n => n.text === '後').id]; render(); }); await sleep(200);
    r = await J(p, () => { const n = S.nodes.find(n => n.text === '後'), q = quickBox(n), c = flowClient(q), hit = [...document.querySelectorAll('#g-nodes [data-nid="' + n.id + '"]')].map(x => x.getBoundingClientRect()); return [ganttWrapOn(), hit.some(h => Math.abs(h.top - c.top) < 30 && h.left < c.right && c.left < h.right), c, hit.map(h => [h.left, h.top])]; }); ck('折り返し表示中の簡易書式は、選択したタスクの段に出す', r[0] && r[1], r);
  });

  group('監査の修正: 樹状図・マインドマップ', async (p, ck) => {
    for (const dept of ['総務部', '営業部', '製造部']) {
      await setup(p, 'orgchart', []); await J(p, () => { markSaved(); startTemplate(Object.keys(TEMPLATES).find(k => TEMPLATES[k].type === 'orgchart' || /org/.test(k))); }); await sleep(700);
      const r = await J(p, d => { const n = S.nodes.find(n => n.type === 'org_node' && JSON.stringify(n.sections).includes(d)); if (!n) return null; for (let i = 0; i < 3; i++) orgAddSubordinate(n.id); const a = S.nodes.filter(n => n.type === 'org_node'); return [a.length, a.filter((p, i) => a.some((q, j) => j > i && p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h)).length, Math.min(...a.map(n => n.x))]; }, dept);
      ck(dept + ': 部下を 3 人追加しても、重ならず、画面の左に出ない', !!r && r[1] === 0 && r[2] >= 0, r);
    }
    const s = await J(p, () => ['品質管理課', '業務部', '経営企画部', '購買管理課', '営業支援室'].map(orgSplit).every(x => x.unit) && [orgSplit('売上の管理'), orgSplit('内線 123')].every(x => x.other)); ck('「管理」「業務」を含む部署名を、部署と読み取る', s);
    const l = await J(p, () => { const f = orgLabeler([{ name: '', title: '部長', dept: '総務部' }, { name: '', title: '部長', dept: '営業部' }, { name: '山田', title: '課長', dept: '' }]); return [f({ name: '', title: '部長', dept: '営業部' }), f({ name: '山田', title: '課長', dept: '' })]; }); ck('同じ役職の上司は、部門を付けて区別する', l[0] === '部長（営業部）' && l[1] === '山田', l);
    await setup(p, 'mindmap', [node('a', 'mind_topic', 'a1'), node('b', 'mind_topic', 'a11', undefined, undefined, { parent: '@a' })]);
    ck('折り畳むと、隠れたノードの代わりに親を選択する', await J(p, () => { const f = t => S.nodes.find(n => n.text === t).id; S.sel = [f('a11')]; mindToggleCollapse(f('a1')); return S.sel.length === 1 && S.sel[0] === f('a1'); }));
    await J(p, () => { mindToggleCollapse(S.nodes.find(n => n.text === 'a1').id); mindEditNode(S.nodes.find(n => n.text === 'a11').id); }); await sleep(150); ck('ノードの編集欄を表示する', await J(p, () => svgEditorActive())); await key(p, 'Enter'); await sleep(200); ck('文字の確定後に、編集の案内が残らない', !/文字を編集中/.test(await hintText(p)), await hintText(p));
    await J(p, () => openMindTextExport()); await sleep(100); ck('テキスト出力の窓を表示する', await shown(p, 'mindexp-modal')); await key(p, 'Escape'); await sleep(100); ck('テキスト出力の窓は Esc で閉じる', !await shown(p, 'mindexp-modal'));
    const n = await J(p, async () => { const o = _dlCapture; const got = []; const c = URL.createObjectURL; URL.createObjectURL = b => { got.push(b.size); return c.call(URL, b); }; openMindTextExport(); document.querySelector('input[name="mindexp-fmt"][value="opml"]').checked = true; document.querySelector('#mindexp-modal .pri').click(); await new Promise(r => setTimeout(r, 200)); URL.createObjectURL = c; return [got.length, !!document.getElementById('mindexp-modal')]; }); ck('テキスト出力の窓から出力できる', n[0] === 1 && !n[1], n);
  });

  group('監査の修正: 保存と案内', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await J(p, () => { S_diagramName = '元の名前'; document.getElementById('diagram-name').value = '元の名前'; window._sp = window.showSaveFilePicker; window.showSaveFilePicker = async o => { window._sn = o.suggestedName; throw new DOMException('x', 'AbortError'); }; });
    const save = async v => { await J(p, v => { openSaveAsDialog(); document.getElementById('save-filename-input').value = v; confirmSaveAs(); }, v); await sleep(150); };
    await save('別の名前.html'); let r = await J(p, () => [S_diagramName, window._sn, document.getElementById('diagram-name').value]); ck('保存を取りやめると、図の名称を元に戻す', r[0] === '元の名前' && r[2] === '元の名前', r); ck('「.html」まで入力しても、二重に付けない', r[1] === '別の名前.html', r);
    await save(' '); ck('名前が空の時は、閉じずに知らせる', await shown(p, 'save-modal') && await J(p, () => /入力/.test((document.querySelector('#save-modal .gm-err') || {}).textContent || '')) && await J(p, () => S_diagramName) === '元の名前'); await J(p, () => { closeSaveDialog(); window.showSaveFilePicker = window._sp; });
    await J(p, () => hint('前の操作の結果（Ctrl+Z で戻ります）')); await sleep(500); await J(p, () => { S.nodes[0].text = 'x'; snap(); render(); }); ck('前の操作の案内は、次の操作の後に残らない', !/前の操作/.test(await hintText(p)), await hintText(p));
    ck('壊れたファイルの案内は日本語', await J(p, () => { try { JSON.parse('{}x'); } catch (e) { return /壊れている/.test(importErr(e)); } }));
    r = await J(p, () => { const i = document.getElementById('print-name-pt'); i.value = '500'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); return [i.value, S.printNamePt]; }); ck('印刷の文字サイズは、使える値に直して知らせる', r[0] === '72' && r[1] === 72 && /6〜72/.test(await hintText(p)), r);
    await setup(p, 'swimlane', FLOW); const c = await mid(p, '#g-nodes [data-nid="' + await idOf(p, '承認') + '"]');
    await J(p, (x, y) => { S.sel = []; const b = document.createElement('button'); b.textContent = '反映'; b.style.cssText = 'position:fixed;left:' + (x - 30) + 'px;top:' + (y - 15) + 'px;width:60px;height:30px;z-index:9'; b.onclick = () => dlgClose('zz'); dlgOpen({ id: 'zz', title: '試験', body: b }); }, c[0], c[1]);
    await p.mouse.click(c[0], c[1], { count: 2, delay: 30 }); await sleep(300); ck('窓を閉じるボタンの連打が、下の図に届かない', !await shown(p, 'zz-modal') && await J(p, () => S.sel.length === 0 && !svgEditorActive()));
    await p.mouse.click(c[0], c[1]); await sleep(300); ck('続けて 1 回押せば、シェイプを選択する', await J(p, () => S.sel.length) === 1);
  });
};
