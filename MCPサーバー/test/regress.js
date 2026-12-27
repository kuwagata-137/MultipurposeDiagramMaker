// 図の描画・書き出し・印刷・保存が、基準の版（main の v9.0.0）と同じかを確かめる試験。画面（メニューや欄）の違いは比べない。
//   実行: リポジトリのルートで node MCPサーバー/test/regress.js
//     --types=swimlane,gantt … 図種を絞る ／ --app=<ファイル> … 比べる版（省くと作業ツリーのアプリ本体） ／ --base=<ファイル> … 基準の版
//   全 10 図種 × 2 通り（縦と横。向きの無いガントは目盛りと折り返し、マインドマップは配置）で、2 つの版に同じ命令（window.MDM.run）を実行し、
//   整列の前と後の図の状態（doc.get）・図のレイヤの DOM・SVG・PNG・印刷用の HTML・保存データ・相手の版が保存したファイルの読み込みを比べる。
//   そろえているもの: 図を描く欄（#canvas-wrap）の寸法、現在の日時、乱数、版の番号、id の連番、文書の id（docId）。
//   基準の版に無い項目・レイヤが新しい版に増えただけなら不合格にせず「注意」に出す。不合格か中断が 1 つでもあれば終了コード 1。
'use strict';
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');
const { appPath, REPO } = require('../lib/app');
const { launchChrome, openTab, killChrome, cleanUp, exitNow } = require('./test-browser');

const BASE_REV = '6857294:アプリケーション本体/MultipurposeDiagramMaker_v9.0.0.html';   // main に v9.0.0 を入れたコミット（main が先へ進んでも変わらない）
// 意図して変えた描画。基準の版にも同じ変更を入れてから比べる（ほかの違いは、これまでどおり不合格になる）
const INTENDED = [
  // v9.2.2: 命令で作るグループ枠は、横の図では左の見出しを避ける（上は空けない）
  ["type:'group_box',x:Math.round(Math.max(0,x)),y:Math.round(Math.max(headerSize(),y))", "type:'group_box',x:Math.round(Math.max(isV()?0:headerSize(),x)),y:Math.round(Math.max(isV()?headerSize():0,y))"],
  // v9.2.3: 印刷の範囲に線とメッセージを加え、凡例と図の名称を狭い図の幅に収める
  ["const b=contentBBox();", "const b=contentBBox(), q=document.getElementById('g-edges').getBBox(); if(b&&q.width+q.height>0){ const x=Math.min(b.x,q.x), y=Math.min(b.y,q.y); b.w=Math.max(b.x+b.w,q.x+q.width)-x; b.h=Math.max(b.y+b.h,q.y+q.height)-y; b.x=x; b.y=y; }"],
  ["ptFs(S.printNamePt)||autoFs;", "ptFs(S.printNamePt)||(name?Math.min(autoFs,Math.max(1,(vbW-20)/legendTextW(name,1))):autoFs);"],
  ["lgm=lgIt?exportLegendMetrics(lgIt):null", "lgm=lgIt?exportLegendMetrics(lgIt,vbW):null"],
  ["function exportLegendMetrics(items){", "function exportLegendMetrics(items,maxW=SVG_W){"],
  ["return {cols,rows,colW,titleW,bw,bh,w:bw*LEGEND_SCALE,h:bh*LEGEND_SCALE};", "const sc=Math.min(LEGEND_SCALE,(maxW-16)/bw); return {cols,rows,colW,titleW,bw,bh,sc,w:bw*sc,h:bh*sc};"],
  ["scale(${LEGEND_SCALE})", "scale(${m.sc})"],
  ["const fs=name?Math.round(Math.max(24,Math.min(48,W*0.02))):0;", "const fs=name?Math.min(Math.round(Math.max(24,Math.min(48,W*0.02))),(W-20)/legendTextW(name,1)):0;"],
  ["exportLegendMetrics(_lgIt):null", "exportLegendMetrics(_lgIt,W):null"]
];
const PARALLEL = 3;   // 同時に試験する図種の数（ブラウザは 1 つ・図種ごとに 2 つの版のタブを開く）
const VERT_HORZ = [{ label: '縦', orientation: 'vertical' }, { label: '横', orientation: 'horizontal' }];
const VARIANTS = {
  gantt: [{ label: '週', gantt: { startDate: '2026-04-01', endDate: '2026-06-30', scale: 'week' } }, { label: '日・月ごとに折り返し', gantt: { startDate: '2026-04-01', endDate: '2026-05-31', scale: 'day', wrap: 'month' } }],
  // v9.2.3 から、シーケンス図は縦向きだけ。整列の結果も変えたため、整列しない図で比べる（整列は uitest の「監査の修正3: シーケンス図」で確かめる）
  sequence: [{ label: '縦', orientation: 'vertical', noAlign: true }],
  mindmap: [{ label: '放射', mindLayout: 'radial' }, { label: 'ツリー', mindLayout: 'tree' }]
};
const TYPES = ['swimlane', 'flowchart', 'bpmn', 'statechart', 'er', 'orgchart', 'sequence', 'gantt', 'mindmap', 'uml'];

