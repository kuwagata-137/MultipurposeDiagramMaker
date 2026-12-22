// 旧版（v8.34）で保存したファイルの読み込みと、網羅表（画面のボタンの関数が命令か除外表にある）。
'use strict';
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');
const { appPath, REPO } = require('../../lib/app');
const { openTab, killChrome } = require('../test-browser');

const TYPES = ['swimlane', 'flowchart', 'bpmn', 'statechart', 'er', 'orgchart', 'sequence', 'gantt', 'mindmap', 'uml'];
// 開いた文書の appVer は、いま試験しているアプリ本体の版（アプリの中の APP_VER）になる
const currentAppVer = () => (/const APP_VER='([^']+)'/.exec(fs.readFileSync(appPath(), 'utf8')) || [])[1];

// v8.34（v8 期の最後のアプリ。v8.34 を取り込んだ main のコミット 0bf1ac3）で図を作って保存し、そのファイルの場所を返す
async function saveByOldApp(b, TMP) {
  const oldHtml = execFileSync('git', ['show', '0bf1ac3:アプリケーション本体/MultipurposeDiagramMaker_v8.34.html'], { cwd: REPO, maxBuffer: 64 * 1024 * 1024 }).toString('utf8');
  const oldApp = path.join(TMP, 'old_app_v834.html'); fs.writeFileSync(oldApp, oldHtml);
  const p = await openTab(b);
  await p.goto(pathToFileURL(oldApp).href);
  const saved = await p.evaluate(() => {
    doSelectDiagramType('swimlane');
    addNode('rect', 100, 140); addNode('diamond', 340, 260);
    S.nodes[0].text = '旧版の工程'; S.nodes[1].text = '旧版の判断';
    addEdge(S.nodes[0].id, S.nodes[1].id);
    return buildSaveHtml('旧版の図').html;
  });
  await p.close();
  const oldFile = path.join(TMP, 'saved_by_v834.html'); fs.writeFileSync(oldFile, saved);
  return oldFile;
}

async function checkOldFile({ check, call, J }, oldFile) {
  console.log('■ 旧版の保存ファイル');
  let oldOk = false, oldDetail = oldFile.error || '';
  if (!oldFile.error) {
    try {
      const opened = await call('mdm_open', { path: oldFile.path });
      if (opened.isError) throw new Error(opened.content[0].text);
      const o = J(opened);
      const d = J(await call('mdm_get_document', { session: o.session }));
      oldOk = d.nodes.some(n => n.text === '旧版の工程') && d.nodes.some(n => n.text === '旧版の判断') && d.edges.length === 1 && d.appVer === currentAppVer();
      oldDetail = JSON.stringify([d.appVer, d.nodes.map(n => n.text)]);
    } catch (e) { oldDetail = e.message; }
  }
  check('v8.34 で保存したファイルを開ける', oldOk, oldDetail);
}

async function checkCoverage({ check }, b, types) {
  console.log('■ 網羅表（画面のボタンの関数 → 命令か除外表）');
  {
    const p = await openTab(b);
    await p.setViewport({ width: 1440, height: 900 });
    await p.goto(pathToFileURL(appPath()).href);
    const res = await p.evaluate(async (types) => {
      const seen = new Set();
      const scan = () => document.querySelectorAll('*').forEach(el => {
        for (const at of el.getAttributeNames()) {
          if (!/^on/.test(at)) continue;
          const code = el.getAttribute(at) || '';
          (code.match(/[A-Za-z_$][\w$]*(?=\s*\()/g) || []).forEach(nm => { if (typeof window[nm] === 'function' && !/^(event|Math|String|Number|parseInt|parseFloat|setTimeout)$/.test(nm)) seen.add(nm); });
        }
      });
      for (const t of types) {
        await MDM.run('doc.new', { type: t, lanes: ['a', 'b'] });
        await MDM.run('ops.apply', { ops: [{ op: 'node.add', type: (await MDM.run('catalog.shapes')).result[0].type }] });
        scan();
      }
      const cov = MDM.coverage, names = new Set(MDM.list().map(c => c.name));
      const missing = [...seen].filter(n => !cov.commands[n] && !cov.excluded[n]);
      const badMap = Object.entries(cov.commands).filter(([, c]) => !names.has(c));
      return { seen: seen.size, missing, badMap };
    }, types);
    await p.close();
    check('画面のボタンの関数がすべて命令か除外表にある（' + res.seen + ' 個）', res.missing.length === 0, res.missing);
    check('網羅表の命令名がすべて実在する', res.badMap.length === 0, res.badMap);
  }
}

module.exports = async function compat(ctx) {
  const b = await ctx.launchChrome();
  const oldFile = await saveByOldApp(b, ctx.tmp).then(p => ({ path: p }), e => ({ error: e.message }));
  await checkCoverage(ctx, b, TYPES);
  killChrome(b);   // 同時に起動するブラウザを増やさない（次の mdm_open でサーバーがもう 1 つ起動する）
  await checkOldFile(ctx, oldFile);
};
