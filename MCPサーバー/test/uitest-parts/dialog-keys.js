// 窓の表示中のキー操作（v9.2.0）の画面の試験。uitest.js から読み込む。窓の余白を押すとフォーカスが窓の外へ移るため、その後のキーが後ろの図に届かないかを確かめる
'use strict';

module.exports = function registerDialogKeyGroups({ group, setup, node, link, key, J, sleep }) {
  const FLOW = [node('a', 'rect', '申請', 60, 120), node('b', 'rect', '承認', 60, 260), link('a', 'b')];
  const fig = p => J(p, () => JSON.stringify([S.nodes.map(n => [n.id, n.text, n.x, n.y, n.startDate, n.endDate]), S.edges.length, S.hi, S.sel]));
  const pick = p => J(p, () => { S.sel = [S.nodes[0].id]; render(); });
  const open = (p, id) => J(p, id => { const m = document.getElementById(id); return !!m && getComputedStyle(m).display !== 'none'; }, id);
  // 窓の文字（入力欄でもボタンでもない所）を押す
  const press = async (p, sel) => { const c = await J(p, s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + 6, r.y + r.height / 2]; }, sel); await p.mouse.click(c[0], c[1]); await sleep(60); };
  const keys = async p => { for (const k of ['Delete', 'ArrowRight', 'ArrowDown', 'F2', 'Tab', 'Enter']) await key(p, k); for (const k of ['z', 'y', 'd', 'a', 'v']) await key(p, k, 'Control'); };

  group('窓の表示中のキー操作: 後ろの図を変えない', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await pick(p); await J(p, () => openManual()); await sleep(200); await press(p, '#manual-modal .dlg-head'); let a = await fig(p);
    for (const k of ['Delete', 'ArrowRight', 'F2']) await key(p, k); for (const k of ['z', 'd', 'v']) await key(p, k, 'Control'); ck('業務手順書の窓の余白を押した後のキーで、図を変えない', await fig(p) === a && await open(p, 'manual-modal'), await fig(p));
    await key(p, 'Escape'); ck('余白を押した後の Esc で窓を閉じる', !await open(p, 'manual-modal') && await fig(p) === a);
    await J(p, () => openText2Diagram()); await sleep(120); await J(p, () => document.activeElement.blur()); a = await fig(p); await keys(p); ck('テキスト作図の窓の表示中のキーで、図を変えない', await fig(p) === a, await fig(p));
    await J(p, () => { [...document.querySelectorAll('body>[id$="-modal"]')].forEach(m => { m.style.display = 'none'; }); }); await pick(p); await key(p, 'Delete'); ck('窓を閉じると、キー操作が図に戻る', await J(p, () => S.nodes.length) === 1);
  });

  group('窓の表示中のキー操作: 保存と印刷', async (p, ck) => {
    await setup(p, 'swimlane', FLOW); await J(p, () => { window._picks = 0; window.showSaveFilePicker = async () => { window._picks++; throw new DOMException('x', 'AbortError'); }; window._seen = []; window.addEventListener('keydown', ev => { setTimeout(() => _seen.push([ev.key, ev.defaultPrevented])); }, true); });
    await key(p, 's', 'Control'); await sleep(120); ck('窓がない時の Ctrl+S は、保存画面を開く', await J(p, () => _picks) === 1);
    await J(p, () => openManual()); await sleep(200); await J(p, () => { _seen = []; }); for (const out of [false, true]) { if (out) await press(p, '#manual-modal .dlg-head'); for (const k of ['s', 'p', 'f']) await key(p, k, 'Control'); }
    const r = await J(p, () => ({ picks: _picks, seen: _seen.filter(x => x[0] !== 'Control') })); ck('窓の表示中の Ctrl+S・Ctrl+P・Ctrl+F で、ブラウザの保存・印刷・検索を開かない', r.picks === 1 && r.seen.length === 6 && r.seen.every(x => x[1]), r);
  });

  group('窓の表示中のキー操作: 重なった窓', async (p, ck) => {
    await setup(p, 'mindmap'); await J(p, async () => { await MDM.run('import.text', { format: 'outline-mindmap', force: true, text: '備品\n  在庫\n    台帳' }); S.nodes.find(n => n.text === '台帳').type = 'mind_action'; snap(); render(); mindTaskPlanOpen(); }); await sleep(200);
    await J(p, () => [...document.querySelectorAll('#mind-plan-modal .dlg-foot button')][0].click()); await sleep(200); ck('未保存の時は、確認の窓を手前に表示する', await open(p, 'save4-modal') && await open(p, 'mind-plan-modal'));
    // v9.2.5（監査 D-5）: 確認の窓は、Esc で［キャンセル］と同じに閉じる。後ろの窓は残る（従来は Esc で閉じなかった）
    ck('確認の窓を開くと、フォーカスは［キャンセル］に入る', await J(p, () => document.activeElement && document.activeElement.id) === 'save4-cancel');
    await key(p, 'Escape'); ck('Esc で、手前の確認の窓だけを閉じる（後ろの窓は残る）', !await open(p, 'save4-modal') && await open(p, 'mind-plan-modal'));
    await J(p, () => [...document.querySelectorAll('#mind-plan-modal .dlg-foot button')][0].click()); await sleep(200); await J(p, () => document.activeElement.blur()); await key(p, 'Escape');
    ck('フォーカスが窓の外にある時の Esc でも、手前の確認の窓だけを閉じる', !await open(p, 'save4-modal') && await open(p, 'mind-plan-modal'));
    await J(p, () => document.activeElement.blur()); await key(p, 'Escape'); ck('確認の窓を閉じた後の Esc で、残った窓を閉じる', !await open(p, 'save4-modal') && !await open(p, 'mind-plan-modal'));
  });
};