// ── ページの中で動く処理 ──
function fixClockAndRandom() {
  const Real = Date, shift = Real.UTC(2026, 3, 15, 1, 0, 0) - Real.now();   // 2026-04-15 10:00（日本時間）から進む時計
  window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift); } static now() { return Real.now() + shift; } };
  let seed = 12345; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

// 比較に使う関数を window.__reg に用意し、図を描く欄を 2 つの版で同じ寸法に固定する
function installRegress() {
  const wrap = document.getElementById('canvas-wrap');
  Object.entries({ position: 'fixed', left: '0', top: '0', right: 'auto', bottom: 'auto', width: '1100px', height: '760px', 'min-width': '0', 'max-width': 'none', 'min-height': '0', 'max-height': 'none', margin: '0', padding: '0', border: '0', flex: 'none', display: 'block' })
    .forEach(([k, v]) => wrap.style.setProperty(k, v, 'important'));
  window.dispatchEvent(new Event('resize'));
  const run = async (name, args) => { const r = await MDM.run(name, args || {}); if (!r.ok) throw new Error(name + ': ' + r.error); return r.result; };
  const layers = () => {
    const o = { 'canvas-wrap の寸法': wrap.clientWidth + '×' + wrap.clientHeight };
    document.querySelectorAll('#diagram-svg > g[id], #diagram-svg > defs, .gstick > svg > g[id]').forEach(g => { o[g.id || 'defs'] = g.outerHTML; });
    return o;
  };
  const picture = async () => { const state = await run('doc.get', { routes: true }); delete state.docId; delete state.appVer; delete state.uid; return { state, layers: layers() }; };
  // 図種の全シェイプを置き、つなげるものを順につなぐ。説明欄・長い文字・点線・色も入れる
  const buildOps = (type, shapes) => {
    const ops = [], linkable = [];
    shapes.forEach((sh, i) => {
      if (sh.type === 'mind_root') return;
      const op = { op: 'node.add', ref: 'n' + i, type: sh.type, text: i % 3 === 1 ? sh.label + ' の長い名称を折り返して表示する場合' : sh.label };
      if (type === 'gantt' && sh.type === 'gantt_summary') Object.assign(op, { text: 'フェーズ', members: ['@n0'] });
      else if (sh.type === 'activation') { op.lifeline = '@n0'; delete op.text; }
      else if (type === 'mindmap') { if (i) op.parent = '@n0'; }
      else if (/^crosslane/.test(sh.type) && ['swimlane', 'bpmn'].includes(type)) Object.assign(op, { fromLane: i % 2, toLane: i % 2 + 1 });
      else if (['swimlane', 'bpmn'].includes(type)) op.lane = i % 3;
      if (sh.hasNote) op.props = { note: '説明の 1 行目\n2 行目' };
      ops.push(op);
      if (!/group|doc|supplement|parallelogram|activation|gantt_summary|mind_/.test(sh.type)) linkable.push('@n' + i);
    });
    if (linkable.length === 1) { ops.push({ op: 'node.add', ref: 'x', type: shapes.find((s, i) => '@n' + i === linkable[0]).type, text: '追加' }); linkable.push('@x'); }
    if (type !== 'mindmap') linkable.slice(1).forEach((to, i) => ops.push({ op: 'edge.add', from: linkable[i], to, label: 'つなぐ' + (i + 1), dashed: type !== 'gantt' && i === 1 }));
    if (type !== 'mindmap' && type !== 'gantt' && linkable.length > 2) ops.push({ op: 'edge.add', from: linkable[linkable.length - 1], to: linkable[0], label: '戻り' });
    return ops;
  };
  const savedState = html => {
    const m = /=([\s\S]*);\s*$/.exec(new DOMParser().parseFromString(html, 'text/html').getElementById('swimlane-state').textContent), st = JSON.parse(m[1]);
    delete st.docId; delete st.appVer; delete st.uid; return st;
  };
  window.__reg = {
    async draw(type, v) {
      await run('doc.new', { type, name: '比較 ' + type, lanes: ['営業', '経理', '倉庫'], force: true, ...(v.orientation ? { orientation: v.orientation } : {}) });
      if (v.gantt) await run('gantt.set', v.gantt);
      if (v.mindLayout) await run('doc.set', { mindLayout: v.mindLayout });
      const shapes = await run('catalog.shapes'), done = await run('ops.apply', { ops: buildOps(type, shapes) });
      const first = done.results.find(r => r.op === 'node.add').id;
      await run('edit.setFormat', { ids: [first], fill: '#FFEEDD', stroke: '#112233', weight: 3, font: '#C00000' });
      const before = await picture();
      // v9.2.3 で、複数レーンプロセスにつないだ工程の整列を変えた。その線は、整列前の図で比べてから外す（整列は uitest の「監査の修正3: 整列」で確かめる）
      const band = new Set(before.state.nodes.filter(n => /^crosslane/.test(n.type)).map(n => n.id)), cut = before.state.edges.filter(e => band.has(e.from) || band.has(e.to));
      if (cut.length) await run('ops.apply', { ops: cut.map(e => ({ op: 'edge.delete', id: e.id })) });
      if (!v.noAlign) await run('layout.auto');
      return { shapes, before, after: await picture() };
    },
    async output(second) {
      if (second) await run('doc.set', { printPaper: 'A3', printOrient: 'landscape', printFitTall: 1 });
      const svg = (await run('export.svg')).text, png = (await run('export.png')).base64, pdf = await run('export.pdf');
      window.__saved = (await run('doc.saveHtml')).html;
      return { svg, png, pdf: pdf.html, paper: pdf.paper, saved: savedState(window.__saved) };
    },
    saved: () => window.__saved,
    async open(html) { await run('doc.importHtml', { html, force: true }); return picture(); }
  };
}

// ── 比較 ──
// id は図の状態に出てくる順の番号に置き換える（途中で使った連番の数が違っても同じ図なら一致する）
function normalizer(state, appVer) {
  const ids = new Map();
  for (const m of JSON.stringify(state).matchAll(/"(?:id|groupId|flowId)":"([^"]+)"/g)) if (!ids.has(m[1])) ids.set(m[1], '〔id' + ids.size + '〕');
  return v => (typeof v === 'string' ? v : JSON.stringify(v)).split(appVer).join('〔版〕').replace(/[A-Za-z]+\d+/g, t => ids.get(t) || t);
}
function firstDiff(a, b) {
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const cut = s => JSON.stringify(s.slice(Math.max(0, i - 60), i + 80));
  return i + ' 文字目から違う（長さ ' + a.length + ' → ' + b.length + '）\n        基準 ' + cut(a) + '\n        新版 ' + cut(b);
}

class Report {
  constructor(name) { this.name = name; this.pass = 0; this.fail = 0; this.lines = []; this.notes = new Set(); }
  same(title, a, b) {
    if (a === b) { this.pass++; return; }
    this.fail++; this.lines.push('  NG  ' + this.name + ' ' + title + ': ' + firstDiff(a, b));
  }
  // 項目ごとに比べる。新しい版だけにある項目は注意、基準の版だけにある項目は不合格
  sameKeys(title, a, b, na, nb) {
    Object.keys(b).filter(k => !(k in a)).forEach(k => this.notes.add(title.slice(title.lastIndexOf('・') + 1) + ' に増えた項目: ' + k));
    const bad = Object.keys(a).filter(k => !(k in b) || na(a[k]) !== nb(b[k]));
    if (!bad.length) { this.pass++; return; }
    this.fail++;
    bad.slice(0, 3).forEach(k => this.lines.push('  NG  ' + this.name + ' ' + title + '［' + k + '］: ' + (k in b ? firstDiff(na(a[k]), nb(b[k])) : '新しい版に無い')));
    if (bad.length > 3) this.lines.push('        ほか ' + (bad.length - 3) + ' 項目: ' + bad.slice(3).join('・'));
  }
}
function comparePicture(rep, title, a, b, verA, verB) {
  const na = normalizer(a.state, verA), nb = normalizer(b.state, verB);
  rep.sameKeys(title + '・図の状態', a.state, b.state, na, nb);
  rep.sameKeys(title + '・図のレイヤ', a.layers, b.layers, na, nb);
}

async function openVersion(browser, file) {
  const page = await openTab(await browser.createBrowserContext());
  await page.setViewport({ width: 1440, height: 900 });
  await page.evaluateOnNewDocument(fixClockAndRandom);
  await page.goto(pathToFileURL(file).href);
  await page.waitForFunction(() => window.MDM && typeof window.MDM.run === 'function', { timeout: 90000 });
  await page.evaluate(installRegress);
  return { page, ver: await page.evaluate(() => MDM.appVer), call: (fn, ...args) => page.evaluate((f, a) => window.__reg[f](...a), fn, args) };
}

async function testVariant(rep, A, B, type, v, second) {
  const t = v.label, both = (fn, ...args) => Promise.all([A.call(fn, ...args), B.call(fn, ...args)]);
  const [da, db] = await both('draw', type, v);
  rep.same(t + '・置けるシェイプの一覧', JSON.stringify(da.shapes), JSON.stringify(db.shapes));
  comparePicture(rep, t + '・整列前', da.before, db.before, A.ver, B.ver);
  comparePicture(rep, t + '・整列後', da.after, db.after, A.ver, B.ver);
  const [oa, ob] = await both('output', second), na = normalizer(da.after.state, A.ver), nb = normalizer(db.after.state, B.ver);
  rep.same(t + '・SVG', na(oa.svg), nb(ob.svg));
  rep.same(t + '・PNG', oa.png, ob.png);
  rep.same(t + '・印刷用の HTML と用紙', na(oa.pdf + JSON.stringify(oa.paper)), nb(ob.pdf + JSON.stringify(ob.paper)));
  rep.sameKeys(t + '・保存データ', oa.saved, ob.saved, na, nb);
  const saved = await both('saved');
  for (const [title, html] of [['基準の版の保存ファイルを両方で開く', saved[0]], ['新しい版の保存ファイルを両方で開く', saved[1]]]) {
    const [pa, pb] = await both('open', html);
    rep.same(t + '・' + title + '・保存前とシェイプと接続線の数が同じ', da.after.state.nodes.length + '/' + da.after.state.edges.length, pb.state.nodes.length + '/' + pb.state.edges.length);
    comparePicture(rep, t + '・' + title, pa, pb, A.ver, B.ver);
  }
}

async function testType(browser, type, base, app) {
  const rep = new Report(type), t0 = Date.now(), tabs = [];
  try {
    tabs.push(...await Promise.all([openVersion(browser, base), openVersion(browser, app)]));
    const vs = VARIANTS[type] || VERT_HORZ;
    for (let i = 0; i < vs.length; i++) await testVariant(rep, tabs[0], tabs[1], type, vs[i], i > 0);
  } catch (e) { rep.fail++; rep.lines.push('  NG  ' + type + ' 中断: ' + (e && e.message)); }
  await Promise.all(tabs.map(x => x.page.browserContext().close().catch(() => {})));
  console.log((rep.fail ? 'NG  ' : 'ok  ') + type + ': 一致 ' + rep.pass + ' / 不一致 ' + rep.fail + '（' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒）' + (rep.lines.length ? '\n' + rep.lines.join('\n') : ''));
  return rep;
}

const arg = k => { const a = process.argv.find(x => x.startsWith('--' + k + '=')); return a && a.slice(k.length + 3); };
async function main() {
  const types = arg('types') ? arg('types').split(',') : TYPES, unknown = types.filter(t => !TYPES.includes(t));
  if (unknown.length) throw new Error('知らない図種です: ' + unknown.join(', '));
  const t0 = Date.now(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mdm-regress-')), src = arg('app') ? path.resolve(arg('app')) : appPath();
  const base = path.join(tmp, 'base.html'), app = path.join(tmp, 'app.html');   // 試験中に編集されても変わらないよう、開始時の写しを使う
  fs.writeFileSync(base, arg('base') ? fs.readFileSync(path.resolve(arg('base'))) : execFileSync('git', ['show', BASE_REV], { cwd: REPO, maxBuffer: 64 * 1024 * 1024 }));
  if (!arg('base')) {
    let s = fs.readFileSync(base, 'utf8');
    for (const [a, b] of INTENDED) { if (s.split(a).length !== 2) throw new Error('基準の版に、意図した変更を入れる所が見つかりません: ' + a); s = s.replace(a, () => b); }
    fs.writeFileSync(base, s);
  }
  fs.copyFileSync(src, app);
  console.log('基準の版: ' + (arg('base') || BASE_REV) + '\n新しい版: ' + src);
  const browser = await launchChrome(tmp), queue = types.slice(), reps = [];
  try {
    await Promise.all(Array.from({ length: PARALLEL }, async () => { while (queue.length) reps.push(await testType(browser, queue.shift(), base, app)); }));
  } finally { killChrome(browser); cleanUp(tmp); }
  const sum = k => reps.reduce((a, r) => a + r[k], 0), notes = [...new Set(reps.flatMap(r => [...r.notes]))];
  notes.forEach(n => console.log('注意 ' + n));
  console.log('\n一致 ' + sum('pass') + ' / 不一致 ' + sum('fail') + '（' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒）');
  exitNow(sum('fail') ? 1 : 0);
}
main().catch(e => { console.error(e); exitNow(1); });
