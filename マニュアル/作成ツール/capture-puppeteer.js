// 操作マニュアル用のスクリーンショット撮影（注釈付きの画面・手順の連続画面・部分拡大・実物画像）
//
// 使い方（リポジトリのルートで）:
//   node マニュアル/作成ツール/serve.js                    … 別ターミナルで起動したままにする
//   node マニュアル/作成ツール/capture-puppeteer.js        … 全部撮る（ルートの screenshots/manual/ へ出力）
//   node マニュアル/作成ツール/capture-puppeteer.js m03 m05 … 章を絞って撮る（撮影一覧 _manifest.json は既存分とマージ）
//   その後 node マニュアル/作成ツール/create-manual.js で .docx を作る
//   ポート 8765 をほかのプログラムが使っているときは、serve.js とこのスクリプトの両方に、同じ環境変数 PORT（例 PORT=8775）を付ける
//
// ブラウザ: puppeteer があればそれを、無ければ playwright の Chromium を使う（Windows＝npm install 済みの puppeteer／
//   クラウド・Linux＝NODE_PATH=/opt/node-tools/node_modules で playwright）。どちらでも同じ手順で撮れるよう、
//   差のある API（画面サイズ・ダブルクリック・待ち）は下の薄い関数で吸収している。
// Linux で撮るときは日本語が中国語フォント（WenQuanYi）に落ちて字形が変わるので、IPAPゴシックを優先させる fonts.conf を
//   一時ファイルに書いて FONTCONFIG_FILE で渡す（Windows では何もしない）。
//
// 方針: 操作はなるべく実際の UI（ボタンのクリック・実マウスのドラッグ・ホバー）を通す。内部状態の直接書き換えは
//   初期データの用意だけ＝撮った画面がそのまま「本当にそう動く」ことの確認になる。
// 注釈（赤枠・番号・カーソルの絵・矢印）は撮影直前にページ最前面へ重ねる SVG で描き、撮ったら外す。
//   対象が見つからないときは例外で止める（UI が変わって注釈が黙ってずれるのを防ぐ）。

const path = require('path');
const fs = require('fs');
const os = require('os');

// 使用中のアプリのキーボード入力に影響しないよう、撮影は画面に表示しない別のデスクトップで行う（Windows だけ）
require('../../MCPサーバー/test/hidden-desktop').runOnHiddenDesktop();

// マニュアル用の撮影対象。版を上げたらここも上げる（旧版はリネームで消えるため参照できなくなる）。
// serve.js はリポジトリのルートを配る＝本体は アプリケーション本体/ の下（日本語のフォルダ名は URL 用に符号化する）
const URL = 'http://localhost:' + (process.env.PORT || 8765) + '/' + encodeURI('アプリケーション本体/MultipurposeDiagramMaker_v9.2.2.html');
// 撮った画面はリポジトリのルートの screenshots/manual/（.gitignore 対象）
const outDir = path.join(__dirname, '..', '..', 'screenshots', 'manual');
// 画面全体の撮影の幅・高さ・2 倍の解像度。見出しバーのボタンの名前が全部表示される幅にする
const VW = 1600, VH = 900, DSF = 2;
const NW = 1240;   // 画面全体の図を撮影する幅。用紙の幅に縮小しても、欄と表の文字を読めるようにする
fs.mkdirSync(outDir, { recursive: true });

const wait = (ms) => new Promise(r => setTimeout(r, ms));

// ============================================================
//  ブラウザ起動（puppeteer／playwright の差を吸収）
// ============================================================
function setupLinuxFonts() {
  if (process.platform !== 'linux' || process.env.FONTCONFIG_FILE) return;
  const conf = `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <include ignore_missing="yes">/etc/fonts/fonts.conf</include>
  <match target="pattern">
    <test name="lang" compare="contains"><string>ja</string></test>
    <edit name="family" mode="prepend" binding="strong"><string>IPAPGothic</string></edit>
  </match>
  <alias binding="strong"><family>sans-serif</family><prefer><family>DejaVu Sans</family><family>IPAPGothic</family><family>Noto Color Emoji</family></prefer></alias>
  <selectfont><rejectfont><glob>/usr/share/fonts/truetype/wqy/*</glob><glob>/usr/share/fonts/opentype/unifont/*</glob></rejectfont></selectfont>
</fontconfig>
`;
  const p = path.join(os.tmpdir(), 'bdm-manual-fonts.conf');
  fs.writeFileSync(p, conf);
  process.env.FONTCONFIG_FILE = p;
}

async function launch() {
  setupLinuxFonts();
  let pp = null;
  try { pp = require('puppeteer'); } catch (e) { }
  if (pp) {
    // 必ず画面なし（headless）で、この PC の Chrome を使う。127.0.0.1 と localhost のほかへは通信させない（起動直後の部品の更新で待たされるのを防ぐ）
    const profile = fs.mkdtempSync(path.join(outDir, '..', '_chrome-'));   // 撮り終えたら消す（screenshots/ はコミット対象外）
    const browser = await pp.launch({
      headless: true, channel: 'chrome', userDataDir: profile, timeout: 90000, protocolTimeout: 180000,
      args: ['--proxy-server=direct://', '--proxy-bypass-list=*', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost'],
    });
    const page = await browser.newPage();
    await page.setViewport({ width: VW, height: VH, deviceScaleFactor: DSF });
    return {
      browser, page, kind: 'puppeteer', close: () => closeChrome(browser, profile),
      setSize: (w, h) => page.setViewport({ width: w, height: h, deviceScaleFactor: DSF }),
      dbl: (x, y) => page.mouse.click(x, y, { count: 2 }),
    };
  }
  const { chromium } = require('playwright');
  // 日付欄の表示の形（2026/11/02）は Chromium が環境変数 LANG で決める（locale の指定だけでは 11/02/2026 のまま）
  const browser = await chromium.launch({ env: Object.assign({}, process.env, { LANG: 'ja_JP.UTF-8', LC_ALL: 'ja_JP.UTF-8', LANGUAGE: 'ja' }) });
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: DSF, locale: 'ja-JP' });
  const page = await ctx.newPage();
  return {
    browser, page, kind: 'playwright', close: () => browser.close(),
    setSize: (w, h) => page.setViewportSize({ width: w, height: h }),
    dbl: (x, y) => page.mouse.dblclick(x, y),
  };
}

// Windows では browser.close() の後も Chrome が残ることがあるので、自分が起動したプロセスを直接止めてからプロファイルを消す
async function closeChrome(browser, profile) {
  const p = browser.process();
  // まず普通に閉じる（親だけを強制終了すると、子プロセスが残ってプロファイルをつかんだままになる）
  await Promise.race([browser.close().catch(() => { }), wait(8000)]);
  if (p && p.exitCode === null) p.kill('SIGKILL');
  for (let i = 0; i < 90; i++) {
    try { fs.rmSync(profile, { recursive: true, force: true }); return; } catch (e) { await wait(1000); }
  }
  console.log('  ブラウザの一時プロファイルを消せませんでした: ' + profile);
}

// ============================================================
//  ページ内ヘルパー（注釈・座標の解決）。goto のたびに入れ直す
// ============================================================
function pageHelpers() {
  const NSV = 'http://www.w3.org/2000/svg';
  const RED = '#dc2626';
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const nodeOf = (t) => {
    const all = S.nodes.filter(n => (n.text || '') === t || (n.sections && n.sections.some(s => s.text === t)));
    if (!all.length) throw new Error('注釈の対象ノードが見つかりません: ' + t);
    return all[0];
  };
  const d2c = (x, y) => {
    const svg = document.getElementById('diagram-svg');
    const m = svg.getScreenCTM();
    const p = svg.createSVGPoint(); p.x = x; p.y = y;
    const q = p.matrixTransform(m);
    return [q.x, q.y];
  };
  // 対象 → 画面上の矩形 {x,y,w,h}
  const box = (t) => {
    if (Array.isArray(t)) {   // 複数の対象の和集合
      const bs = t.map(box);
      const x0 = Math.min(...bs.map(b => b.x)), y0 = Math.min(...bs.map(b => b.y));
      const x1 = Math.max(...bs.map(b => b.x + b.w)), y1 = Math.max(...bs.map(b => b.y + b.h));
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    if (typeof t === 'string') t = { sel: t };
    let b;
    if (t.sel) {
      let els = [...document.querySelectorAll(t.sel)].filter(vis);
      if (t.text) els = els.filter(el => el.textContent.includes(t.text));
      if (t.i != null) els = els[t.i] ? [els[t.i]] : [];
      if (!els.length) throw new Error('注釈の対象が見つかりません: ' + t.sel + (t.text ? ' / ' + t.text : ''));
      const rs = els.map(el => el.getBoundingClientRect());
      const x0 = Math.min(...rs.map(r => r.left)), y0 = Math.min(...rs.map(r => r.top));
      const x1 = Math.max(...rs.map(r => r.right)), y1 = Math.max(...rs.map(r => r.bottom));
      b = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    } else if (t.node) {
      const n = nodeOf(t.node);
      const [x0, y0] = d2c(n.x, n.y), [x1, y1] = d2c(n.x + n.w, n.y + n.h);
      b = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    } else if (t.d) {   // 図の座標の矩形 [x,y,w,h]
      const [x0, y0] = d2c(t.d[0], t.d[1]), [x1, y1] = d2c(t.d[0] + t.d[2], t.d[1] + t.d[3]);
      b = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    } else if (t.c) {   // 画面座標の矩形 [x,y,w,h]
      b = { x: t.c[0], y: t.c[1], w: t.c[2], h: t.c[3] };
    } else throw new Error('注釈の対象の指定が不正です: ' + JSON.stringify(t));
    const pad = t.pad || 0;
    return { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
  };
  // 点の解決: [x,y]＝画面座標／{d:[x,y]}＝図の座標／{...対象, at:'c|t|b|l|r|tl|tr|bl|br', dx, dy}
  const pt = (p) => {
    if (Array.isArray(p)) return p;
    if (typeof p === 'string') p = { sel: p };   // 文字列の .at は String.prototype.at と衝突する
    if (p.dp) return d2c(p.dp[0], p.dp[1]);
    const b = box(p), at = p.at || 'c';
    let x = b.x + b.w / 2, y = b.y + b.h / 2;
    if (at.includes('l')) x = b.x; if (at.includes('r')) x = b.x + b.w;
    if (at.includes('t')) y = b.y; if (at.includes('b')) y = b.y + b.h;
    return [x + (p.dx || 0), y + (p.dy || 0)];
  };
  const mk = (tag, attrs, parent) => {
    const el = document.createElementNS(NSV, tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(el);
    return el;
  };
  // 注釈を描く。戻り値＝描いたものの外接矩形（切り抜きに含めるため）
  const draw = (items) => {
    clear();
    const W = innerWidth, H = innerHeight;
    const host = document.createElement('div');
    host.id = '__mnl_anno';
    host.style.cssText = 'position:fixed;left:0;top:0;width:' + W + 'px;height:' + H + 'px;pointer-events:none;z-index:2147483647';
    const svg = mk('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}` });
    host.appendChild(svg);
    document.body.appendChild(host);
    const defs = mk('defs', {}, svg);
    const mar = mk('marker', { id: '__mnl_ah', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
    mk('path', { d: 'M0,0 L10,5 L0,10 z', fill: RED }, mar);
    const ext = [];
    const grow = (x0, y0, x1, y1) => ext.push([x0, y0, x1, y1]);
    const badge = (x, y, num, r) => {
      r = r || 13;
      mk('circle', { cx: x, cy: y, r: r + 1.5, fill: '#fff' }, svg);
      mk('circle', { cx: x, cy: y, r, fill: RED }, svg);
      const t = mk('text', { x, y: y + r * 0.38, 'text-anchor': 'middle', 'font-size': r * 1.15, 'font-weight': 700, fill: '#fff', 'font-family': 'Arial,sans-serif' }, svg);
      t.textContent = String(num);
      grow(x - r - 2, y - r - 2, x + r + 2, y + r + 2);
    };
    const label = (x, y, text, side, fs) => {   // side: 'r'＝(x,y) の右に／'l'＝左に／'b'＝下に／'t'＝上に
      fs = fs || 13;
      const t = mk('text', { 'font-size': fs, 'font-weight': 700, fill: '#991b1b', 'font-family': 'sans-serif' }, svg);
      t.textContent = text;
      const tw = t.getComputedTextLength(), ph = fs + 10, pw = tw + 16;
      let bx = x, by = y - ph / 2;
      if (side === 'l') bx = x - pw;
      if (side === 'b') { bx = x - pw / 2; by = y; }
      if (side === 't') { bx = x - pw / 2; by = y - ph; }
      bx = Math.max(2, Math.min(W - pw - 2, bx)); by = Math.max(2, Math.min(H - ph - 2, by));
      const r = mk('rect', { x: bx, y: by, width: pw, height: ph, rx: 5, fill: '#fff', stroke: RED, 'stroke-width': 1.8 }, svg);
      svg.insertBefore(r, t);
      t.setAttribute('x', bx + 8); t.setAttribute('y', by + ph / 2 + fs * 0.36);
      grow(bx, by, bx + pw, by + ph);
    };
    const cursor = (x, y, kind) => {   // 矢印カーソル（先端＝(x,y)）／手のひら
      const g = mk('g', { transform: `translate(${x},${y}) scale(1.35)` }, svg);
      if (kind === 'hand') {
        mk('path', { d: 'M-2,-1 l0,-9 a2,2 0 0 1 4,0 l0,7 l0,-9 a2,2 0 0 1 4,0 l0,9 l0,-7 a2,2 0 0 1 4,0 l0,8 l0,-5 a2,2 0 0 1 4,0 l0,10 c0,6 -3,10 -9,10 l-2,0 c-4,0 -6,-3 -8,-6 l-4,-7 a2,2 0 0 1 3,-2 z', fill: '#fff', stroke: '#111', 'stroke-width': 1.2, 'stroke-linejoin': 'round' }, g);
        grow(x - 18, y - 20, x + 26, y + 30);
      } else {
        mk('path', { d: 'M0,0 L0,17 L4.2,13 L7.3,20 L10,18.8 L7,12 L12.5,12 Z', fill: '#fff', stroke: '#111', 'stroke-width': 1.3, 'stroke-linejoin': 'round' }, g);
        grow(x - 2, y - 2, x + 19, y + 29);
      }
    };
    for (const it of items) {
      if (it.box) {
        const b = box(it.box);
        const p = it.pad != null ? it.pad : 4;
        const x = b.x - p, y = b.y - p, w = b.w + p * 2, h = b.h + p * 2;
        mk('rect', { x, y, width: w, height: h, rx: it.rx != null ? it.rx : 6, fill: it.fill || 'none', stroke: it.sw === 0 ? 'none' : RED, 'stroke-width': it.sw || 3, 'stroke-dasharray': it.dash ? '8,5' : 'none' }, svg);
        grow(x - 2, y - 2, x + w + 2, y + h + 2);
        if (it.n != null) {
          const at = it.at || 'tl', r = it.r || 13;
          let bx = x, by = y;
          if (at.includes('r')) bx = x + w; if (at.includes('b')) by = y + h;
          if (at === 't' || at === 'b') bx = x + w / 2;
          if (at === 'l' || at === 'r') by = y + h / 2;
          if (it.inset) { bx += at.includes('r') ? -r - 3 : (at.includes('l') || at === 'tl' || at === 'bl' ? r + 3 : 0); by += at.includes('b') ? -r - 3 : (at.includes('t') ? r + 3 : 0); }
          if (it.out) { bx += at.includes('r') ? r + 3 : (at.includes('l') ? -r - 3 : 0); by += at.includes('b') ? r + 3 : (at.includes('t') ? -r - 3 : 0); }
          bx += it.bdx || 0; by += it.bdy || 0;
          badge(bx, by, it.n, r);
          if (it.label) label(bx + (it.labelSide === 'l' ? -r - 4 : r + 4), by, it.label, it.labelSide || 'r', it.fs);
        } else if (it.label) {
          const side = it.labelSide || 'b';
          const lx = side === 'r' ? x + w + 6 : side === 'l' ? x - 6 : x + w / 2;
          const ly = side === 'b' ? y + h + 6 : side === 't' ? y - 6 : y + h / 2;
          label(lx, ly, it.label, side, it.fs);
        }
      }
      if (it.badge != null) { const [x, y] = pt(it.at); badge(x, y, it.badge, it.r); if (it.label) label(x + (it.r || 13) + 4, y, it.label, 'r', it.fs); }
      if (it.arrow) {
        const [x0, y0] = pt(it.arrow[0]), [x1, y1] = pt(it.arrow[1]);
        mk('line', { x1: x0, y1: y0, x2: x1, y2: y1, stroke: RED, 'stroke-width': it.sw || 3, 'stroke-dasharray': it.solid ? 'none' : '7,5', 'marker-end': 'url(#__mnl_ah)' }, svg);
        grow(Math.min(x0, x1) - 6, Math.min(y0, y1) - 6, Math.max(x0, x1) + 6, Math.max(y0, y1) + 6);
      }
      if (it.cursor) { const [x, y] = pt(it.cursor); cursor(x, y, it.kind); }
      if (it.text) { const [x, y] = pt(it.at); label(x, y, it.text, it.side || 'r', it.fs); }
    }
    if (!ext.length) return null;
    const x0 = Math.min(...ext.map(e => e[0])), y0 = Math.min(...ext.map(e => e[1]));
    const x1 = Math.max(...ext.map(e => e[2])), y1 = Math.max(...ext.map(e => e[3]));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  const clear = () => { document.getElementById('__mnl_anno')?.remove(); };
  window.__mnl = { box, pt, draw, clear, d2c, nodeOf };
}

// ============================================================
//  撮影の共通処理
// ============================================================
let B, page;          // B＝launch() の戻り値
const manifest = {};  // name → {w,h,kind}（CSS px）

async function installHelpers() { await page.evaluate(pageHelpers); }
const ev = (fn, arg) => page.evaluate(fn, arg);
const pt = (p) => page.evaluate((p) => window.__mnl.pt(p), p);
const box = (t) => page.evaluate((t) => window.__mnl.box(t), t);

// 新しいページで図種を選んだ状態から始める（各章の撮影は互いに影響しないよう毎回読み込み直す）
async function open(type, opts = {}) {
  if (opts.size) await B.setSize(opts.size[0], opts.size[1]);
  else await B.setSize(VW, VH);
  await page.goto(URL, { waitUntil: 'load', timeout: 90000 });
  await page.waitForSelector('#new-modal');
  await installHelpers();
  // 全体縮小図は、図の一部だけを切り抜く画面に重ならないよう、使う画面だけで表示する（opts.mini）
  await ev((mini) => { ui.mini = mini; }, !!opts.mini);
  if (opts.today) await setToday(opts.today);
  if (type) {
    await ev((t) => { doSelectDiagramType(t); markSaved(); }, type);
    await wait(250);
  }
}
// 縦メニューの項目（サイドバーの内容）と、右側の欄を開く
const pane = async (p) => { await ev((p) => uiPane(p, true), p); await wait(200); };
const dock = async (t) => { await ev((t) => uiDock(t), t); await wait(250); };
// 見出しバーのメニュー（編集・揃え・保存・出力）を開いて、項目を押す
const openMenu = async (btn) => { await page.click(btn); await wait(200); };
const pickMenu = async (btn, menu, text) => { await openMenu(btn); await click({ sel: menu + ' button', text }); };
// マウスを、図にもボタンにも重ならない所（縦メニューの空いた所）へ動かす
const PARK = [2, 600];   // 縦メニューのボタンの外（撮影の瞬間だけ、半分の座標にホバーの表示が付くことがあるので、左端に寄せる）
const park = () => page.mouse.move(PARK[0], PARK[1]);
// 未保存フラグを落とす（撮影中に「保存しますか」が割り込むのを防ぐ）
const clean = () => ev(() => { try { markSaved(); } catch (e) { } });

// 図の座標 → 画面座標
const d2c = (x, y) => page.evaluate(([x, y]) => window.__mnl.d2c(x, y), [x, y]);

// 「今日」を、決めた日時にする（撮る日によって、日付の表示が変わらないようにする）。画面を読み込み直すと元に戻る
const setToday = (t) => ev((t) => {
  const D = window.__realDate = window.__realDate || Date, at = new D(t).getTime();
  window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(at); } static now() { return at; } };
}, t);

async function move(p, steps = 8) { const [x, y] = await pt(p); await page.mouse.move(x, y, { steps }); return [x, y]; }
async function click(p) { const [x, y] = await move(p); await page.mouse.down(); await page.mouse.up(); await wait(120); return [x, y]; }
async function dblclick(p) { const [x, y] = await move(p); await B.dbl(x, y); await wait(200); return [x, y]; }
async function drag(a, b, opts = {}) {
  const [x0, y0] = await move(a, 4);
  await page.mouse.down();
  const [x1, y1] = await pt(b);
  await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 6 });
  await page.mouse.move(x1, y1, { steps: 8 });
  if (!opts.hold) { await page.mouse.up(); await wait(150); }
  return [x1, y1];
}
async function clickSel(sel) { await page.click(sel); await wait(150); }
// 入力欄の文字を全部選んでから打ち直す。ヘッドレスの Chrome ではトリプルクリックで全部選ばれないことがあり、
// 打った文字が元の文字の後ろに追加されていた（2026-11-17・「役職名総務部長」になった）。
// page.$eval は、セレクターで選んだ要素に関数を実行する puppeteer／playwright の API（文字列を評価する eval ではない）
async function retype(sel, v) { await page.click(sel); await page.$eval(sel, el => el.select()); await page.keyboard.type(v); }

// 画面の撮影。opts:
//   clip   … 省略＝画面全体（JPEG）／対象（box と同じ指定）＝その範囲を切り抜き（PNG）
//   pad    … 切り抜きの余白（CSS px・既定 16）
//   anno   … 注釈の配列（pageHelpers の draw を参照）
//   noAnnoInClip … 注釈の外接矩形を切り抜きに含めない
//   within … 切り抜きをこの対象の範囲に収める（例 '#canvas-wrap'＝サイドバーの端を写さない）
//   quick  … true＝簡易書式（選択したシェイプの上のボタン列）も写す。省略＝切り抜きでは隠す（途中で切れて写るため）
//   fmt    … 'png'|'jpeg' を明示
async function shot(name, opts = {}) {
  let annoBox = null;
  if (opts.anno && opts.anno.length) annoBox = await page.evaluate((a) => window.__mnl.draw(a), opts.anno);
  const quickVisible = (v) => ev((v) => { const q = document.querySelector('.quick-fmt'); if (q) q.style.visibility = v; }, v);
  if (opts.clip && !opts.quick) await quickVisible('hidden');
  await wait(60);
  const vw = page.viewportSize ? page.viewportSize().width : (page.viewport() || {}).width;
  const vh = page.viewportSize ? page.viewportSize().height : (page.viewport() || {}).height;
  let clip = null;
  if (opts.clip) {
    let b = await box(opts.clip);
    if (annoBox && !opts.noAnnoInClip) {
      const x0 = Math.min(b.x, annoBox.x), y0 = Math.min(b.y, annoBox.y);
      const x1 = Math.max(b.x + b.w, annoBox.x + annoBox.w), y1 = Math.max(b.y + b.h, annoBox.y + annoBox.h);
      b = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    const p = opts.pad != null ? opts.pad : 16;
    let lim = { x: 0, y: 0, w: vw, h: vh };
    if (opts.within) lim = await box(opts.within);
    const x0 = Math.max(0, lim.x, Math.floor(b.x - p)), y0 = Math.max(0, lim.y, Math.floor(b.y - p));
    const x1 = Math.min(vw, lim.x + lim.w, Math.ceil(b.x + b.w + p)), y1 = Math.min(vh, lim.y + lim.h, Math.ceil(b.y + b.h + p));
    clip = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }
  const fmt = opts.fmt || (clip ? 'png' : 'jpeg');
  const file = name + (fmt === 'png' ? '.png' : '.jpg');
  const so = { path: path.join(outDir, file), type: fmt };
  if (fmt === 'jpeg') so.quality = 88;
  if (clip) so.clip = clip;
  if (B.kind === 'puppeteer') so.captureBeyondViewport = false;   // true（既定）だと、撮る間だけ画面の大きさが変わり、スクロール位置とホバーの表示がずれる
  await page.screenshot(so);
  await page.evaluate(() => window.__mnl.clear());
  await quickVisible('');
  manifest[name] = { file, w: clip ? clip.width : vw, h: clip ? clip.height : vh, dsf: DSF };
  console.log('  ' + file + '  ' + manifest[name].w + '×' + manifest[name].h);
}

// ============================================================
//  作例データ
// ============================================================
// 承認フロー（スイムレーン・3レーン）。座標は図の座標（シェイプの中心）
async function sampleApproval() {
  await ev(() => {
    S.lanes.forEach((l, i) => { l.name = ['申請者', '上長', '総務部'][i] || l.name; });
    const lx = (i) => laneX(S.lanes[i].id) + S.lanes[i].w / 2;
    const h = headerSize();
    const a = addNode('terminal', lx(0), h + 60, { text: '開始' });
    const b = addNode('rect', lx(0), h + 140, { text: '申請書を作成' });
    const c = addNode('rect', lx(1), h + 220, { text: '内容を確認' });
    const d = addNode('diamond', lx(1), h + 320, { text: '承認する?' });
    const e = addNode('rect', lx(2), h + 420, { text: '受付・登録' });
    const f = addNode('terminal', lx(2), h + 500, { text: '終了' });
    addEdge(a.id, b.id); addEdge(b.id, c.id); addEdge(c.id, d.id);
    const ok = addEdge(d.id, e.id); addEdge(e.id, f.id);
    const ng = addEdge(d.id, b.id);
    S.edges.find(x => x.id === ok).label = 'はい';
    S.edges.find(x => x.id === ng).label = '差戻し';
    const nm = document.getElementById('diagram-name'); nm.value = '経費精算の承認フロー'; onDiagramNameInput(nm.value);
    S.sel = []; snap(); render(); lanePanel(); markSaved();
  });
}

// ============================================================
//  章ごとの撮影
// ============================================================
const sections = {};

// ---------- 表紙・第1章（記号の見本） ----------
sections.m01 = async () => {
  await open('swimlane');
  await sampleApproval();
  await park();
  await ev(() => hint(''));
  await shot('m00_cover');
  await open('flowchart');
  await ev(() => {
    addNode('rect', 200, 120, { text: 'シェイプA' });
    addNode('rect', 470, 120, { text: 'シェイプB' });
    S.sel = []; render(); markSaved();
  });
  await shot('m01_legend', {
    clip: [{ node: 'シェイプA', pad: 30 }, { node: 'シェイプB', pad: 30 }], pad: 24, within: '#canvas-wrap',
    // 番号は manual-content.js の 1.1 の説明表（①枠 ②カーソル ③矢印 ④札）と同じ順
    anno: [
      { box: { node: 'シェイプA' }, n: 1, at: 'tl', pad: 6 },
      { cursor: { node: 'シェイプA', at: 'c', dx: 20, dy: 4 } },
      { badge: 2, at: { node: 'シェイプA', at: 'c', dx: 30, dy: 48 } },
      { arrow: [{ node: 'シェイプA', at: 'r', dx: 12 }, { node: 'シェイプB', at: 'l', dx: -12 }] },
      { badge: 3, at: { node: 'シェイプB', at: 'l', dx: -70, dy: -24 } },
      { text: '補足の説明', at: { node: 'シェイプB', at: 'b', dy: 30 }, side: 'b' },
      { badge: 4, at: { node: 'シェイプB', at: 'b', dx: -64, dy: 42 } },
    ],
  });
};

// ---------- 第2章 新しい図の作成 ----------
sections.m02 = async () => {
  await clearBackups();
  await recentDoc('flowchart', '問い合わせ対応フロー', '2026-12-18T11:20', () => {
    const id = [['terminal', '受付', 80], ['rect', '内容確認', 170], ['diamond', '回答実績あり', 270], ['rect', '回答文の送付', 380], ['terminal', '完了', 470]].map(([t, text, y]) => addNode(t, 240, y, { text }).id);
    id.slice(1).forEach((x, i) => addEdge(id[i], x));
  });
  await open('swimlane'); await setToday('2026-12-23T09:15'); await sampleApproval(); await keepNowDoc();
  await open(null); await setToday('2026-12-23T10:00'); await ev(() => startDraw()); await wait(500);
  await ev(() => document.activeElement.blur());
  await shot('m02_01_dialog', {
    clip: '#new-modal-box', pad: 12,
    anno: [
      { box: { sel: '#new-modal-box button', text: 'ファイルを開く' }, n: 1, at: 'l', out: true, pad: 2 },
      { box: { sel: '.nm-docs button' }, n: 2, at: 'l', out: true, pad: 3 },
      { box: { sel: '.dtype-card', i: 0 }, n: 3, at: 'l', out: true, pad: 3 },
      { cursor: { sel: '.dtype-card', i: 0, at: 'c', dx: 30, dy: 6 } },
      { box: '#nm-templates', n: 4, at: 'l', out: true, pad: 3 },
      { box: '#btn-nm-claude', n: 5, at: 'l', out: true, pad: 3 },
    ],
  });
  await click({ sel: '.dtype-card', i: 0 });
  await clean();
  await park();
  await shot('m02_02_editor');
};

// 「最近使用した図」に表示する図を作り、自動バックアップと同じ仕組みで保管する
const keepNowDoc = () => ev(async () => { keepAuto(''); await _keepQ; markSaved(); });
async function recentDoc(type, name, at, build) {
  await open(type); await setToday(at); await ev(build);
  await ev((name) => { const nm = document.getElementById('diagram-name'); nm.value = name; onDiagramNameInput(name); S.sel = []; snap(); render(); }, name);
  await keepNowDoc();
}

// ---------- 第4章 シェイプの基本操作 ----------
// 3 レーンの空のスイムレーン（レーン名つき）
async function lanes3(names = ['申請者', '上長', '総務部']) {
  await ev((nm) => { S.lanes.forEach((l, i) => { l.name = nm[i] || l.name; }); render(); lanePanel(); markSaved(); }, names);
}
// レーン i の中心 x と、見出し下からの y（図の座標）
const lanePt = (i, y) => page.evaluate(([i, y]) => [laneX(S.lanes[i].id) + S.lanes[i].w / 2, headerSize() + y], [i, y]);

sections.m04 = async () => {
  // ---- 4.1 配置（クリック）----
  await open('swimlane'); await lanes3();
  await click('#ps-rect');
  const [px, py] = await lanePt(0, 120);
  const cpt = await d2c(px, py);
  const palArea = [{ sel: '#ps-rect' }, { sel: '#ps-crosslane' }, { d: [px - 120, py - 120, 240, 200] }];
  await shot('m04_place_1', {
    clip: palArea, pad: 10,
    anno: [{ box: '#ps-rect', n: 1, at: 'r', out: true, pad: 3 }, { cursor: { sel: '#ps-rect', at: 'c', dx: 10, dy: 4 } }],
  });
  await page.mouse.move(cpt[0], cpt[1], { steps: 6 });
  await wait(200);
  await shot('m04_place_1b', {
    clip: palArea, pad: 10,
    anno: [{ cursor: cpt }],
  });
  await page.mouse.down(); await page.mouse.up(); await wait(250);
  await page.keyboard.press('Escape'); await wait(150);
  await shot('m04_place_2', {
    clip: palArea, pad: 10,
    anno: [{ box: { node: 'プロセス' }, n: 2, at: 'tr', out: true, pad: 4 }, { cursor: [cpt[0] + 20, cpt[1] + 8] }],
  });
  // ---- ドラッグ＆ドロップ ----
  const [qx, qy] = await lanePt(1, 260);
  const q = await d2c(qx, qy);
  const a0 = await pt({ sel: '#ps-diamond', at: 'c' });
  await drag(a0, q, { hold: true });
  await wait(250);
  await shot('m04_place_drag', {
    clip: [{ sel: '#ps-diamond' }, { d: [qx - 120, qy - 80, 200, 160] }], pad: 10,
    anno: [{ arrow: [[a0[0] + 14, a0[1]], [q[0] - 40, q[1]]] }, { cursor: q }],
  });
  await page.mouse.up(); await wait(250);
  // ---- 重ねて置き換え ----
  await ev(() => {
    const n = S.nodes.find(n => n.type === 'diamond'); n.text = '承認する?';
    const r = S.nodes.find(n => n.type === 'rect'); r.text = '内容を確認'; render(); markSaved();
  });
  const t0 = await pt({ sel: '#ps-note', at: 'c' });
  const t1 = await pt({ node: '内容を確認', at: 'c', dx: 30, dy: 8 });
  const rArea = { node: '内容を確認', pad: 60 };
  const rBox = await box(rArea);
  await drag(t0, t1, { hold: true });
  await wait(300);
  await shot('m04_replace_1', { clip: { c: [rBox.x, rBox.y, rBox.w, rBox.h] }, pad: 0, within: '#canvas-wrap', anno: [{ cursor: t1 }] });
  await page.mouse.up(); await wait(300);
  await park();
  await ev(() => { S.sel = []; render(); });
  await shot('m04_replace_2', { clip: { c: [rBox.x, rBox.y, rBox.w, rBox.h] }, pad: 0, within: '#canvas-wrap' });

  // ---- 4.2 範囲選択 ----
  await open('flowchart');
  await ev(() => {
    addNode('rect', 180, 140, { text: 'タスクA' });
    addNode('rect', 380, 140, { text: 'タスクB' });
    addNode('rect', 280, 280, { text: 'タスクC' });
    addNode('rect', 560, 300, { text: 'タスクD' });
    S.sel = []; render(); markSaved();
  });
  const m0 = await d2c(80, 80), m1 = await d2c(470, 340);
  await drag(m0, m1, { hold: true }); await wait(200);
  await shot('m04_marquee', {
    clip: { d: [40, 50, 640, 340] }, pad: 0,
    anno: [{ cursor: m1 }, { badge: 1, at: [m0[0] - 4, m0[1] - 4] }],
  });
  await page.mouse.up(); await wait(200);
  await park();
  await shot('m04_marquee_2', { clip: { d: [40, 50, 640, 340] }, pad: 0 });

  // ---- 4.3 移動とガイド（スイムレーン）----
  await open('swimlane'); await lanes3();
  await ev(() => {
    const lx = (i) => laneX(S.lanes[i].id) + S.lanes[i].w / 2, h = headerSize();
    const a = addNode('rect', lx(0), h + 120, { text: '申請書を作成' });
    const b = addNode('rect', lx(1), h + 220, { text: '内容を確認' });
    addEdge(a.id, b.id);
    S.sel = []; render(); markSaved();
  });
  {
    const st = await pt({ node: '内容を確認', at: 'c' });
    const L = await ev(() => [laneX(S.lanes[1].id), S.lanes[1].w]);
    const g = await d2c(L[0] + L[1] * 0.25, 0);
    await page.mouse.move(st[0], st[1], { steps: 3 }); await page.mouse.down();
    await page.mouse.move(st[0] - 20, st[1] + 30, { steps: 5 });
    await page.mouse.move(g[0] + 3, st[1] + 79, { steps: 8 });
    await wait(250);
    await shot('m04_move_guide', {
      clip: { d: [L[0] - 30, 44, L[1] + 60, 330] }, pad: 0,
      anno: [{ cursor: [g[0] + 3, st[1] + 79] }],
    });
    await page.mouse.up(); await wait(200);
  }
  // ---- 4.4 リサイズ ----
  await open('flowchart');
  await ev(() => { const n = addNode('rect', 260, 200, { text: '内容を確認' }); S.sel = [n.id]; render(); markSaved(); });
  {
    const br = await pt({ node: '内容を確認', at: 'br' });
    await shot('m04_resize_1', {
      clip: { node: '内容を確認', pad: 60 }, pad: 6,
      anno: [{ box: { node: '内容を確認', pad: 7 }, dash: true, sw: 2, label: '8つのハンドル', labelSide: 'b' }, { cursor: [br[0] + 1, br[1] + 1] }],
    });
    const ob = await box({ node: '内容を確認' });
    await page.mouse.move(br[0], br[1], { steps: 3 }); await page.mouse.down();
    await page.mouse.move(br[0] + 50, br[1] + 30, { steps: 8 }); await wait(200);
    await shot('m04_resize_2', {
      clip: { node: '内容を確認', pad: 60 }, pad: 6,
      anno: [{ box: { c: [ob.x, ob.y, ob.w, ob.h] }, pad: 0, dash: true, sw: 2, rx: 4 }, { cursor: [br[0] + 50, br[1] + 30] }],
    });
    await page.mouse.up(); await wait(200);
  }
  await open('flowchart');
  await ev(() => {
    addNode('rect', 150, 120, { text: '短い' });
    addNode('rect', 400, 120, { text: '申請内容を確認し、不備があれば申請者へ差し戻す' });
    S.sel = []; render(); markSaved();
  });
  await shot('m04_autofit', { clip: [{ node: '短い', pad: 30 }, { node: '申請内容を確認し、不備があれば申請者へ差し戻す', pad: 30 }], pad: 6 });

  // ---- 4.5 文字の編集 ----
  await open('swimlane'); await lanes3();
  await ev(() => {
    const lx = (i) => laneX(S.lanes[i].id) + S.lanes[i].w / 2, h = headerSize();
    addNode('rect', lx(0), h + 100, { text: '申請書を作成' });
    const n = addNode('note', lx(1), h + 100, { text: '内容を確認' });
    n.note = '金額と添付書類を確かめる'; render(); markSaved();
  });
  const eb = await box({ node: '申請書を作成', pad: 40 });
  const eArea = { c: [eb.x, eb.y, eb.w + 40, eb.h] };
  await dblclick({ node: '申請書を作成' });
  await page.keyboard.press('End');
  await page.keyboard.type('する', { delay: 30 });
  await wait(250);
  await shot('m04_edit_1', { clip: eArea, pad: 0, within: '#canvas-wrap' });
  await page.keyboard.press('Enter'); await wait(200);
  await park();
  await ev(() => { S.sel = []; render(); });
  await shot('m04_edit_2', { clip: eArea, pad: 0, within: '#canvas-wrap' });
  // 説明有（名称欄と説明欄）
  {
    const nb = await box({ node: '内容を確認' });
    await shot('m04_note_areas', {
      clip: { node: '内容を確認', pad: 40 }, pad: 6, within: '#canvas-wrap',
      anno: [
        { box: { c: [nb.x + 3, nb.y + 3, nb.w - 6, 30] }, n: 1, at: 'l', out: true, pad: 0, sw: 2 },
        { box: { c: [nb.x + 3, nb.y + 35, nb.w - 6, nb.h - 38] }, n: 2, at: 'l', out: true, pad: 0, sw: 2 },
      ],
    });
    await dblclick([nb.x + nb.w / 2, nb.y + nb.h - 12]);
    await wait(250);
    await shot('m04_note_edit', { clip: { node: '内容を確認', pad: 40 }, pad: 6, within: '#canvas-wrap' });
    await page.keyboard.press('Escape');
  }

  // ---- 4.6 重ね置き（書類・データ・補足情報）----
  await open('swimlane'); await lanes3();
  await ev(() => {
    const L = (i) => laneX(S.lanes[i].id), W = (i) => S.lanes[i].w, h = headerSize();
    const a = addNode('rect', L(0) + W(0) / 2, h + 100, { text: '申請書を作成' });
    const b = addNode('rect', L(1) + W(1) / 2, h + 240, { text: '内容を確認' });
    addEdge(a.id, b.id);
    addNode('doc', L(0) + W(0) / 2 + 82, h + 150, { text: '申請書' });
    addNode('parallelogram', L(1) + 2, h + 300, { text: '経費データ' });
    addNode('supplement', L(2) + W(2) / 2, h + 120, { text: '5万円以上は部長決裁' });
    S.sel = []; render(); markSaved();
  });
  await park();
  await shot('m04_overlay', {
    clip: { d: [0, 0, 680, 380] }, pad: 0,
    anno: [
      { box: { node: '申請書' }, n: 1, at: 'tr', out: true, pad: 4 },
      { box: { node: '経費データ' }, n: 2, at: 'br', out: true, pad: 4 },
      { box: { node: '5万円以上は部長決裁' }, n: 3, at: 'tr', out: true, pad: 4 },
    ],
  });
  // 書類どうしの芯そろえ・等間隔
  await open('flowchart');
  await ev(() => {
    addNode('doc', 160, 160, { text: '申請書' });
    addNode('doc', 160 + 64, 160, { text: '領収書' });
    addNode('doc', 360, 196, { text: '見積書' });
    S.sel = []; render(); markSaved();
  });
  {
    const st = await pt({ node: '見積書', at: 'c' });
    const L = await pt({ node: '領収書', at: 'c' });
    await page.mouse.move(st[0], st[1], { steps: 3 }); await page.mouse.down();
    await page.mouse.move(st[0] - 30, st[1] - 10, { steps: 5 });
    await page.mouse.move(L[0] + 66, L[1] + 3, { steps: 8 });
    await wait(250);
    await shot('m04_overlay_snap', {
      clip: [{ node: '申請書', pad: 40 }, { node: '見積書', pad: 40 }], pad: 6,
      anno: [{ cursor: [L[0] + 66, L[1] + 3] }],
    });
    await page.mouse.up(); await wait(200);
  }
  // 書類を接続線の上へ（線に吸い付くとピンクの帯）
  await open('flowchart');
  await ev(() => {
    S.gridOn = false; updateGridBtn();
    const a = addNode('rect', 160, 180, { text: '見積を作成' });
    const b = addNode('rect', 560, 180, { text: '見積を送付' });
    addEdge(a.id, b.id);
    addNode('doc', 360, 300, { text: '見積書' });
    S.sel = []; render(); markSaved();
  });
  {
    const st = await pt({ node: '見積書', at: 'c' });
    const ly = await ev(() => { const a = S.nodes.find(n => n.text === '見積を作成'); return a.y + a.h / 2; });
    const tgt = await d2c(360, ly + 5);
    await page.mouse.move(st[0], st[1], { steps: 3 }); await page.mouse.down();
    await page.mouse.move(st[0] + 10, st[1] - 40, { steps: 5 });
    await page.mouse.move(tgt[0], tgt[1], { steps: 8 });
    await wait(250);
    const ok = await ev(() => { const d = S.nodes.find(n => n.text === '見積書'), a = S.nodes.find(n => n.text === '見積を作成'); return Math.abs(d.y + overlayCoreDY(d) - (a.y + a.h / 2)) < 0.5; });
    if (!ok) throw new Error('書類が接続線に吸い付いていません');
    await shot('m04_overlay_line', {
      clip: [{ node: '見積を作成', pad: 30 }, { node: '見積を送付', pad: 30 }, { node: '見積書', pad: 30 }], pad: 6,
      anno: [{ cursor: tgt }],
    });
    await page.mouse.up(); await wait(200);
  }

  // ---- 4.7 ハンドツール ----
  await open('swimlane'); await sampleApproval();
  await clickSel('#btn-hand');
  await click({ node: '内容を確認' });
  {
    const c = await pt({ node: '内容を確認', at: 'c' });
    const hp = [c[0] + 330, c[1] + 40];
    await page.mouse.move(hp[0], hp[1], { steps: 3 });
    await shot('m04_hand', {
      anno: [
        { box: '#btn-hand', n: 1, at: 'b', out: true, pad: 0 },
        { box: { node: '内容を確認' }, n: 2, at: 'tr', out: true, pad: 8 },
        { cursor: hp, kind: 'hand' },
        { badge: 3, at: [hp[0] + 40, hp[1] - 10] },
      ],
    });
  }

  // ---- 4.8 複数レーンプロセス ----
  await open('swimlane'); await lanes3();
  await click('#ps-crosslane');
  {
    const [x, y] = await lanePt(0, 200);
    const c = await d2c(x, y);
    await page.mouse.move(c[0], c[1], { steps: 4 }); await page.mouse.down(); await page.mouse.up(); await wait(300);
    await ev(() => clearPal());
    await park();
    const n = await ev(() => S.nodes.find(n => n.type === 'crosslane').text);
    await click({ node: n });
    await park(); await wait(150);
    await shot('m04_cross', {
      clip: { d: [0, 0, 680, 330] }, pad: 0,
      anno: [
        { badge: 1, at: { node: n, at: 'r', dx: 30 } },
        { badge: 2, at: { node: n, at: 'b', dy: 24 } },
      ],
    });
  }
};

// ---------- 第2章 画面構成 ----------
// メニューの項目のうち、絵と名前だけの範囲（右端のキーの表記と空白を入れない）
const menuItem = (menu, text) => ev(([menu, text]) => {
  const b = [...document.querySelectorAll(menu + ' button')].find(x => x.textContent.includes(text));
  if (!b) throw new Error('メニューの項目が見つかりません: ' + text);
  const a = b.querySelector('svg').getBoundingClientRect(), c = b.querySelector('span').getBoundingClientRect();
  return { c: [a.left, Math.min(a.top, c.top), c.right - a.left, Math.max(a.bottom, c.bottom) - Math.min(a.top, c.top)] };
}, [menu, text]);

// 見出しバー（1 枚だと文書で小さくなるので、左右に分ける）と、ボタン・メニューの実物画像
async function captureTitleBar() {
  const bar = (sel, n) => ({ box: sel, n, at: 'b', out: true, pad: 0, r: 11, rx: 4, sw: 2 });
  const mask = { box: { c: [0, 52, VW, 40] }, pad: 0, sw: 0, fill: '#fff', rx: 0 };   // 下の画面を白で隠し、番号を読みやすくする
  await shot('m03_02_bar_a', {
    clip: ['#ab-brand', '#btn-fmt', { c: [0, 0, 10, 80] }], pad: 6, noAnnoInClip: true,
    anno: [mask, { ...bar('#dtype-label', 1), at: 'l' }, bar('#diagram-name', 2),
      bar([{ sel: '#app-title-bar .ab', text: '元に戻す' }, { sel: '#app-title-bar .ab', text: 'やり直す' }], 3),
      bar(['#btn-select', '#btn-hand'], 4), bar('#btn-edit', 5), bar('#btn-arrange', 6), bar('#btn-align', 7), bar('#btn-brush', 8), bar('#btn-fmt', 9)],
  });
  await shot('m03_02_bar_b', {
    clip: ['#btn-cmd', '#btn-claude', { sel: '#btn-claude', at: 'b', pad: 26 }], pad: 6, noAnnoInClip: true,
    anno: [mask, bar('#btn-cmd', 10), bar([{ sel: '#app-title-bar .zm', i: 0 }, { sel: '#app-title-bar .zm', i: 1 }], 11), bar('#btn-fit', 12),
      bar(['#btn-save', '#btn-save-more'], 13), bar('#btn-out', 14), bar('#btn-claude', 15)],
  });
  const btns = [
    ['undo', { sel: '#app-title-bar .ab', text: '元に戻す' }], ['redo', { sel: '#app-title-bar .ab', text: 'やり直す' }],
    ['select', '#btn-select'], ['connect', '#btn-connect'], ['hand', '#btn-hand'], ['edit', '#btn-edit'], ['arrange', '#btn-arrange'], ['alignmenu', '#btn-align'],
    ['brush', '#btn-brush'], ['fmt', '#btn-fmt'], ['cmd', '#btn-cmd'], ['zoom', [{ sel: '#app-title-bar .zm', i: 0 }, { sel: '#app-title-bar .zm', i: 1 }]],
    ['fit', '#btn-fit'], ['save', ['#btn-save', '#btn-save-more']], ['out', '#btn-out'], ['claude', '#btn-claude'],
  ];
  for (const [nm, t] of btns) await shot('btn_' + nm, { clip: t, pad: 0 });
}
async function captureMenus() {
  await ev(() => { S.sel = S.nodes.slice(0, 3).map(n => n.id); render(); });
  await openMenu('#btn-edit');
  await shot('m03_menu_edit', { clip: ['#btn-edit', '#menu-edit'], pad: 6 });
  await openMenu('#btn-edit');
  await openMenu('#btn-save-more');
  await shot('m03_menu_save', { clip: [{ sel: '#btn-save' }, '#menu-save'], pad: 6 });
  await openMenu('#btn-save-more');
  await openMenu('#btn-out');
  await shot('m03_menu_out', { clip: ['#btn-out', '#menu-out'], pad: 6 });
  await openMenu('#btn-out');
  await openMenu('#zoom-label');
  await shot('m03_menu_zoom', { clip: ['#zoom-label', '#menu-zoom'], pad: 6 });
  await openMenu('#zoom-label');
  await ev(() => { S.sel = []; render(); });
}

sections.m03 = async () => {
  await open('swimlane');
  await sampleApproval();
  await captureTitleBar();
  await captureMenus();
  // 全体図（シェイプを選び、右側の欄に書式を表示したところ）
  await dock('fmt');
  await click({ node: '内容を確認' });
  await page.mouse.move(1180, 700); await wait(200);
  await shot('m03_01_overview', {
    anno: [
      { box: '#app-title-bar', pad: -2 },
      { badge: 1, at: { sel: '#btn-fmt', at: 'r', dx: 30 }, label: '見出しバー' },
      { box: '#side-nav', n: 2, at: 'b', inset: true, pad: -2, bdy: -90 },
      { box: '#sidebar', n: 3, label: 'サイドバー', at: 'br', inset: true, labelSide: 'l', pad: -3 },
      { box: '#canvas-wrap', n: 4, label: 'キャンバス（図を作る所）', at: 'tr', inset: true, labelSide: 'l', pad: -4 },
      { box: '#dock', n: 5, label: '右側の欄', at: 'br', inset: true, labelSide: 'l', pad: -3 },
      { box: '#hint', n: 6, label: 'ヒント帯', at: 'l', labelSide: 'l', pad: 3 },
    ],
  });
  // 右側の欄「書式」
  await shot('m03_07_fmt', {
    clip: ['#dock-tabs', '#fmt-ops'], pad: 0,
    anno: [
      { box: '#dock-tabs', n: 1, at: 'l', out: true, pad: -2, r: 9 },
      { box: '#fmt-target', n: 2, at: 'l', out: true, pad: 5, r: 9 },
      { box: '#oc-tools', n: 3, at: 'l', out: true, pad: 5, r: 9 },
      { box: ['#fontsize-tools', { sel: '#fmt-pane button[title^="テキストを"]' }], n: 4, at: 'l', out: true, pad: 5, r: 9 },
      { box: '#fmt-geo', n: 5, at: 'l', out: true, pad: 5, r: 9 },
      { box: '#fmt-ops', n: 6, at: 'l', out: true, pad: 5, r: 9 },
    ],
  });
  await dock('');
  // ヒント帯（シェイプとヒント帯の間が空きすぎないよう、低い画面で撮る）
  await B.setSize(1200, 560); await wait(300);
  await shot('m03_10_hint', {
    clip: [{ node: '内容を確認' }, '#hint'], pad: 18,
    anno: [{ box: '#hint', n: 1, at: 'l', pad: 3 }, { box: { node: '内容を確認' }, n: 2, at: 'tl', pad: 6 }],
  });
  await ev(() => { S.sel = []; render(); });
  // 縦メニューとサイドバー
  await B.setSize(VW, 720); await wait(300);
  await shot('m03_05_side', {
    clip: ['#side-nav', '#sidebar'], pad: 0,
    anno: [
      { box: [{ sel: '#side-nav .nv[data-pane=file]' }, { sel: '#side-nav .nv[data-pane=compare]' }], n: 1, at: 'b', inset: true, pad: 1, bdy: 22 },
      { box: '#palette', n: 2, at: 'l', pad: 0, r: 10 },
      { box: '#btn-pal-name', n: 3, at: 'l', pad: 1, r: 10 },
      { box: '#gap-row', n: 4, at: 'br', inset: true, pad: 1, bdy: 30 },
      { box: '#btn-hide-sidebar', n: 5, at: 'b', pad: 1, r: 9, bdy: 9 },
    ],
  });
  await captureSidebarStates();
  await B.setSize(VW, VH); await wait(300);
  for (const [nm, p, sel] of [['file', 'file', '#grp-ai'], ['design', 'design', '#btn-mini']]) {
    await pane(p); await park();
    await shot('m03_pane_' + nm, { clip: ['#side-head', sel], pad: 10, within: '#sidebar' });
  }
  await pane('shape');
  // サイドバーを閉じたところ
  await click('#btn-hide-sidebar'); await park(); await wait(200);
  await shot('m03_09_sidebar_hidden', { anno: [{ box: { sel: '#side-nav .nv[data-pane=shape]' }, n: 1, at: 'r', out: true, label: '押すとサイドバーが戻る', labelSide: 'r', pad: 2 }] });
  // 全体縮小図（図がキャンバスに収まらない大きさにする）
  await open('swimlane', { mini: true });
  await sampleApproval();
  await ev(() => { zoomLevel = 1.6; applyZoom(); document.getElementById('canvas-wrap').scrollTop = 260; miniDraw(); hint(''); });
  await move({ sel: '#mini', at: 'c', dy: 30 }); await wait(300);   // ［閉じる］は、マウスを乗せている間だけ表示される
  await shot('m03_08_mini', { clip: '#canvas-box', pad: 0, fmt: 'jpeg', anno: [{ box: '#mini', n: 1, at: 'l', out: true, pad: 3 }, { box: '#mini-x', n: 2, at: 't', out: true, pad: 2 }] });
  await captureCommandSearch();
};

// パレットの 2 つの表示（縮小表示・名称の表示）と、見出しバーの保存状態
async function captureSidebarStates() {
  await park();
  await shot('m03_13_pal_small', { clip: '#sidebar', pad: 0 });
  await click('#btn-pal-name'); await park(); await wait(200);
  await shot('m03_13_pal_name', { clip: '#sidebar', pad: 0 });
  await click('#btn-pal-name'); await park(); await wait(200);
  await clean(); await wait(300);
  await shot('m03_14_saved', { clip: '#ab-doc', pad: 5, within: '#app-title-bar' });
  await click({ node: '終了' }); await page.keyboard.press('ArrowDown'); await wait(400);
  await ev(() => { S.sel = []; render(); });
  await shot('m03_14_dirty', { clip: '#ab-doc', pad: 5, within: '#app-title-bar' });
  await clean();
}

// 機能検索（操作の名前・シェイプの文字）
async function captureCommandSearch() {
  await open('swimlane'); await sampleApproval();
  await click('#btn-cmd'); await wait(250);
  await page.keyboard.type('改ページ'); await wait(250);
  await shot('m03_11_cmd', {
    clip: '#cmd-in', pad: 8,
    anno: [{ box: '#cmd-q', n: 1, at: 'r', inset: true, pad: 0, r: 11 }, { box: { sel: '#cmd-list .cmd-it', i: 0 }, n: 2, at: 'r', inset: true, pad: -1, r: 11, bdx: -80 }],
  });
  await page.evaluate(() => { document.getElementById('cmd-q').select(); });
  await page.keyboard.type('承認'); await wait(250);
  await shot('m03_12_cmd_shape', { clip: '#cmd-in', pad: 8 });
  await page.keyboard.press('Escape');
}

// ---------- 第5章 接続 ----------
sections.m05 = async () => {
  // ---- 5.1 接続モード ----
  await open('swimlane'); await lanes3();
  await ev(() => {
    const lx = (i) => laneX(S.lanes[i].id) + S.lanes[i].w / 2, h = headerSize();
    addNode('rect', lx(0), h + 100, { text: '申請書を作成' });
    addNode('rect', lx(1), h + 260, { text: '内容を確認' });
    S.sel = []; snap(); render(); markSaved();
  });
  const A = { node: '申請書を作成' }, Bn = { node: '内容を確認' };
  const area = [{ node: '申請書を作成', pad: 40 }, { node: '内容を確認', pad: 40 }];
  await clickSel('#btn-connect');
  await click({ ...A, at: 'c', dx: 30 });
  const cm = await pt({ ...Bn, at: 'l', dx: 14 });
  await page.mouse.move(cm[0], cm[1], { steps: 8 }); await wait(250);
  await shot('m05_conn_1', { clip: area, pad: 20, within: '#canvas-wrap', anno: [{ box: A, n: 1, at: 'tl', out: true, pad: 6 }, { cursor: cm }] });
  await click(cm);
  await clickSel('#btn-select');
  await park();
  await shot('m05_conn_2', { clip: area, pad: 20, within: '#canvas-wrap', anno: [{ box: Bn, n: 2, at: 'tr', out: true, pad: 6 }] });

  // ---- 5.2 ○＋から接続（クイック接続）----
  await ev(() => { S.edges = []; snap(); render(); markSaved(); });
  // 手順1: 辺に近づける → ○＋が出る（アイコンの上に乗せるとツールチップが出て隠れるので、辺の近くの少し横に置く）
  await move({ ...A, at: 'b', dy: 10, dx: -45 });
  await wait(250);
  await shot('m05_qc_1', {
    clip: area, pad: 20, within: '#canvas-wrap',
    anno: [{ cursor: { ...A, at: 'b', dy: 10, dx: -45 } }, { box: { sel: '.qc-icon[opacity="1"]' }, n: 1, at: 'r', out: true, pad: 3, rx: 12 }],
  });
  // 手順2: ○＋を押す → 線がカーソルに付いてくる。接続先の○＋はカーソルにいちばん近い辺に出るので、線が入る側
  //   （ここでは左辺）に寄せて置く＝手順3でつながる辺と○＋の位置をそろえる（右寄りに置くと逆側に出る）
  //   スイムレーン図とフローチャートでは、○＋を押すと選択欄が開く。既にあるシェイプにつなぐ時は［既存シェイプに接続］を押す
  const tgt = { ...Bn, at: 'l', dx: 12 };
  const LINK = '.flow-menu [data-act=link]';
  await click({ sel: '.qc-icon[opacity="1"]' }); await wait(200);
  await move({ sel: LINK, at: 'c', dx: 60 }); await wait(150);
  await shot('m05_qc_menu', { clip: [...area, '.flow-menu'], pad: 12, within: '#canvas-wrap', anno: [{ box: LINK, n: 2, at: 'l', out: true, pad: 1 }, { cursor: { sel: LINK, at: 'c', dx: 60 } }] });
  await click(LINK);
  await move(tgt);
  await wait(250);
  await shot('m05_qc_2', { clip: area, pad: 20, within: '#canvas-wrap', anno: [{ cursor: tgt }] });
  // 手順3: 相手をクリック → つながる
  await click(tgt);
  await park();
  await ev(() => { S.sel = []; render(); });
  await wait(250);
  await shot('m05_qc_3', { clip: area, pad: 20, within: '#canvas-wrap' });

  // ---- 5.3 接続先の辺を ○＋ で指定 ----
  await ev(() => { S.edges = []; snap(); render(); markSaved(); });
  await move({ ...A, at: 'b', dy: 10, dx: -45 }); await wait(200);
  await click({ sel: '.qc-icon[opacity="1"]' }); await wait(200); await click(LINK);
  await move({ ...Bn, at: 't', dy: 6, dx: -40 }); await wait(200);
  const tq = await pt({ sel: '.qc-icon[opacity="1"]', at: 'c' });
  await page.mouse.move(tq[0], tq[1], { steps: 4 }); await wait(250);
  await shot('m05_tgt_1', { clip: area, pad: 20, within: '#canvas-wrap', anno: [{ cursor: [tq[0] + 3, tq[1] + 3] }] });
  await page.mouse.down(); await page.mouse.up(); await wait(250);
  await park();
  await ev(() => { S.sel = []; render(); });
  await shot('m05_tgt_2', { clip: area, pad: 20, within: '#canvas-wrap' });

  // ---- 5.4 ブリッジ・5.5 ラベル ----
  await open('flowchart');
  await ev(() => {
    S.gridOn = false; updateGridBtn();
    const a = addNode('rect', 120, 220, { text: '受付' });
    const b = addNode('rect', 520, 220, { text: '発送' });
    const c = addNode('rect', 320, 80, { text: '在庫確認' });
    const d = addNode('rect', 320, 360, { text: '補充' });
    addEdge(a.id, b.id); addEdge(c.id, d.id);
    S.sel = []; render(); markSaved();
  });
  await park();
  const X = await pt({ dp: [320, 220] });
  await shot('m05_bridge', { clip: { d: [40, 30, 560, 380] }, pad: 0, anno: [{ box: { c: [X[0] - 18, X[1] - 18, 36, 30] }, n: 1, at: 'r', out: true, pad: 0, rx: 8 }] });
  // ---- ラベル: 線にマウスを乗せると○が出る（交差のない線で撮る）----
  await open('flowchart');
  await ev(() => {
    S.gridOn = false; updateGridBtn();
    const a = addNode('rect', 140, 160, { text: '在庫確認' });
    const b = addNode('rect', 520, 160, { text: '発送' });
    addEdge(a.id, b.id);
    S.sel = []; render(); markSaved();
  });
  const eid = await ev(() => S.edges[0].id);
  const mid = await ev((id) => { const g = _edgeLabelGeom[id]; return g ? [g.mx, g.my] : null; }, eid);   // let 宣言＝window には載らないが名前で読める
  if (!mid) throw new Error('ラベル位置が取れません');
  const lp = await d2c(mid[0], mid[1]);
  const lb = { d: [60, 100, 560, 120] };
  await page.mouse.move(lp[0] + 60, lp[1], { steps: 4 });
  await page.mouse.move(lp[0] + 2, lp[1] + 1, { steps: 4 }); await wait(250);
  await shot('m05_label_1', { clip: lb, pad: 0, anno: [{ cursor: [lp[0] + 3, lp[1] + 3] }] });
  await B.dbl(lp[0], lp[1]); await wait(250);
  await page.keyboard.type('在庫あり', { delay: 30 });
  await wait(200);
  await shot('m05_label_2', { clip: lb, pad: 0 });
  await page.keyboard.press('Enter'); await wait(200);
  await park();
  await ev(() => { S.sel = []; render(); });
  await shot('m05_label_3', { clip: lb, pad: 0 });
  {
    // ラベルを掴んで、いったん線から離し、線の近く（10px 以内）へ戻す＝線の上に吸い付いてピンクの帯が出る
    const p2 = [lp[0] - 70, lp[1] + 6];
    await page.mouse.move(lp[0], lp[1], { steps: 3 }); await page.mouse.down();
    await page.mouse.move(lp[0] - 30, lp[1] - 40, { steps: 5 });
    await page.mouse.move(p2[0], p2[1], { steps: 8 }); await wait(250);
    if (!(await ev(() => !!document.getElementById('label-snap-guide')))) throw new Error('ラベルの吸着の帯が出ていません');
    await shot('m05_label_snap', { clip: lb, pad: 0, anno: [{ cursor: [p2[0] + 2, p2[1] + 2] }] });
    await page.mouse.up(); await wait(200);
  }

  // ---- 5.6 経路の編集（区間の四角・端点のオレンジ丸）----
  await open('flowchart');
  await ev(() => {
    S.gridOn = false; updateGridBtn();
    const a = addNode('rect', 140, 110, { text: '受付' });
    const b = addNode('rect', 470, 300, { text: '発送' });
    addEdge(a.id, b.id);
    S.sel = [S.edges[0].id]; render(); markSaved();
  });
  await wait(200);
  const RA = { d: [40, 40, 520, 360] };
  await shot('m05_route_1', {
    clip: RA, pad: 0,
    anno: [
      { box: { sel: '#g-edges rect[fill="white"]', i: 0 }, n: 1, at: 'l', out: true, pad: 3 },
      { box: { sel: '.edge-end-handle', i: 1 }, n: 2, at: 't', out: true, pad: 3, rx: 10 },
    ],
  });
  {
    const sq = await pt({ sel: '#g-edges rect[fill="white"]', i: 1, at: 'c' });
    await page.mouse.move(sq[0], sq[1], { steps: 3 }); await page.mouse.down();
    await page.mouse.move(sq[0], sq[1] + 70, { steps: 8 }); await wait(200);
    await shot('m05_route_2', { clip: RA, pad: 0, anno: [{ cursor: [sq[0], sq[1] + 70] }, { arrow: [[sq[0] - 40, sq[1] - 4], [sq[0] - 40, sq[1] + 66]] }] });
    await page.mouse.up(); await wait(200);
  }

  // ---- 5.8 グループ枠 ----
  await open('swimlane'); await sampleApproval();
  await click('#ps-group_box');
  const g0 = await pt({ node: '内容を確認', at: 'tl', dx: -40, dy: -50 });
  const g1 = await pt({ node: '承認する?', at: 'br', dx: 30, dy: 30 });
  await page.mouse.move(g0[0], g0[1], { steps: 4 }); await page.mouse.down(); await page.mouse.up(); await wait(150);
  await page.mouse.move(g1[0], g1[1], { steps: 8 }); await wait(250);
  const gArea = { c: [g0[0] - 60, g0[1] - 40, g1[0] - g0[0] + 140, g1[1] - g0[1] + 90] };
  await shot('m05_grp_1', { clip: gArea, pad: 0, anno: [{ badge: 1, at: [g0[0] - 16, g0[1] - 16] }, { cursor: g1 }] });
  await page.mouse.down(); await page.mouse.up(); await wait(250);
  await ev(() => clearPal());
  await park();
  await ev(() => { const g = S.nodes.find(n => n.type === 'group_box'); g.text = '承認'; render(); markSaved(); });
  await shot('m05_grp_2', { clip: gArea, pad: 0 });
  // 選んだところ（切り欠きの○・⧉）
  await ev(() => { const g = S.nodes.find(n => n.type === 'group_box'); S.sel = [g.id]; render(); });
  await wait(200);
  await shot('m05_grp_sel', {
    clip: gArea, pad: 0,
    anno: [
      { badge: 1, at: { node: '承認', at: 'br', dx: 30, dy: 26 } },
      { badge: 2, at: { node: '承認', at: 'b', dx: 22, dy: 26 } },
      { box: { sel: '#g-nodes text', text: '⧉' }, n: 3, at: 't', out: true, pad: 4 },
    ],
  });
  // ドラッグで囲んで置く（押したまま対角へ）
  await open('swimlane'); await sampleApproval();
  await click('#ps-group_box');
  {
    const d0 = await pt({ node: '内容を確認', at: 'tl', dx: -40, dy: -50 });
    const d1 = await pt({ node: '承認する?', at: 'br', dx: 30, dy: 30 });
    await page.mouse.move(d0[0], d0[1], { steps: 4 }); await page.mouse.down();
    await page.mouse.move(d1[0], d1[1], { steps: 10 }); await wait(250);
    const dArea = { c: [d0[0] - 60, d0[1] - 40, d1[0] - d0[0] + 140, d1[1] - d0[1] + 90] };
    await shot('m05_grp_drag', { clip: dArea, pad: 0, anno: [{ badge: 1, at: [d0[0] - 16, d0[1] - 16] }, { cursor: d1 }] });
    await page.mouse.up(); await wait(250);
    const n = await ev(() => S.nodes.filter(n => n.type === 'group_box').length);
    if (n !== 1) throw new Error('ドラッグでグループ枠が置かれていません');
    await ev(() => clearPal());
  }
};

// グループ枠の切り欠き（L 型・凹・凸・階段）を別々の枠で撮る
sections.m05g = async () => {
  const mkGroup = async () => {
    await open('flowchart');
    await ev(() => {
      S.gridOn = false; updateGridBtn();
      const g = { id: uid(), type: 'group_box', x: 80, y: 80, w: 360, h: 220, text: 'グループ', lid: VIRTUAL_LANE.id };
      S.nodes.push(g); S.sel = [g.id]; snap(); render(); markSaved();
    });
    await wait(150);
  };
  const G = { d: [40, 40, 460, 300] };
  const handleAt = (x, y) => d2c(x, y);
  // L 型（右下の角の○を内側へ）
  await mkGroup();
  {
    const h0 = await handleAt(80 + 360 + 10, 80 + 220 + 10), h1 = await handleAt(80 + 360 - 120, 80 + 220 - 80);
    await shot('m05_cut_L1', { clip: G, pad: 0, anno: [{ box: { c: [h0[0] - 8, h0[1] - 8, 16, 16] }, pad: 0, rx: 8 }, { arrow: [[h0[0] - 8, h0[1] - 8], [h1[0] + 6, h1[1] + 6]] }, { cursor: h0 }] });
    await drag(h0, h1); await wait(200);
    await park();
    await shot('m05_cut_L2', { clip: G, pad: 0 });
  }
  // 凹（下の辺の中央の○を内側へ）
  await mkGroup();
  {
    const h0 = await handleAt(80 + 180, 80 + 220 + 10), h1 = await handleAt(80 + 180, 80 + 220 - 70);
    await drag(h0, h1); await wait(200);
    await park();
    await shot('m05_cut_notch', { clip: G, pad: 0 });
  }
  // 凸（右の辺の中央の○を外側へ）
  await mkGroup();
  {
    const h0 = await handleAt(80 + 360 + 10, 80 + 110), h1 = await handleAt(80 + 360 + 60, 80 + 110);
    await drag(h0, h1); await wait(200);
    await park();
    await shot('m05_cut_convex', { clip: { d: [40, 40, 520, 300] }, pad: 0 });
  }
  // 階段（L 型のあと、点線の○＋を内側へ）
  await mkGroup();
  {
    const h0 = await handleAt(80 + 360 + 10, 80 + 220 + 10), h1 = await handleAt(80 + 360 - 80, 80 + 220 - 60);
    await drag(h0, h1); await wait(200);
    // 段の外側の角に出る点線の○＋（右下の角の段の、縦の壁と上辺の交点＝右の辺上）
    const plus = await ev(() => {
      const els = [...document.querySelectorAll('#g-nodes circle[stroke-dasharray]')];
      return els.map(c => { const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    });
    if (!plus.length) throw new Error('点線の○＋が見つかりません');
    // いちばん右上の○＋（右の辺の上）を選ぶ
    plus.sort((a, b) => (b[0] - a[0]) || (a[1] - b[1]));
    const p0 = plus[0];
    await shot('m05_cut_step1', { clip: G, pad: 0, anno: [{ box: { c: [p0[0] - 8, p0[1] - 8, 16, 16] }, pad: 0, rx: 8 }, { cursor: p0 }] });
    await drag(p0, [p0[0] - 50, p0[1] + 30]); await wait(200);
    await park();
    await shot('m05_cut_step2', { clip: G, pad: 0 });
  }
};

// ---------- 第6章 編集を効率化する機能 ----------
sections.m06 = async () => {
  // ---- 6.1 コピー＆貼り付け ----
  await open('swimlane'); await lanes3();
  await ev(() => {
    const lx = (i) => laneX(S.lanes[i].id) + S.lanes[i].w / 2, h = headerSize();
    const a = addNode('rect', lx(0), h + 80, { text: '申請書を作成' });
    const b = addNode('rect', lx(0), h + 180, { text: '上長へ提出' });
    addEdge(a.id, b.id);
    S.sel = [a.id, b.id]; render(); markSaved();
  });
  await page.mouse.move(400, 500);
  await page.keyboard.down('Control'); await page.keyboard.press('c'); await page.keyboard.press('v'); await page.keyboard.up('Control');
  await wait(300);
  const pp = await lanePt(1, 200);
  const pc = await d2c(pp[0], pp[1]);
  await page.mouse.move(pc[0], pc[1], { steps: 8 }); await wait(300);
  await shot('m06_paste', { clip: { d: [0, 0, 680, 330] }, pad: 0, anno: [{ cursor: pc }] });
  await page.keyboard.press('Escape');

  // ---- 6.2 Ctrl+ドラッグで複製 ----
  await ev(() => { S.sel = []; render(); });
  {
    const st = await pt({ node: '上長へ提出', at: 'c' });
    const L = await lanePt(1, 180);
    const en = await d2c(L[0], L[1]);
    await page.mouse.move(st[0], st[1], { steps: 3 });
    await page.keyboard.down('Control');
    await page.mouse.down();
    await page.mouse.move(st[0] + 30, st[1] + 4, { steps: 4 });
    await page.mouse.move(en[0], en[1], { steps: 8 }); await wait(250);
    await shot('m06_ctrldrag', { clip: { d: [0, 0, 680, 260] }, pad: 0, anno: [{ cursor: en }, { text: 'Ctrl を押したまま', at: [en[0] + 24, en[1] + 30], side: 'r' }] });
    await page.mouse.up(); await page.keyboard.up('Control'); await wait(200);
  }

  // ---- 6.3 色（v8.34: Office と同じ「図形の塗りつぶし」「図形の枠線」「フォントの色」と、下段の「一括」）----
  await open('flowchart');
  await ev(() => { S.gridOn = false; updateGridBtn(); const n = addNode('rect', 200, 120, { text: '内容を確認' }); S.sel = [n.id]; render(); markSaved(); });
  // 一覧の「最近使用した色」の段を撮影するため、3 色を入れておく（このブラウザに覚えるだけで、図のデータには入らない）
  await ev(() => { ['#70AD47', '#ED7D31', '#4472C4'].forEach(c => ocPushRecent(c)); });
  const ocSplit = (i) => ({ sel: '#oc-tools .osplit', i });
  await dock('fmt');
  await shot('m06_color_tools', {
    clip: '#oc-tools', pad: 10,
    anno: [
      { box: ocSplit(0), n: 1, at: 't', out: true, pad: 1, r: 9, bdx: 20 },
      { box: ocSplit(1), n: 2, at: 'r', out: true, pad: 1, r: 9 },
      { box: ocSplit(2), n: 3, at: 'l', out: true, pad: 1, r: 9 },
      { box: ocSplit(3), n: 4, at: 'r', out: true, pad: 1, r: 9 },
      { box: '#btn-dashed', n: 5, at: 'r', out: true, pad: 1, r: 9 },
    ],
  });
  // 「図形の塗りつぶし」の ▾ ＝色の一覧
  await click({ sel: '#oc-tools .osplit .od', i: 0 }); await wait(250);
  const ocHd = (t) => ({ sel: '#lane-choice .oc-hd', text: t });
  const ocIt = (t) => ({ sel: '#lane-choice .oc-item', text: t });
  await shot('m06_color', {
    clip: ['#lane-choice', ocSplit(0)], pad: 8,
    anno: [
      { box: ocHd('テーマの色'), n: 1, at: 'l', out: true, pad: 2, r: 11 },
      { box: ocHd('標準の色'), n: 2, at: 'l', out: true, pad: 2, r: 11 },
      { box: ocHd('最近使用した色'), n: 3, at: 'l', out: true, pad: 2, r: 11 },
      { box: ocIt('塗りつぶしなし'), n: 4, at: 'l', out: true, pad: 1, r: 11 },
      { box: ocIt('塗りつぶしの色'), n: 5, at: 'l', out: true, pad: 1, r: 11 },
      { box: ocIt('グラデーション'), n: 6, at: 'l', out: true, pad: 1, r: 11 },
    ],
  });
  // 「塗りつぶしの色」＝「色の設定」のダイアログ（開いたときはユーザー設定のタブ）
  await click(ocIt('塗りつぶしの色')); await wait(300);
  await shot('m06_color_dialog', {
    clip: '#oc-dlg .ocd-box', pad: 10,
    anno: [
      { box: '#oc-dlg .ocd-tabs', n: 1, at: 'r', out: true, pad: 1, r: 11 },
      { box: [{ sel: '#oc-dlg .ocd-f', i: 0 }, { sel: '#oc-dlg .ocd-f', i: 3 }], n: 2, at: 'l', out: true, pad: 2, r: 11 },
      { box: { sel: '#oc-dlg .ocd-f', i: 4 }, n: 3, at: 'l', out: true, pad: 2, r: 11 },
      { box: '#oc-dlg .ocd-newcur', n: 4, at: 'r', out: true, pad: 2, r: 11 },
      { box: ['#oc-dlg [data-a=ok]', '#oc-dlg [data-a=cancel]'], n: 5, at: 'r', out: true, pad: 2, r: 11 },
      { box: '#oc-dlg .ocd-alpha', n: 6, at: 'l', out: true, pad: 2, r: 11 },
    ],
  });
  await click('#oc-dlg [data-a=cancel]'); await wait(200);
  if (await ev(() => !!document.getElementById('oc-dlg'))) throw new Error('「色の設定」の「キャンセル」で閉じません');
  // 「一括」の ▾
  await click('#oc-tools .osplit.ostyle .od'); await wait(250);
  await shot('m06_color_style', { clip: ['#lane-choice', '#oc-tools .osplit.ostyle'], pad: 8 });
  await ev(() => ocClose());

  // ---- 6.4 整列（レーンを保つ）----
  await open('swimlane'); await lanes3();
  await ev(() => {
    const L = (i) => laneX(S.lanes[i].id), W = (i) => S.lanes[i].w, h = headerSize();
    const a = addNode('terminal', L(0) + 70, h + 50, { text: '開始' });
    const b = addNode('rect', L(0) + 150, h + 150, { text: '申請書を作成' });
    const c = addNode('rect', L(1) + 70, h + 210, { text: '内容を確認' });
    const d = addNode('diamond', L(1) + 140, h + 350, { text: '承認する?' });
    const e2 = addNode('rect', L(2) + 160, h + 300, { text: '受付・登録' });
    const f = addNode('terminal', L(2) + 60, h + 470, { text: '終了' });
    [[a, b], [b, c], [c, d], [d, e2], [e2, f]].forEach(([x, y]) => addEdge(x.id, y.id));
    S.sel = []; snap(); render(); markSaved();
  });
  await park();
  const AR = { d: [0, 0, 680, 600] };
  await shot('m06_arrange_1', { clip: AR, pad: 0 });
  await clickSel('#btn-arrange'); await wait(300);
  await park();
  await shot('m06_arrange_2', { clip: AR, pad: 0 });

  // ---- 6.8 方眼 ----
  await open('flowchart');
  await ev(() => { addNode('rect', 200, 120, { text: '受付' }); addNode('diamond', 200, 240, { text: '在庫あり?' }); S.sel = []; render(); markSaved(); });
  await pane('design');
  await park();
  await shot('m06_grid', { clip: { d: [60, 60, 300, 240] }, pad: 0 });

  // ---- 6.9 文字揃え ----
  await open('flowchart');
  await ev(() => {
    S.gridOn = false; updateGridBtn();
    const t = '内容を確認\n不備があれば差し戻す';
    const ns = [addNode('rect', 140, 120, { text: t }), addNode('rect', 380, 120, { text: t }), addNode('rect', 620, 120, { text: t })];
    ns.forEach(n => { n.x += (n.w - 200) / 2; n.w = 200; n.manualW = 200; });
    S.sel = []; render(); markSaved();
  });
  for (const [i, al] of [[0, 'left'], [1, 'center'], [2, 'right']]) {
    await ev(([i, al]) => { const n = S.nodes[i]; S.sel = [n.id]; render(); setTextAlign(al); S.sel = []; render(); }, [i, al]);
  }
  await park();
  await shot('m06_align', { clip: { d: [20, 60, 720, 120] }, pad: 0 });

  // ---- 6.10 検索・置換 ----
  await open('flowchart');
  await ev(() => {
    addNode('rect', 150, 130, { text: '申請書作成' });
    addNode('rect', 360, 130, { text: '申請内容確認' });
    addNode('rect', 260, 280, { text: '申請却下' });
    S.sel = []; render(); markSaved();
  });
  await page.keyboard.down('Control'); await page.keyboard.press('f'); await page.keyboard.up('Control');
  await wait(200);
  await page.keyboard.type('申請', { delay: 30 }); await wait(300);
  await shot('m06_search', {
    clip: '#search-panel', pad: 40,
    anno: [
      { box: '#search-input', n: 1, at: 'l', out: true, pad: 2 },
      { box: [{ sel: '#search-count' }, { sel: '#search-body .tbtn', i: 1 }], n: 2, at: 't', out: true, pad: 2, bdx: -42 },
      { box: '#replace-input', n: 3, at: 'l', out: true, pad: 2 },
      { box: [{ sel: '#search-body .tbtn', i: 2 }, { sel: '#search-body .tbtn', i: 3 }], n: 4, at: 'b', out: true, pad: 2 },
      { box: '#search-close', n: 5, at: 'l', out: true, pad: 2 },
    ],
  });
  await page.keyboard.press('Escape');

  // ---- 6.11 デザイン・6.12 ステップ図 ----
  await open('swimlane'); await sampleApproval(); await pane('design');
  await click({ sel: '#design-settings .sbtn', i: 0 }); await wait(300);
  await shot('m06_design_menu', { clip: ['#lane-choice', { sel: '#design-settings .sbtn', i: 0 }], pad: 8 });
  await ev(() => document.getElementById('lane-choice')?.remove());
  await park();
  const DZ = { d: [0, 44, 680, 520] };
  await shot('m06_design_std', { clip: DZ, pad: 0 });
  await ev(() => { S.style = 'pill'; render(); });
  await shot('m06_design_pill', { clip: DZ, pad: 0 });
  await open('flowchart');
  await ev(() => { S.gridOn = false; updateGridBtn(); render(); });
  await pane('design');
  await click({ sel: '#design-settings .sbtn', i: 1 }); await wait(300);
  await shot('m06_step_menu', { clip: ['#lane-choice', { sel: '#design-settings .sbtn', i: 1 }], pad: 8 });
  await click({ sel: '#lane-choice div', text: '矢羽' }); await wait(300);
  await park();
  await ev(() => { S.sel = []; render(); });
  const sb = await ev(() => { const ns = S.nodes; const x0 = Math.min(...ns.map(n => n.x)), y0 = Math.min(...ns.map(n => n.y)), x1 = Math.max(...ns.map(n => n.x + n.w)), y1 = Math.max(...ns.map(n => n.y + n.h)); return [x0, y0, x1 - x0, y1 - y0]; });
  await shot('m06_step_chevron', { clip: { d: [sb[0] - 30, sb[1] - 30, sb[2] + 100, sb[3] + 70] }, pad: 0 });

  // ---- 6.13 文字サイズ ----
  await open('flowchart');
  await ev(() => { S.gridOn = false; updateGridBtn(); const n = addNode('rect', 200, 120, { text: '内容を確認' }); S.sel = [n.id]; render(); markSaved(); });
  await dock('fmt');
  await shot('m06_fontsize_tools', {
    clip: [{ sel: '#fmt-pane .rlabel', text: '文字サイズ' }, '#fontsize-tools'], pad: 24, within: '#dock',
    anno: [
      { box: '#font-size-input', n: 1, at: 't', out: true, pad: 1, r: 9, bdx: -8 },
      { box: '#fontsize-tools .fsarrow', n: 2, at: 't', out: true, pad: 1, r: 9, bdx: 4 },
      { box: { sel: '#fontsize-tools .fsstep', i: 0 }, n: 3, at: 't', out: true, pad: 1, r: 9 },
      { box: { sel: '#fontsize-tools .fsstep', i: 1 }, n: 4, at: 't', out: true, pad: 1, r: 9 },
    ],
  });
  await open('flowchart');
  await ev(() => {
    S.gridOn = false; updateGridBtn();
    const a = addNode('note', 160, 120, { text: '内容を確認' }); a.note = '金額と添付書類を確かめる';
    const b = addNode('note', 420, 130, { text: '内容を確認' }); b.note = '金額と添付書類を確かめる';
    S.sel = [b.id]; render(); stepFontSize(1); stepFontSize(1); S.sel = []; render(); markSaved();
  });
  await park();
  await shot('m06_fontsize_note', { clip: { d: [40, 60, 520, 150] }, pad: 0 });

  // ---- 6.14 点線 ----
  await open('swimlane'); await lanes3();
  await ev(() => {
    const lx = (i) => laneX(S.lanes[i].id) + S.lanes[i].w / 2, h = headerSize();
    const a = addNode('rect', lx(0), h + 70, { text: '見積書を作成' });
    const b = addNode('rect', lx(1), h + 170, { text: '値引きを承認' });
    const c = addNode('rect', lx(0), h + 270, { text: '契約書を作成' });
    const e1 = addEdge(a.id, b.id), e2 = addEdge(b.id, c.id); addEdge(a.id, c.id);
    b.dashed = true; S.edges.find(x => x.id === e1).dashed = true; S.edges.find(x => x.id === e2).dashed = true;
    S.sel = []; render(); markSaved();
  });
  await park();
  await shot('m06_dashed', { clip: { d: [0, 44, 460, 320] }, pad: 0 });

  // ---- 6.15 スペース挿入・6.16 スペース調整 ----
  await open('swimlane'); await lanes3();
  await ev(() => {
    const lx = (i) => laneX(S.lanes[i].id) + S.lanes[i].w / 2, h = headerSize();
    const a = addNode('rect', lx(0), h + 60, { text: '申請書を作成' });
    const b = addNode('rect', lx(1), h + 160, { text: '内容を確認' });
    const c = addNode('rect', lx(2), h + 260, { text: '受付・登録' });
    addEdge(a.id, b.id); addEdge(b.id, c.id);
    S.sel = []; snap(); render(); markSaved();
  });
  const GZ = { d: [0, 0, 680, 470] };
  await click('#btn-gap-main');
  const gy = await ev(() => { const a = S.nodes.find(n => n.text === '内容を確認'); return a.y - 24; });
  const gp = await d2c(560, gy);
  await page.mouse.move(gp[0], gp[1], { steps: 6 }); await wait(250);
  await shot('m06_gapins_1', { clip: GZ, pad: 0, noAnnoInClip: true, anno: [{ cursor: gp }] });
  await page.mouse.down();
  await page.mouse.move(gp[0], gp[1] + 60, { steps: 8 }); await wait(250);
  await shot('m06_gapins_2', { clip: GZ, pad: 0, anno: [{ cursor: [gp[0], gp[1] + 60] }] });
  await page.mouse.up(); await wait(250);
  await page.keyboard.press('Escape');
  await park();
  await shot('m06_gapins_3', { clip: GZ, pad: 0 });
  // 調整: 広げた間を既定の間隔へ戻す
  await click('#btn-gap-adjust');
  const ay = await ev(() => { const a = S.nodes.find(n => n.text === '申請書を作成'), b = S.nodes.find(n => n.text === '内容を確認'); return (a.y + a.h + b.y) / 2; });
  const ap = await d2c(560, ay);
  await page.mouse.move(ap[0], ap[1], { steps: 6 }); await wait(250);
  await shot('m06_gapadj_1', { clip: GZ, pad: 0, anno: [{ cursor: ap }] });
  await page.mouse.down(); await page.mouse.up(); await wait(250);
  await page.keyboard.press('Escape');
  await park();
  await shot('m06_gapadj_2', { clip: GZ, pad: 0 });
  await shot('btn_gaprow', { clip: '#gap-row', pad: 3 });
};

// ---------- 第7章 レーン・第8章 縦横・第9章 図種の切替 ----------
sections.m07 = async () => {
  await open('swimlane'); await sampleApproval();
  // 7.1 追加
  await pane('lane');
  await clickSel('#add-lane-btn'); await wait(250);   // サイドバーの下＝画面外のことがあるので要素クリック（自動でスクロール）
  await ev(() => { S.lanes[3].name = '経理部'; render(); lanePanel(); markSaved(); });
  await park();
  await B.setSize(VW, 1110); await wait(300);
  await shot('m07_lanes', {
    clip: [{ sel: '#lane-list' }, { sel: '#add-lane-btn' }], pad: 8,
    anno: [
      { box: { sel: '#lane-list .lhandle', i: 0 }, n: 1, at: 'b', out: true, pad: 1, r: 10 },
      { box: { sel: '#lane-list .lane-color-dot', i: 0 }, n: 2, at: 't', out: true, pad: 2, r: 10 },
      { box: { sel: '#lane-list .lname', i: 0 }, n: 3, at: 't', out: true, pad: 1, r: 10 },
      { box: { sel: '#lane-list .ldel', i: 1 }, n: 4, at: 'r', out: true, pad: 1, r: 10 },
      { box: { sel: '#lane-list .lw', i: 0 }, n: 5, at: 'l', out: true, pad: 1, r: 10 },
      { box: '#add-lane-btn', n: 6, at: 'r', out: true, pad: 2, r: 10 },
    ],
  });
  await B.setSize(VW, VH); await wait(300);
  // 7.2 キャンバスの見出しをダブルクリックで改名
  const hd = await pt({ sel: '#gstick-lane text', text: '上長', at: 'c' }).catch(() => null);
  if (!hd) throw new Error('レーン見出しが見つかりません');
  await B.dbl(hd[0], hd[1]); await wait(300);
  await page.keyboard.press('End'); await page.keyboard.type('（課長）', { delay: 30 }); await wait(200);
  {
    const lx = await ev(() => laneX(S.lanes[1].id));
    await shot('m07_rename', { clip: { d: [lx - 20, 0, 260, 64] }, pad: 0 });
  }
  await page.keyboard.press('Enter'); await wait(200);
  // 7.5 境界のドラッグで幅を変える
  const bx = await ev(() => laneX(S.lanes[1].id) + S.lanes[1].w);
  const b0 = await d2c(bx, 200), b1 = await d2c(bx + 60, 200);
  await page.mouse.move(b0[0], b0[1], { steps: 3 }); await page.mouse.down();
  await page.mouse.move(b1[0], b1[1], { steps: 8 }); await wait(250);
  await shot('m07_width_drag', { clip: { d: [200, 0, 520, 330] }, pad: 0, anno: [{ cursor: b1 }, { arrow: [[b0[0], b0[1] + 50], [b1[0], b1[1] + 50]] }] });
  await page.mouse.up(); await wait(200);
  // 7.6 色
  // 日本語の環境ではサイドバーの中身が少し高くなり、丸が下端の「隠す」帯の下に入る＝押す前に見える位置へ
  await ev(() => document.querySelectorAll('#lane-list .lane-color-dot')[1].scrollIntoView({ block: 'center' })); await wait(150);
  await click({ sel: '#lane-list .lane-color-dot', i: 1 }); await wait(250);
  await shot('m07_color', { clip: ['#lane-choice', { sel: '#lane-list .lr', i: 1 }], pad: 8 });
  await ev(() => document.getElementById('lane-choice')?.remove());
  // 7.3 レーンの削除＝後ろのレーンのシェイプが削除したレーンの幅だけ寄る
  await open('swimlane'); await lanes3(['申請者', '確認', '総務部']); await pane('lane');
  await ev(() => {
    const lx = (i) => laneX(S.lanes[i].id) + S.lanes[i].w / 2, h = headerSize();
    const a = addNode('rect', lx(0), h + 80, { text: '申請書を作成' });
    addNode('rect', lx(1), h + 80, { text: '書式を確認' });
    const c = addNode('rect', lx(2), h + 180, { text: '受付・登録' });
    const d = addNode('rect', lx(2), h + 280, { text: '台帳に記録' });
    addEdge(a.id, c.id); addEdge(c.id, d.id);
    S.sel = []; snap(); render(); lanePanel(); markSaved();
  });
  await park();
  const DL = { d: [0, 0, 680, 400] };
  await shot('m07_delete_1', { clip: DL, pad: 0 });
  await ev(() => { document.querySelectorAll('#lane-list .ldel')[1].id = '__mnl_ldel'; });
  await clickSel('#__mnl_ldel'); await wait(300);   // 「確認」のレーンの ✕（サイドバーの下＝画面外のことがあるので要素クリック）
  await park();
  if ((await ev(() => S.lanes.length)) !== 2) throw new Error('レーンが削除されていません');
  await shot('m07_delete_2', { clip: DL, pad: 0 });
};

sections.m08 = async () => {
  await open('swimlane'); await sampleApproval();
  await park();
  await shot('m08_vertical', { clip: { d: [0, 0, 680, 600] }, pad: 0 });
  await pane('design');
  await clickSel('#btn-orient'); await wait(400);
  await park();
  const hb = await ev(() => { const ns = S.nodes; return [Math.max(...ns.map(n => n.x + n.w)) + 40, Math.max(...ns.map(n => n.y + n.h)) + 30]; });
  await shot('m08_horizontal', { clip: { d: [0, 0, hb[0], hb[1]] }, pad: 0, within: '#canvas-wrap' });
};

sections.m09 = async () => {
  await open('swimlane'); await sampleApproval();
  await click('#dtype-label'); await wait(300);
  await shot('m09_menu', { clip: ['#dtype-menu', '#dtype-label'], pad: 10, anno: [{ box: '#dtype-label', n: 1, at: 'l', out: true, pad: 2 }, { box: '#dtype-menu', n: 2, at: 'r', out: true, pad: 2 }] });
  await page.keyboard.press('Escape');
};

// ---------- 第10章 各図種（スイムレーン・フローチャートのシェイプ）----------
sections.m10s = async () => {
  // シェイプの実物画像（フローチャートに並べて 1 つずつ切り抜く）
  await open('flowchart');
  const types = ['rect', 'note', 'sys_input', 'sys_input_desc', 'diamond', 'diamond_desc', 'terminal', 'parallelogram', 'doc', 'supplement', 'crosslane', 'crosslane_sys_input'];
  await ev((types) => {
    S.gridOn = false; updateGridBtn();
    // 間を広く取る（複数レーン系は横に長いので 1 行に 1 つ）
    types.forEach((t, i) => { if (t.startsWith('crosslane')) addNode(t, 300, 560 + (t === 'crosslane' ? 0 : 110)); else addNode(t, 140 + (i % 4) * 300, 110 + Math.floor(i / 4) * 170); });
    const g = { id: uid(), type: 'group_box', x: 40, y: 800, w: 200, h: 110, text: 'グループ', lid: VIRTUAL_LANE.id };
    S.nodes.push(g);
    S.sel = []; render(); markSaved();
  }, types);
  await park();
  const ids = await ev(() => S.nodes.map(n => [n.type, n.id]));
  for (const [t, id] of ids) {
    const b = await ev((id) => { const n = S.nodes.find(x => x.id === id); return [n.x, n.y, n.w, n.h]; }, id);
    await page.evaluate((b) => { const w = document.getElementById('canvas-wrap'); w.scrollTop = Math.max(0, b[1] - 200); }, b);
    await shot('shape_' + t, { clip: { d: b }, pad: 8 });
  }
  // スイムレーンの複数レーンプロセス（2 レーンにまたがる）
  await open('swimlane'); await lanes3();
  for (const t of ['crosslane', 'crosslane_sys_input']) {
    await ev((t) => { S.nodes = []; S.edges = []; render(); }, t);
    await click('#ps-' + t);
    const [x, y] = await lanePt(0, 100);
    const c = await d2c(x, y);
    await page.mouse.move(c[0], c[1], { steps: 3 }); await page.mouse.down(); await page.mouse.up(); await wait(250);
    await ev(() => clearPal());
    await park();
    const nb = await ev((t) => { const n = S.nodes.find(x => x.type === t); return [n.x, n.y, n.w, n.h]; }, t);
    await shot('shape_lane_' + t, { clip: { d: [0, nb[1] - 24, 460, nb[3] + 48] }, pad: 0 });
  }
  // フローチャートの作例
  await open('flowchart');
  await ev(() => {
    const a = addNode('terminal', 300, 60, { text: '開始' });
    const b = addNode('parallelogram', 300, 150, { text: '注文を受け付ける' });
    const c = addNode('diamond', 300, 260, { text: '在庫あり?' });
    const d = addNode('rect', 520, 260, { text: '仕入先へ発注' });
    const e2 = addNode('rect', 300, 380, { text: '出荷' });
    const f = addNode('terminal', 300, 470, { text: '終了' });
    addEdge(a.id, b.id); addEdge(b.id, c.id);
    const y = addEdge(c.id, e2.id), n = addEdge(c.id, d.id);
    addEdge(d.id, e2.id); addEdge(e2.id, f.id);
    S.edges.find(x => x.id === y).label = 'はい'; S.edges.find(x => x.id === n).label = 'いいえ';
    S.sel = []; render(); markSaved();
  });
  await park();
  await shot('m10_flowchart', { clip: { d: [140, 20, 520, 490] }, pad: 0 });
};

// ---------- 第5章 樹状図（章の冒頭の例）----------
sections.m10o = async () => {
  await open('orgchart');
  await ev(() => {
    const set = (n, role, name) => { n.sections = [{ text: role, style: 'header' }, { style: 'table', cols: 1, rows: [[name]] }]; n.text = ''; };
    placeShape('org_node', 360, 90); placeShape('org_node', 160, 260); placeShape('org_node', 360, 260); placeShape('org_node', 560, 260);
    const [ceo, a, b, c] = S.nodes;
    set(ceo, '代表取締役', '山田 太郎'); set(a, '営業部長', '佐藤 花子'); set(b, '開発部長', '鈴木 一郎'); set(c, '管理部長', '田中 美咲');
    addEdge(ceo.id, a.id); addEdge(ceo.id, b.id); addEdge(ceo.id, c.id);
    autoLayout(); S.sel = []; render(); markSaved();
  });
  await park();
  const ob = await ev(() => { const ns = S.nodes; const x0 = Math.min(...ns.map(n => n.x)), y0 = Math.min(...ns.map(n => n.y)), x1 = Math.max(...ns.map(n => n.x + n.w)), y1 = Math.max(...ns.map(n => n.y + n.h)); return [x0 - 40, y0 - 30, x1 - x0 + 80, y1 - y0 + 90]; });
  await shot('m10_org', { clip: { d: ob }, pad: 0, within: '#canvas-wrap' });   // 左端が図の座標で負になる＝サイドバーを写さない
};

// ---------- 第5章 樹状図（作例「総務部の組織図」と機能ごとの画面）----------
// 操作は実際の UI（パレットのクリック配置・選んだノードの ＋／≡／▣・編集ダイアログ・⊞ 整列・ドラッグ）で行う。
// 役職名・氏名の入力は手順 2 だけダイアログで実際に打ち、ほかの箱は同じ結果を ev で入れる（作例の下ごしらえ）。
sections.org = async () => {
  const ORG_BTN = '#g-dividers g.ui-only';
  // ノードの外接矩形（図の座標）＋余白。ボタンが下に出るので下は多めに取る
  const allBox = (m = 30, bottom = 40) => ev(([m, bottom]) => {
    const ns = S.nodes; const x0 = Math.min(...ns.map(n => n.x)), y0 = Math.min(...ns.map(n => n.y));
    const x1 = Math.max(...ns.map(n => n.x + n.w)), y1 = Math.max(...ns.map(n => n.y + n.h));
    return [x0 - m, y0 - m, x1 - x0 + m * 2, y1 - y0 + m + bottom];
  }, [m, bottom]);
  // 役職名（1段目）でノードを引き、役職名と氏名を入れる
  const setRole = (pairs) => ev((pairs) => {
    for (const [cur, role, name] of pairs) {
      const n = S.nodes.find(x => x.type === 'org_node' && x.sections && x.sections.some(s => s.text === cur));
      if (!n) throw new Error('ノードがありません: ' + cur);
      n.sections = [{ text: role, style: 'header' }, { style: 'table', cols: 1, rows: [[name]] }]; n.text = '';
    }
    snap(); render(); markSaved();
  }, pairs);
  // 親の子を、子の並び順で役職名を付ける（＋で増やした直後の箱は「役職名」のまま区別できないため）
  const nameChildren = (parentRole, list) => ev(([parentRole, list]) => {
    const p = S.nodes.find(x => x.sections && x.sections.some(s => s.text === parentRole));
    const kids = orgChildrenOf(p.id).sort((a, b) => a.x - b.x);
    if (kids.length < list.length) throw new Error('子が足りません: ' + parentRole);
    list.forEach(([role, name], i) => { kids[i].sections = [{ text: role, style: 'header' }, { style: 'table', cols: 1, rows: [[name]] }]; kids[i].text = ''; });
    snap(); render(); markSaved();
  }, [parentRole, list]);
  const away = park;
  const btn = (i) => ({ sel: ORG_BTN, i });

  await open('orgchart');
  const nm = await ev(() => { const el = document.getElementById('diagram-name'); el.value = '総務部 組織図'; onDiagramNameInput(el.value); markSaved(); return 1; });
  // 1. パレットで「ノード（ラベル有）」を選び、キャンバスをクリックして置く
  await clickSel('#ps-org_node');
  await move({ dp: [330, 60] });
  await page.mouse.down(); await page.mouse.up(); await wait(250);
  await page.keyboard.press('Escape'); await wait(100);
  await clean();
  await move({ dp: [350, 78] });
  await shot('m_org_01_place', {
    clip: ['#ps-org_node', { d: await allBox(20, 20) }], pad: 10,
    anno: [{ box: '#ps-org_node', n: 1, at: 'r', out: true, pad: 2 }, { box: { node: '役職名' }, n: 2, at: 'r', out: true, pad: 4 }, { cursor: { dp: [350, 78] } }],
  });
  // 2. ダブルクリックで編集ダイアログ → 役職名と氏名を入力
  await dblclick({ node: '役職名' }); await wait(400);
  await retype('#om-title', '総務部長');
  await retype('.om-cell', '山田 太郎');
  await wait(100);
  await shot('m_org_02_edit', {
    clip: '#org-modal-box', pad: 12,
    anno: [{ box: '#om-title', n: 1, at: 'l', out: true, pad: 2 }, { box: '.om-cell', n: 2, at: 'l', out: true, pad: 2 }, { box: '#org-modal-footer .btn-primary', n: 3, at: 'b', out: true, pad: 2 }],
  });
  await page.click('#org-modal-footer .btn-primary'); await wait(250); await clean();
  // 3. 選んで ＋ を3回 → 課長の箱が3つ
  await click({ node: '総務部長' }); await wait(200);
  for (let k = 0; k < 3; k++) { await click(btn(0)); await wait(250); }
  await clean(); await away();
  await shot('m_org_03_add', { clip: { d: await allBox() }, pad: 0, within: '#canvas-wrap', anno: [{ box: btn(0), n: 1, at: 'r', out: true, pad: 2, rx: 12, r: 11 }] });
  // 4. 課長の役職名と氏名（ダイアログで入れたものと同じ結果を入れる）
  await nameChildren('総務部長', [['総務課長', '佐藤 花子'], ['人事課長', '鈴木 一郎'], ['経理課長', '田中 美咲']]);
  await ev(() => { S.sel = []; render(); });
  await away();
  await shot('m_org_04_named', { clip: { d: await allBox() }, pad: 0, within: '#canvas-wrap' });
  // 5. 総務課長の下に係長・主任
  await click({ node: '総務課長' }); await wait(200);
  for (let k = 0; k < 2; k++) { await click(btn(0)); await wait(250); }
  await nameChildren('総務課長', [['総務係長', '高橋 健'], ['庶務主任', '伊藤 彩']]);
  await ev(() => { S.sel = []; render(); });
  await click({ node: '人事課長' }); await wait(200);
  await click(btn(0)); await wait(250);
  await nameChildren('人事課長', [['人事係長', '渡辺 誠']]);
  await ev(() => { S.sel = []; render(); markSaved(); });
  // 6. ⊞ 整列（足した箱をツリーの形に並べ直す）
  await clickSel('#btn-arrange'); await wait(300); await clean(); await away();
  await shot('m_org_05_arrange', { clip: { d: await allBox() }, pad: 0, within: '#canvas-wrap' });
  // 7. 総務課長を選んで ▣ → 配下を部門枠で囲む → 枠の見出しをダブルクリックして「総務課」
  await click({ node: '総務課長' }); await wait(200);
  await click(btn(2)); await wait(300);
  const gb = await ev(() => { const g = S.nodes.find(n => n.type === 'org_group'); return [g.x + g.w / 2, g.y + 10]; });
  await dblclick({ dp: gb }); await wait(250);
  await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control'); await page.keyboard.type('総務課'); await page.keyboard.press('Enter'); await wait(250);
  await ev(() => { S.sel = []; render(); markSaved(); });
  await click({ node: '総務課長' }); await wait(200); await away();
  await shot('m_org_07_wrap', { clip: { d: await allBox() }, pad: 0, within: '#canvas-wrap', anno: [{ box: btn(2), n: 1, at: 'r', out: true, pad: 2, rx: 12, r: 11 }] });
  await ev(() => { S.sel = []; render(); }); await away();
  await shot('m_org_done', { clip: { d: await allBox(30, 30) }, pad: 0, within: '#canvas-wrap' });
  // 作例の状態を控える（以下の節はここから始める）
  const saved = await ev(() => JSON.stringify({ nodes: S.nodes, edges: S.edges }));
  const reset = () => ev((j) => { const o = JSON.parse(j); S.nodes = o.nodes; S.edges = o.edges; S.sel = []; if (S.orientation !== 'vertical') toggleOrientation(); snap(); render(); markSaved(); }, saved);

  // 5.4 選んだノードのボタン（＋・≡・▣）
  await click({ node: '総務課長' }); await wait(200); await away();
  const kb = await ev(() => { const p = S.nodes.find(x => x.sections && x.sections.some(s => s.text === '総務課長')); const ids = [p.id, ...orgChildrenOf(p.id).map(n => n.id)]; const ns = S.nodes.filter(n => ids.includes(n.id)); const x0 = Math.min(...ns.map(n => n.x)), y0 = Math.min(...ns.map(n => n.y)), x1 = Math.max(...ns.map(n => n.x + n.w)), y1 = Math.max(...ns.map(n => n.y + n.h)); return [x0 - 40, y0 - 40, x1 - x0 + 80, y1 - y0 + 70]; });
  await shot('m_org_btns', {
    clip: { d: kb }, pad: 0, within: '#canvas-wrap',
    anno: [btn(0), btn(1), btn(2)].map((b, i) => ({ box: b, n: i + 1, at: ['l', 'b', 'r'][i], out: true, pad: 2, rx: 12, r: 10 })),
  });
  // 5.5 編集ダイアログ（行・列を足したところ）
  await dblclick({ node: '人事課長' }); await wait(400);
  await click({ sel: '.om-add', i: 1 });
  await wait(150);
  await ev(() => orgAddRow()); await wait(150);
  await ev(() => { const cs = [...document.querySelectorAll('#org-modal-fields .om-cell')]; const v = ['鈴木 一郎', '課員 5名', '人事・採用', '研修']; cs.forEach((c, i) => { c.value = v[i] || ''; }); });
  await shot('m_org_dialog', {
    clip: '#org-modal-box', pad: 12,
    anno: [
      { box: '#om-title', n: 1, at: 'l', out: true, pad: 2 },
      { box: '#om-grid', n: 2, at: 'l', out: true, pad: 2 },
      { box: { sel: '.om-add', i: 0 }, n: 3, at: 'b', out: true, pad: 2 },
      { box: { sel: '.om-add', i: 1 }, n: 4, at: 'b', out: true, pad: 2 },
      { box: { sel: '.om-xcol', i: 1 }, n: 5, at: 'r', out: true, pad: 2 },
      { box: '#org-modal-footer .btn-primary', n: 6, at: 'b', out: true, pad: 2 },
    ],
  });
  await page.keyboard.press('Escape'); await ev(() => closeOrgModal()); await wait(150);
  // 5.6 親の付け替え（庶務主任を人事課長の上へドラッグ）
  await reset();
  const from = await pt({ node: '庶務主任' }), to = await pt({ node: '人事課長' });
  await page.mouse.move(from[0], from[1], { steps: 4 }); await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 8 });
  await page.mouse.move(to[0], to[1] + 4, { steps: 8 }); await wait(200);
  await shot('m_org_reparent_1', { clip: { d: await allBox() }, pad: 0, within: '#canvas-wrap', anno: [{ cursor: [to[0], to[1] + 4] }] });
  await page.mouse.up(); await wait(300); await clean();
  await ev(() => { S.sel = []; render(); }); await away();
  await shot('m_org_reparent_2', { clip: { d: await allBox() }, pad: 0, within: '#canvas-wrap' });
  // 5.7 整列の前と後（箱を散らしてから ⊞ 整列）
  await reset();
  await ev(() => { const dx = [0, -60, 50, 30, -40, 70, 20, -30]; S.nodes.filter(n => n.type === 'org_node').forEach((n, i) => { n.x += 70 + dx[i % dx.length] * 1.5; n.y += dx[(i + 3) % dx.length]; }); S.sel = []; render(); markSaved(); });
  await away();
  const ab = await allBox();
  await shot('m_org_arrange_1', { clip: { d: ab }, pad: 0, within: '#canvas-wrap' });
  await clickSel('#btn-arrange'); await wait(300); await clean(); await away();
  await shot('m_org_arrange_2', { clip: { d: await allBox() }, pad: 0, within: '#canvas-wrap' });
  // 5.8 リストの形（総務課長の ≡）
  await reset();
  await click({ node: '総務課長' }); await wait(200);
  await click(btn(1)); await wait(300); await clean();
  await click({ node: '総務課長' }); await wait(200); await away();
  await shot('m_org_stack', { clip: { d: await allBox() }, pad: 0, within: '#canvas-wrap', anno: [{ box: btn(1), n: 1, at: 'r', out: true, pad: 2, rx: 12, r: 11 }] });
  // 5.9 部門枠の入れ子（総務部長を ▣ で囲み「総務部」）
  await reset();
  await click({ node: '総務部長' }); await wait(200);
  await click(btn(2)); await wait(300);
  await ev(() => { const g = S.nodes.find(n => n.type === 'org_group' && n.text === '部門名'); g.text = '総務部'; S.sel = []; snap(); render(); markSaved(); });
  await away();
  await shot('m_org_wrap_nest', { clip: { d: await allBox() }, pad: 0, within: '#canvas-wrap' });
  // 5.10 接続線（横棒の高さのハンドル）: 総務部長の真下の縦線をクリックして選ぶ
  await reset();
  const bp = await ev(() => { const p = S.nodes.find(x => x.sections && x.sections.some(s => s.text === '総務部長')); const k = orgChildrenOf(p.id).sort((a, b) => a.x - b.x)[0]; return [k.x + k.w / 2 + 20, (p.y + p.h + k.y) / 2]; });
  await click({ dp: bp }); await wait(250); await away();
  await shot('m_org_bus', {
    clip: { d: await allBox() }, pad: 0, within: '#canvas-wrap',
    anno: [{ box: 'rect[width="10"][fill="white"][stroke="#2563eb"]', n: 1, at: 'r', out: true, pad: 4 }],
  });
  // 5.11 横向き
  await reset(); await pane('design');
  await clickSel('#btn-orient'); await wait(300); await clickSel('#btn-arrange'); await wait(300); await clean(); await away();
  await shot('m_org_horiz', { clip: { d: await allBox() }, pad: 0, within: '#canvas-wrap' });
  await clickSel('#btn-orient'); await wait(300);
  // 5.12 表（CSV）から作る
  await ev(() => openText2Diagram()); await wait(300);
  await ev(() => {
    const f = document.getElementById('t2d-format'); f.value = 'csv-orgchart'; f.dispatchEvent(new Event('change'));
    const ta = document.getElementById('t2d-input');
    ta.value = '役職,氏名,上司\n総務部長,山田 太郎,\n総務課長,佐藤 花子,山田 太郎\n人事課長,鈴木 一郎,山田 太郎\n総務係長,高橋 健,佐藤 花子\n人事係長,渡辺 誠,鈴木 一郎';
    ta.dispatchEvent(new Event('input'));
  });
  await wait(200);
  await shot('m_org_csv_1', { clip: '#t2d-modal > div:nth-child(2)', pad: 4 });
  await page.keyboard.down('Control'); await page.keyboard.press('Enter'); await page.keyboard.up('Control');
  await wait(600);
  await ev(() => { try { closeText2Diagram(); } catch (e) { } });
  await clean(); await away();
  await shot('m_org_csv_2', { clip: { d: await allBox() }, pad: 0, within: '#canvas-wrap' });
  void nm;
};

// ---------- 第6章 ガントチャート（機能ごとの画面＝旧10.4 から引き継いだもの。画像の名前は m10_ のまま）----------
async function ganttSample(opts = {}) {
  await ev((o) => {
    S.nodes = []; S.edges = [];
    const g = S.gantt;
    g.startDate = '2026-05-01'; g.endDate = o.end || '2026-05-29'; g.scale = 'day'; g.colWidth = 26;
    g.header.show = !!o.header; g.legend.show = !!o.header;
    if (o.header) {
      g.header.title = '○○ビル新築工事';
      g.header.rows = [{ label: '工事場所', value: '東京都千代田区○○' }, { label: '発注者', value: '株式会社○○' }, { label: '工期', value: '2026/05/01〜2026/08/31' }, { label: '担当', value: '山田 太郎' }];
      g.header.showDate = true;
      g.header.approval = { show: true, slots: [{ role: '承認', name: '部長' }, { role: '確認', name: '課長' }, { role: '作成', name: '山田' }] };
      g.legend = { show: true, auto: true, overrides: {}, extra: [] };
      const nm = document.getElementById('diagram-name'); nm.value = '○○ビル新築工事'; onDiagramNameInput(nm.value);
    }
    const add = (x) => { const n = Object.assign({ id: uid(), progress: 0, desc: '', assignee: '' }, x); S.nodes.push(n); return n; };
    const p1 = add({ type: 'gantt_summary', row: 0, text: '基礎工事', color: '#0e7490' });
    const t1 = add({ type: 'gantt_task', row: 1, text: '掘削', desc: '根切り・山留め', assignee: '佐藤', startDate: '2026-05-04', endDate: '2026-05-09', progress: 100, phaseId: p1.id });
    const t2 = add({ type: 'gantt_task', row: 2, text: '配筋', desc: '基礎の鉄筋', assignee: '鈴木', startDate: '2026-05-11', endDate: '2026-05-16', progress: 60, phaseId: p1.id });
    const m1 = add({ type: 'gantt_milestone', row: 3, text: '基礎検査', date: '2026-05-16', phaseId: p1.id });
    const p2 = add({ type: 'gantt_summary', row: 4, text: '躯体工事', color: '#1e3a8a' });
    const t3 = add({ type: 'gantt_task', row: 5, text: '型枠', assignee: '田中', startDate: '2026-05-18', endDate: '2026-05-23', progress: 0, phaseId: p2.id });
    const t4 = add({ type: 'gantt_task', row: 6, text: 'コンクリート打設', assignee: '田中', startDate: '2026-05-25', endDate: '2026-05-28', progress: 0, phaseId: p2.id });
    ganttSyncPhaseTaskColors(p1); ganttSyncPhaseTaskColors(p2);
    addEdge(t1.id, t2.id, { depType: 'FS' }); addEdge(t3.id, t4.id, { depType: 'FS' });
    S.sel = []; render(); markSaved();
  }, opts);
  await wait(250);
}
sections.m10g = async () => {
  await open('gantt');
  await ganttSample();
  await park();
  await pane('gantt');
  await park();
  await shot('m10_gantt', {
    anno: [
      { box: { sel: '#side-nav .nv[data-pane=gantt]' }, n: 1, at: 'tl', inset: true, pad: 0, r: 9 },
      { box: { sel: '#gantt-settings .gset-body', i: 0 }, n: 2, at: 'tr', inset: true, pad: -2 },
      { box: '#gantt-head-body', n: 3, at: 'tr', inset: true, pad: -2 },
      { box: '#gantt-tools', n: 4, at: 'tr', inset: true, pad: -2 },
    ],
  });
  // バーを選んだところ（ハンドル）
  await click({ node: '配筋' }); await wait(250);
  await park();
  {
    const b = await box({ node: '配筋' });
    await shot('m10_gantt_bar', {
      clip: { c: [b.x - 120, b.y - 50, b.w + 240, b.h + 100] }, pad: 0,
      anno: [
        { badge: 1, at: [b.x + b.w / 2, b.y - 16] },
        { badge: 2, at: [b.x - 16, b.y + b.h / 2] },
        { badge: 3, at: [b.x + b.w * 0.6 + 4, b.y + b.h + 18] },
      ],
    });
  }
  // 依存関係の種類
  await ev(() => { S.sel = []; render(); });
  // 見出し欄（表題部・承認欄・凡例）: 全幅を収めるため画面を広げる
  await B.setSize(2000, 950); await wait(300);
  await ganttSample({ header: true });
  await park();
  await ev(() => hint(''));
  const hr = await ev(() => { const r = document.getElementById('diagram-svg').getBoundingClientRect(), w = document.getElementById('canvas-wrap').getBoundingClientRect(); return [w.left, w.top, Math.min(r.right, w.right)]; });
  await shot('m10_gantt_header', { clip: { c: [hr[0], hr[1], hr[2] - hr[0], 600] }, pad: 0, within: '#canvas-wrap' });
  await B.setSize(VW, VH); await wait(300);
  await shot('m10_gantt_headpanel', { clip: ['#gantt-head-ph', '#gantt-head-body'], pad: 4 });
  await ev(() => openGanttHeadEditor()); await wait(400);
  await shot('m10_gantt_headmodal', { clip: '#gantt-head-modal .ghm-box', pad: 6 });
  await ev(() => closeGanttHeadEditor());
  // 見出しを畳む
  await ev(() => { ganttToggleHead(); }); await wait(300);
  await park();
  const cw = await box('#canvas-wrap');
  await shot('m10_gantt_collapsed', { clip: [{ c: [cw.x, cw.y, 700, 200] }, '#btn-gh-show'], pad: 8, within: '#canvas-wrap', anno: [{ box: '#btn-gh-show', n: 1, at: 'b', out: true, pad: 3 }] });
  // 休日のグレーアウト
  await ganttSample();
  await park();
  await shot('m10_gantt_holiday', { clip: { c: [cw.x, cw.y, 1000, 360] }, pad: 0 });
  // 折り返し（週ごと）
  await ev(() => { ganttSetWrap('week'); hint(''); }); await wait(400);   // 直前の「見出しを畳みました」の案内が図に重ならないように消す
  await park();
  await shot('m10_gantt_wrap', { clip: '#diagram-svg', pad: 0, within: '#canvas-wrap' });   // 段の幅＝図の幅で切る（右の空白を入れない）
  await ev(() => { ganttSetWrap('off'); });
  // 時（1 時間ごと）
  await ev(() => {
    S.nodes = []; S.edges = [];
    const g = S.gantt; g.startDate = '2026-05-11'; g.endDate = '2026-05-12'; g.colWidth = 26; g.header.show = false; g.legend.show = false;
    ganttSetScale('hour');
    const add = (o) => { S.nodes.push(Object.assign({ id: uid(), progress: 0, desc: '', assignee: '' }, o)); };
    add({ type: 'gantt_task', row: 0, text: '搬入', assignee: '佐藤', startDate: '2026-05-11T08:00', endDate: '2026-05-11T10:00', progress: 100 });
    add({ type: 'gantt_task', row: 1, text: '据付', assignee: '鈴木', startDate: '2026-05-11T10:00', endDate: '2026-05-11T15:00', progress: 60 });
    add({ type: 'gantt_task', row: 2, text: '試運転', assignee: '田中', startDate: '2026-05-11T15:00', endDate: '2026-05-11T18:00', progress: 0 });
    S.sel = []; render(); markSaved();
  });
  await wait(300);
  await park();
  await shot('m10_gantt_hour', { clip: { c: [cw.x, cw.y, 1060, 250] }, pad: 0 });
  // 縦メニュー［工程表］の折り返し・休日と、［出力］のメニュー（Excel が押せるのはガントチャートだけ）
  await ev(() => { ganttSetScale('day'); });
  await shot('m10_gantt_tools', { clip: '#gantt-tools', pad: 2 });
  await openMenu('#btn-out');
  await shot('m10_gantt_out', { clip: ['#btn-out', '#menu-out'], pad: 6, anno: [{ box: '#btn-excel', n: 1, at: 'r', inset: true, pad: -1, r: 10 }] });
  await openMenu('#btn-out');
};

// ---------- 第6章 ガントチャート（作例「倉庫の改修工事の工程表」と機能ごとの画面）----------
// 操作は実際の UI（サイドバーの欄・タスク一覧・パレットのドラッグ・編集ダイアログ・C キーの接続・フェーズのハンドル）で行う。
// 同じ操作のくり返し（残りのタスク・フェーズ・依存関係）は、UI で入れたものと同じ結果を ev で入れる（作例の下ごしらえ）。
sections.gantt = async () => {
  const TODAY = '2026-11-01T10:00';   // 撮る日によって、新しい工程表の月と「今日の線」の位置が変わらないようにする
  const away = async () => { await park(); await ev(() => hint('')); };   // ヒント帯が図に重ならないように消す
  const setVal = (sel, v) => ev(([sel, v]) => { const el = document.querySelector(sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]);
  const typeIn = (sel, v) => retype(sel, v);
  // 工程表の範囲（画面座標）: 図の左上から、最後の行の下＋余白まで。w＝幅（省略時は図の幅）
  const chartBox = (o = {}) => ev((o) => {
    const svg = document.getElementById('diagram-svg').getBoundingClientRect(), cw = document.getElementById('canvas-wrap').getBoundingClientRect();
    const rows = S.nodes.filter(n => ganttIsRowNode(n.type));
    const ctm = document.getElementById('diagram-svg').getScreenCTM();
    const by = rows.length ? Math.max(...rows.map(n => n.y + n.h)) : 300;
    const yb = new DOMPoint(0, by).matrixTransform(ctm).y + (o.bottom || 18);
    const x0 = Math.max(cw.left, svg.left), y0 = Math.max(cw.top, svg.top) + (o.top || 0);
    const x1 = Math.min(cw.right - 16, svg.right, o.w ? x0 + o.w : 1e9);
    return { c: [x0, y0, x1 - x0, Math.min(cw.bottom - 16, yb) - y0] };
  }, o);
  // 作例のタスク（工程）を入れる。phase＝フェーズ名（無ければフェーズなし）
  const putTasks = (list) => ev((list) => {
    const ph = {};
    list.forEach(t => { if (t.phase && !ph[t.phase]) { const p = S.nodes.find(n => n.type === 'gantt_summary' && n.text === t.phase) || { id: uid(), type: 'gantt_summary', text: t.phase, color: t.pcolor }; if (!S.nodes.includes(p)) S.nodes.push(p); ph[t.phase] = p; } });
    list.forEach(t => {
      let n = S.nodes.find(x => ganttIsRowNode(x.type) && x.text === t.text);
      if (!n) { n = { id: uid(), type: t.ms ? 'gantt_milestone' : 'gantt_task', row: 999, progress: 0, desc: '', assignee: '' }; S.nodes.push(n); }
      n.text = t.text; n.row = t.row;
      if (t.ms) n.date = t.s; else { n.startDate = t.s; n.endDate = t.e; n.progress = t.p || 0; n.desc = t.desc || ''; n.assignee = t.who || ''; }
      if (t.phase) n.phaseId = ph[t.phase].id; else delete n.phaseId;
    });
    ganttNodesSorted().forEach((nd, i) => nd.row = i);
    ganttPruneEmptyPhases(); ganttSyncAllTaskColors();
    S.sel = []; snap(); render(); markSaved();
  }, list);
  const T = [
    { text: '仮設・養生', s: '2026-11-02', e: '2026-11-06', p: 100, desc: '足場・床の養生', who: '佐藤', phase: '準備工事', pcolor: '#0e7490' },
    { text: '資材搬入', s: '2026-11-09', e: '2026-11-10', p: 100, who: '佐藤', phase: '準備工事', pcolor: '#0e7490' },
    { text: '既存内装の撤去', s: '2026-11-11', e: '2026-11-19', p: 60, desc: '天井・壁・床', who: '鈴木', phase: '解体工事', pcolor: '#b45309' },
    { text: '廃材の搬出', s: '2026-11-16', e: '2026-11-20', p: 20, who: '鈴木', phase: '解体工事', pcolor: '#b45309' },
    { text: '軽量鉄骨下地', s: '2026-11-24', e: '2026-12-02', who: '田中', phase: '内装工事', pcolor: '#1e3a8a' },
    { text: 'ボード張り', s: '2026-12-03', e: '2026-12-10', who: '田中', phase: '内装工事', pcolor: '#1e3a8a' },
    { text: '塗装・床仕上げ', s: '2026-12-11', e: '2026-12-18', who: '高橋', phase: '内装工事', pcolor: '#1e3a8a' },
    { text: '完了検査', ms: true, s: '2026-12-21', phase: '検査・引渡し', pcolor: '#15803d' },
    { text: '引渡し', ms: true, s: '2026-12-24', phase: '検査・引渡し', pcolor: '#15803d' },
  ].map((t, i) => Object.assign({ row: i }, t));

  await open('gantt', { today: TODAY });
  await away();
  // 1. 新しいガントチャート（見本のタスクが入った状態）
  let cb = await chartBox({ w: 1180 });
  await shot('m_gantt_01_new', { clip: cb, pad: 0 });
  await setToday('2026-10-30T10:00');   // ここから先は、作例の工期（11/2〜12/25）より前の日にして、「今日の線」が作例に重ならないようにする
  // 2. 図の名称・開始日・完了日・目盛り（縦メニュー［工程表］のプロジェクト設定）
  await pane('gantt');
  await typeIn('#diagram-name', '○○倉庫 改修工事');
  await setVal('#gantt-start-sb', '2026-11-02');
  await setVal('#gantt-end-sb', '2026-12-25');
  await setVal('#gantt-scale-sb', 'day');
  await clean(); await away();
  await shot('m_gantt_02_settings', {
    clip: [{ sel: '#gantt-settings .ph', i: 0 }, { sel: '#gantt-settings .gset-body', i: 0 }], pad: 6,
    anno: [
      { box: '#gantt-start-sb', n: 1, at: 'r', out: true, pad: 2 },
      { box: '#gantt-end-sb', n: 2, at: 'r', out: true, pad: 2 },
      { box: '#gantt-scale-sb', n: 3, at: 'r', out: true, pad: 2 },
    ],
  });
  // 3. タスク一覧で見本を書き換える（1・2行目の名前を打ち替え）／残りは ✕ で消す
  await pane('shape');
  await ev(() => document.getElementById('gantt-list-sec').scrollIntoView({ block: 'end' }));
  // v8.33追補: タスク一覧はフェーズのパネル（.gph）とタスクの行（.lr）を並べたグリッドになった＝:nth-child では行を指せない。
  //   行は「何番目の .lr か」で選ぶ
  const rowPart = async (i, part) => (await page.$$('#gantt-row-list .lr ' + part))[i];
  const retypeRow = async (i, v) => { const h = await rowPart(i, '.lname'); await h.click(); await h.evaluate(el => el.select()); await page.keyboard.type(v); };
  await retypeRow(0, '仮設・養生');
  await retypeRow(1, '資材搬入');
  await ev(() => { document.activeElement.blur(); render(); }); await wait(200);
  await shot('m_gantt_03_list', {
    clip: '#gantt-list-sec', pad: 6,
    anno: [
      { box: { sel: '#gantt-row-list .lr .lname', i: 0 }, n: 1, at: 'l', out: true, pad: 1 },
      { box: { sel: '#gantt-row-list .lr .ldel', i: 2 }, n: 2, at: 'r', out: true, pad: 1 },
    ],
  });
  for (let k = 0; k < 4; k++) { await (await rowPart(2, '.ldel')).click(); await wait(150); await ev(() => { document.activeElement.blur(); render(); }); await wait(150); }
  // タスク一覧を scrollIntoView で見せたときに、ページ全体も上へずれる（v8.33追補でタスク一覧が高くなった）＝ページのスクロールも戻す。
  //   戻さないとパレットの「タスク」が見出しバーの下に隠れ、次のドラッグが見出しバーから始まって置けない
  //   scrollIntoView はスクロールバーの無い（overflow:hidden の）祖先の要素もずらすので、タスク一覧の祖先をすべて戻す
  await ev(() => { for (let el = document.getElementById('gantt-list-sec'); el; el = el.parentElement) { el.scrollTop = 0; el.scrollLeft = 0; } window.scrollTo(0, 0); });
  await wait(200);
  if (await ev(() => document.getElementById('ps-gantt_task').getBoundingClientRect().top < document.getElementById('app-title-bar').getBoundingClientRect().bottom)) throw new Error('パレットの「タスク」が見出しバーに隠れています');
  // 残った2つに日程を入れ、フェーズを外す（手順 5・6 で作り直す）
  await putTasks(T.slice(0, 2).map(t => Object.assign({}, t, { phase: null })));
  await ev(() => { S.nodes = S.nodes.filter(n => n.type !== 'gantt_summary'); ganttSyncAllTaskColors(); ganttSetHoliday('jp', true); S.gantt.colWidth = 22; S.sel = []; snap(); render(); markSaved(); });
  // 4. パレットの「タスク」を資材搬入の下へドラッグ（離す前＝入る位置の青い線）
  const below = await ev(() => { const n = S.nodes.find(x => x.text === '資材搬入'); return [n.x + 120, n.y + n.h * 0.8]; });
  await drag('#ps-gantt_task', { dp: below }, { hold: true }); await wait(250);
  cb = await chartBox({ w: 780, bottom: 60 });
  const cur = await d2c(below[0], below[1]);
  await shot('m_gantt_04_insert', { clip: ['#ps-gantt_task', cb], pad: 0, anno: [{ box: '#ps-gantt_task', n: 1, at: 'r', out: true, pad: 2 }, { cursor: cur }] });
  await page.mouse.up(); await wait(300); await clean();
  // 5. 置いたタスクをダブルクリック → タスク名・概要・担当・日程・進捗
  await dblclick({ node: '新規タスク' }); await wait(400);
  await typeIn('#gm-name', '既存内装の撤去');
  await typeIn('#gm-col-c0-r3-v', '天井・壁・床');
  await typeIn('#gm-col-c0-r4-v', '鈴木');
  await setVal('#gm-start', '2026-11-11'); await setVal('#gm-end', '2026-11-19');
  await setVal('#gm-prog-num', '60'); await ev(() => { document.getElementById('gm-prog-range').value = 60; });
  await shot('m_gantt_05_modal', {
    clip: '#gantt-modal-box', pad: 8,
    anno: [
      { box: '#gm-name', n: 1, at: 'l', out: true, pad: 2 },
      { box: '#gm-cols-field', n: 2, at: 'l', out: true, pad: 2 },
      { box: '.gm-dates', n: 3, at: 'l', out: true, pad: 2 },
      { box: '.gm-prog-row', n: 4, at: 'l', out: true, pad: 2 },
      { box: '#gantt-modal-footer .btn-primary', n: 5, at: 'b', out: true, pad: 2 },
    ],
  });
  await page.click('#gantt-modal-footer .btn-primary'); await wait(300); await clean();
  // 残りのタスク・マイルストーン（同じ操作で入れたものと同じ結果）
  await putTasks(T.map(t => Object.assign({}, t, { phase: null })));
  // 6. 仮設・養生を選び、パレットの「フェーズ」を工程表へドラッグ → 仮設・養生を含むフェーズ
  await click({ node: '仮設・養生' }); await wait(350);
  const mid = await ev(() => { const n = S.nodes.find(x => x.text === '資材搬入'); return [n.x + n.w + 160, n.y + n.h / 2]; });
  await drag('#ps-gantt_summary', { dp: mid }); await wait(300); await clean();
  // フェーズの帯（フェーズの列）をクリックして選ぶ → 下のハンドルを資材搬入の行までドラッグ
  const phEl = 'rect[width="6"][height="5"][fill="#2563eb"]';
  // フェーズの列の縦の帯（名前の文字が縦に書かれている所）の中心
  const spine = (nm) => ev((nm) => { const t = [...document.querySelectorAll('#g-gantt-left text')].find(t => t.textContent === nm && t.getBoundingClientRect().height > t.getBoundingClientRect().width); const r = t.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, nm);
  const phSpine = await spine('フェーズ');
  await click(phSpine); await wait(400);
  await away();
  const top2 = await ev(() => { const a = S.nodes.find(x => x.text === '仮設・養生'), b = S.nodes.find(x => x.text === '既存内装の撤去'); const ctm = document.getElementById('diagram-svg').getScreenCTM(); const q0 = new DOMPoint(0, a.y - 30).matrixTransform(ctm), q1 = new DOMPoint(0, b.y + b.h + 10).matrixTransform(ctm); return [q0.y, q1.y]; });
  const leftBox = async () => { const r = await box('#canvas-wrap'); return { c: [r.x, top2[0], 660, top2[1] - top2[0]] }; };
  await shot('m_gantt_phase_1', { clip: await leftBox(), pad: 0, anno: [{ box: { sel: phEl, i: 1 }, n: 1, at: 'r', out: true, pad: 3 }] });
  const hb = await box({ sel: phEl, i: 1 });
  const tgt = await ev(() => { const n = S.nodes.find(x => x.text === '資材搬入'); const ctm = document.getElementById('diagram-svg').getScreenCTM(); return new DOMPoint(0, n.y + n.h - 2).matrixTransform(ctm).y; });
  await page.mouse.move(hb.x + hb.w / 2, hb.y + hb.h / 2, { steps: 4 }); await page.mouse.down();
  await page.mouse.move(hb.x + hb.w / 2, tgt, { steps: 10 }); await wait(150);
  await page.mouse.up(); await wait(300); await clean();
  await click(await spine('フェーズ')); await wait(400); await away();
  await shot('m_gantt_phase_2', { clip: await leftBox(), pad: 0 });
  // フェーズをダブルクリック → 名前と色
  await dblclick(await spine('フェーズ')); await wait(400);
  await typeIn('#gm-name', '準備工事');
  // v8.34: 色は見本の並びから、色のボタン（.oc-cbtn）で開く色の一覧になった＝一覧の「これまでの色」の最初の色を選ぶ
  await click('#gm-colors .oc-cbtn'); await wait(250);
  await click({ sel: '#lane-choice .oc-style', i: 0 }); await wait(200);
  await shot('m_gantt_06_phase', {
    clip: '#gantt-modal-box', pad: 8,
    anno: [{ box: '#gm-name', n: 1, at: 'l', out: true, pad: 2 }, { box: '#gm-colors', n: 2, at: 'l', out: true, pad: 2 }],
  });
  await page.click('#gantt-modal-footer .btn-primary'); await wait(300); await clean();
  // 残りのフェーズ（同じ操作で作ったものと同じ結果）
  await ev(() => { const p = S.nodes.find(n => n.type === 'gantt_summary'); p.color = '#0e7490'; snap(); });
  await putTasks(T);
  // 7. 依存関係: C → 既存内装の撤去 → 廃材の搬出 → 種類のメニュー
  await page.keyboard.press('c'); await wait(150);
  await click({ node: '既存内装の撤去' }); await wait(200);
  await click({ node: '廃材の搬出' }); await wait(300);
  const dbx = await ev(() => { const a = S.nodes.find(x => x.text === '既存内装の撤去'), b = S.nodes.find(x => x.text === '廃材の搬出'); return [Math.min(a.x, b.x) - 40, a.y - 40, Math.max(a.x + a.w, b.x + b.w) - Math.min(a.x, b.x) + 120, b.y + b.h - a.y + 60]; });
  await ev(() => { document.getElementById('hint').style.display = 'none'; });
  await shot('m_gantt_07_dep', { clip: [{ d: dbx }, '#lane-choice'], pad: 8, anno: [{ box: { sel: '#lane-choice button', i: 1 }, n: 1, at: 'r', out: true, pad: 1 }] });
  await page.click('#lane-choice button:nth-of-type(2)'); await wait(300);
  await page.keyboard.press('v'); await wait(100);
  await ev(() => {
    const id = (t) => S.nodes.find(x => x.text === t).id;
    [['仮設・養生', '資材搬入'], ['資材搬入', '既存内装の撤去'], ['軽量鉄骨下地', 'ボード張り'], ['ボード張り', '塗装・床仕上げ'], ['塗装・床仕上げ', '完了検査']].forEach(([a, b]) => addEdge(id(a), id(b), { depType: 'FS', noSnap: true }));
    S.sel = []; snap(); render(); markSaved();
  });
  // 8. 見出し欄: 見出しをダブルクリック → 工事場所・発注者・施工者・工期・担当
  await ev(() => openGanttHeadEditor('ghm-rv-0')); await wait(400);
  const vals = ['東京都○○区○○ 1-2-3', '株式会社○○物流', '○○建設株式会社', '2026/11/02〜2026/12/25', '山田 太郎', '第1版'];
  for (let i = 0; i < vals.length; i++) await typeIn('#ghm-rv-' + i, vals[i]);
  await ev(() => { const s = S.gantt.header.approval; s.show = true; if (s.slots) { s.slots[0].name = '部長'; s.slots[1].name = '課長'; s.slots[2].name = '山田'; } });
  await page.click('#gantt-head-modal .pri'); await wait(400); await clean(); await away();
  // 完成図（見出し欄の右端の承認欄・凡例まで入るように画面を広げる）
  await B.setSize(1900, 1500); await wait(300);
  await ev(() => { ganttFit(); }); await wait(300);
  await ev(() => { S.sel = []; hint(''); render(); markSaved(); }); await park();
  const hideBtn = (v) => ev((v) => { document.getElementById('btn-gh-hide').style.visibility = v; }, v);   // 図の右端で切れて写るボタンを、撮影の間だけ隠す
  await hideBtn('hidden');
  await shot('m_gantt_done', { clip: await chartBox(), pad: 0 });
  await hideBtn('');
  await B.setSize(VW, VH); await wait(300);
  await ev(() => { S.gantt.colWidth = 22; render(); }); await wait(200);
  const saved = await ev(() => JSON.stringify({ nodes: S.nodes, edges: S.edges, gantt: S.gantt }));
  const reset = () => ev((j) => { const o = JSON.parse(j); S.nodes = o.nodes; S.edges = o.edges; S.gantt = o.gantt; S.sel = []; S.printFitTall = null; S.pbPreview = false; snap(); render(); markSaved(); }, saved);

  // 6.10 依存関係の4種類
  await ev(() => {
    S.nodes = []; S.edges = [];
    const g = S.gantt; g.header.show = false; g.legend.show = false; g.startDate = '2026-11-02'; g.endDate = '2026-11-20'; g.colWidth = 26;
    const add = (row, text, s, e) => { const n = { id: uid(), type: 'gantt_task', row, text, startDate: s, endDate: e, progress: 0, desc: '', assignee: '' }; S.nodes.push(n); return n; };
    const pairs = [['FS', '2026-11-02', '2026-11-05', '2026-11-06', '2026-11-10'], ['SS', '2026-11-04', '2026-11-09', '2026-11-04', '2026-11-11'], ['FF', '2026-11-05', '2026-11-12', '2026-11-09', '2026-11-12'], ['SF', '2026-11-12', '2026-11-16', '2026-11-05', '2026-11-11']];
    pairs.forEach(([k, a0, a1, b0, b1], i) => { const a = add(i * 2, k + ' 前のタスク', a0, a1), b = add(i * 2 + 1, k + ' 後のタスク', b0, b1); addEdge(a.id, b.id, { depType: k, noSnap: true }); });
    S.sel = []; snap(); render(); markSaved();
  });
  await away();
  await ev(() => ganttCritToggle(false)); await wait(150);   // 依存関係の種類の文字に、クリティカルパスの赤線を重ねない
  await shot('m_gantt_deps', { clip: await chartBox({ w: 900 }), pad: 0 });
  await ev(() => ganttCritToggle(true));
  // 6.12 見出しの編集（凡例の部分・工種の色を1つ足したところ）
  await reset();
  await ev(() => openGanttHeadEditor()); await wait(300);
  await ev(() => { document.activeElement.blur(); ganttLegendAddExtra(); const ex = S.gantt.legend.extra[0]; ex.label = '協力会社の作業'; ex.color = '#fde68a'; ex.stroke = '#fde68a'; ganttHeadDlgRefresh(); }); await wait(200);
  await ev(() => { const el = document.querySelector('#ghm-body .ghm-sub'); el.scrollIntoView({ block: 'start' }); }); await wait(150);
  await shot('m_gantt_legend', {
    clip: [{ sel: '#ghm-body .ghm-inline', i: 1 }, { sel: '#ghm-body .ghm-add', i: 1 }], pad: 8,
    anno: [{ box: { sel: '#ghm-body .ghm-lgc', i: 0 }, n: 1, at: 'l', out: true, pad: 2 }, { box: { sel: '#ghm-body .ghm-add', i: 1 }, n: 2, at: 'r', out: true, pad: 2 }],   // v8.33: 凡例の色は色見本のボタン（.ghm-lgc）
  });
  await ev(() => closeGanttHeadEditor(false)); await wait(200);
  // 6.13 目盛り（週・月）
  for (const sc of ['week', 'month']) {
    await reset();
    await ev(() => { S.gantt.header.show = false; render(); });
    await setVal('#gantt-scale-sb', sc); await wait(300); await clean(); await away();
    const b = await chartBox(); b.c[3] = Math.min(b.c[3], 330);
    await shot('m_gantt_scale_' + sc, { clip: b, pad: 0 });
  }
  // 6.16 印刷: ページ数 縦2 ＋ 改ページ位置
  await reset();
  await B.setSize(VW, 1500); await wait(300);
  await ev(() => { S.gantt.colWidth = 16; render(); });   // 横に短い（用紙の幅に合わせると縦に長い）工程表＝A4 横で 2 ページ
  await ev(() => openPrintSet());
  await setVal('#print-orient', 'landscape'); await wait(200);   // A4 横＝縦に長い工程表が 2 ページに分かれる
  await typeIn('#print-fit-tall', '2'); await wait(200);
  await clickSel('#btn-pagebreak'); await wait(300); await clean(); await park(); await ev(() => hint(''));
  await shot('m_gantt_print', { clip: await chartBox({ w: 980 }), pad: 0, anno: [{ box: { sel: '#g-pagebreak text', i: 0 }, n: 1, at: 'r', out: true, pad: 3 }] });
  await B.setSize(VW, VH); await wait(300);
  await ev(() => { closePrintSet(); const el = document.getElementById('print-fit-tall'); el.value = ''; onPrintFitChange(); });
  await setVal('#print-orient', 'portrait');
  // 6.17 Mermaid から作る
  await ev(() => openText2Diagram()); await wait(300);
  await ev(() => {
    const f = document.getElementById('t2d-format'); f.value = 'mermaid-gantt'; f.dispatchEvent(new Event('change'));
    const ta = document.getElementById('t2d-input');
    ta.value = 'gantt\n  section 準備工事\n    仮設・養生   :a1, 2026-11-02, 5d\n    資材搬入     :a2, after a1, 2d\n  section 解体工事\n    既存内装の撤去 :b1, after a2, 7d\n    廃材の搬出   :b2, 2026-11-16, 5d\n  section 検査\n    完了検査     :milestone, m1, 2026-11-27, 0d';
    ta.dispatchEvent(new Event('input'));
  });
  await wait(200);
  await shot('m_gantt_mmd_1', { clip: '#t2d-modal > div:nth-child(2)', pad: 4 });
  await page.keyboard.down('Control'); await page.keyboard.press('Enter'); await page.keyboard.up('Control');
  await wait(600);
  await ev(() => { try { closeText2Diagram(); } catch (e) { } });
  await ev(() => { S.gantt.colWidth = 26; S.gantt.header.show = false; S.gantt.legend.show = false; render(); });
  await clean(); await away();
  await shot('m_gantt_mmd_2', { clip: await chartBox({ w: 1000 }), pad: 0 });
};

// ---------- 第10章 マインドマップ ----------
sections.m10m = async () => {
  await open('mindmap');
  await ev(() => {
    const root = S.nodes.find(n => n.type === 'mind_root'); root.text = '受付業務の見直し';
    const addT = (pid, text, type, attrs) => {
      const d = SD[type];
      const n = Object.assign({ id: uid(), type, text, x: 0, y: 0, w: d.w, h: d.h }, attrs || {});
      S.nodes.push(n);
      S.edges.push({ id: uid(), from: pid, to: n.id, label: '', fromLabel: '', toLabel: '', fromLid: null, toLid: null });
      return n.id;
    };
    const a = addT(root.id, '受付に時間がかかる', 'mind_topic', { status: 'open', importance: 'high' });
    addT(a, '受付票を電子化する', 'mind_action', { status: 'agreed', effort: 'mid' });
    addT(a, '繁忙期は窓口が2倍', 'mind_note', {});
    const b = addT(root.id, '記入漏れが多い', 'mind_topic', { status: 'objection', importance: 'mid' });
    addT(b, '必須欄に色を付ける', 'mind_action', { status: 'agreed', confidence: 'high' });
    const c = addT(root.id, '案内が分かりにくい', 'mind_topic', {});
    addT(c, '案内板を作り直す', 'mind_action', {});
    mindLayout(); S.sel = []; render(); markSaved();
  });
  await wait(300);
  await ev(() => { fitView(); });   // 放射状は上下に広がるので、全体が入る倍率にする
  await wait(300);
  await park();
  await pane('mind'); await park(); await ev(() => { fitView(); }); await wait(300);
  await shot('m10_mind', {
    anno: [
      { box: { sel: '#side-nav .nv[data-pane=mind]' }, n: 1, at: 'tl', inset: true, pad: 0, r: 9 },
      { box: '#mind-tools', n: 2, at: 'tr', inset: true, pad: -2 },
      { box: [{ sel: '#mind-settings > .ph', i: 0 }, { sel: '#mind-settings > .gset-body', i: 2 }], n: 3, at: 'tr', inset: true, pad: -2 },
      { box: '#right-sidebar', n: 4, at: 'r', inset: true, pad: -2 },
    ],
  });
  const mb = await ev(() => { const ns = S.nodes; const x0 = Math.min(...ns.map(n => n.x)), y0 = Math.min(...ns.map(n => n.y)), x1 = Math.max(...ns.map(n => n.x + n.w)), y1 = Math.max(...ns.map(n => n.y + n.h)); return [x0 - 30, y0 - 30, x1 - x0 + 60, y1 - y0 + 60]; });
  await shot('m10_mind_map', { clip: { d: mb }, pad: 0, within: '#canvas-wrap' });
  await ev(() => { zoomLevel = 1; applyZoom(); });
  await openMenu('#btn-out');
  await shot('m10_mind_out', { clip: ['#btn-out', '#menu-out'], pad: 6, anno: [{ box: '#btn-mindtext', n: 1, at: 'r', inset: true, pad: -1, r: 10 }] });
  await openMenu('#btn-out');
  // 凡例（編集領域の左上）
  await page.evaluate(() => { const w = document.getElementById('canvas-wrap'); w.scrollLeft = 0; w.scrollTop = 0; });
  await wait(200);
  {
    const r = await box('#canvas-wrap');
    await shot('m10_mind_legend', { clip: { c: [r.x, r.y, 340, 200] }, pad: 0 });
  }
  // サイドパネル（属性）
  await ev(() => { S.sel = [S.nodes.find(n => n.status === 'open').id]; render(); });
  await B.setSize(VW, 1300); await wait(300);
  await shot('m10_mind_panel', { clip: '#mind-settings', pad: 4 });
  await B.setSize(VW, VH); await wait(300);
  // リザーブ
  await ev(() => {
    S.mindReserve = [
      { id: uid(), text: '窓口の待ち時間を計測したい', type: 'mind_topic' },
      { id: uid(), text: '整理券機を試験導入する', type: 'mind_action' },
      { id: uid(), text: '他市の事例を調べる', type: 'mind_note' },
    ];
    renderMindReserve(); markSaved();
  });
  await wait(200);
  {
    const rs = await box('#right-sidebar');
    await shot('m10_mind_reserve', { clip: { c: [rs.x, rs.y, rs.w, 300] }, pad: 0 });
  }
  // ツリー配置（右へ広がるので、横に広い画面で撮る）
  await B.setSize(1900, VH); await wait(300);
  await ev(() => { mindSetLayout('tree'); S.sel = []; render(); });
  await wait(300);
  const tb = await ev(() => { const ns = S.nodes; const x0 = Math.min(...ns.map(n => n.x)), y0 = Math.min(...ns.map(n => n.y)), x1 = Math.max(...ns.map(n => n.x + n.w)), y1 = Math.max(...ns.map(n => n.y + n.h)); return [x0 - 30, y0 - 30, x1 - x0 + 60, y1 - y0 + 60]; });
  await page.evaluate((b) => { const w = document.getElementById('canvas-wrap'); w.scrollLeft = Math.max(0, b[0] - 40); w.scrollTop = Math.max(0, b[1] - 40); }, tb);
  await wait(200);
  await shot('m10_mind_tree', { clip: { d: tb }, pad: 0, within: '#canvas-wrap' });
};

// ---------- 第7章 マインドマップ（作例「会議の論点整理」と機能ごとの画面）----------
// 操作は実際の UI（Tab／Enter のキー・パレットのクリック配置・ダブルクリックの編集・リザーブの入力とドラッグ・
// 属性のボタン・強調表示の欄・一覧のクリック・整列・レベル・フォーカス）で行う。同じ操作のくり返しは ev で入れる。
sections.mind = async () => {
  const away = async () => { await park(); await ev(() => hint('')); };
  const nodeId = (t) => ev((t) => S.nodes.find(n => n.text === t).id, t);
  // 見えているノード全体の範囲（図の座標）＋余白
  const allBox = (m = 30) => ev((m) => {
    const hid = mindHiddenSet(); const ns = S.nodes.filter(n => isMindShape(n.type) && !hid.has(n.id));
    const x0 = Math.min(...ns.map(n => n.x)), y0 = Math.min(...ns.map(n => n.y)), x1 = Math.max(...ns.map(n => n.x + n.w)), y1 = Math.max(...ns.map(n => n.y + n.h));
    return { d: [x0 - m, y0 - m, x1 - x0 + m * 2, y1 - y0 + m * 2] };
  }, m);
  // 見えるようにスクロールしてから撮る
  const scrollTo = (b) => page.evaluate((b) => { const w = document.getElementById('canvas-wrap'); w.scrollLeft = Math.max(0, b.d[0] * zoomLevel - 40); w.scrollTop = Math.max(0, b.d[1] * zoomLevel - 40); }, b);
  const shotMap = async (name, o = {}) => { const b = await allBox(o.m); await scrollTo(b); await wait(150); await shot(name, Object.assign({ clip: b, pad: 0, within: '#canvas-wrap' }, o)); };
  // 選んだノードの子を Tab で足し、名前を打つ（Enter で確定）
  const tabChild = async (text) => { await page.keyboard.press('Tab'); await wait(300); await page.keyboard.type(text); await page.keyboard.press('Enter'); await wait(250); };
  const enterSib = async (text) => { await page.keyboard.press('Enter'); await wait(300); await page.keyboard.type(text); await page.keyboard.press('Enter'); await wait(250); };
  // 選ぶ前にノードを画面の中ほどへスクロールする（画面の外のノードは押せない）
  const sel = async (t) => {
    await page.evaluate((t) => { const n = S.nodes.find(x => x.text === t); const w = document.getElementById('canvas-wrap'); w.scrollLeft = Math.max(0, (n.x + n.w / 2) * zoomLevel - w.clientWidth / 2); w.scrollTop = Math.max(0, (n.y + n.h / 2) * zoomLevel - w.clientHeight / 2); }, t);
    await wait(150); await click({ node: t }); await wait(350);
  };
  // パレットのシェイプをクリックで選び、図の (dx,dy) をクリック → 選んでいるノードの子 → ダブルクリックで名前
  const palPut = async (type, dp, text) => {
    await pane('shape');
    await clickSel('#ps-' + type); await move({ dp }); await page.mouse.down(); await page.mouse.up(); await wait(300);
    const id = await ev(() => S.nodes[S.nodes.length - 1].id);
    await page.keyboard.press('Escape'); await wait(100);
    await ev((id) => { const n = S.nodes.find(x => x.id === id); return n.text; }, id).then(async (cur) => {
      await dblclick({ node: cur }); await wait(250);
      await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control'); await page.keyboard.type(text); await page.keyboard.press('Enter'); await wait(250);
    });
  };

  await open('mindmap', { size: [1800, 1250] });   // 放射状は上下に広がる＝縦に広い画面で撮る
  await ev(() => { const el = document.getElementById('diagram-name'); el.value = '受付窓口の改善会議 論点整理'; onDiagramNameInput(el.value); markSaved(); });
  // 1. 中心トピックをダブルクリックして会議名
  await dblclick({ node: '中心トピック' }); await wait(300);
  await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
  await page.keyboard.type('受付窓口の改善会議');
  await shotMap('m_mind_01_root', { m: 70 });
  await page.keyboard.press('Enter'); await wait(250); await clean();
  // 2. Tab で議題、Enter で同じ段の議題
  await sel('受付窓口の改善会議');
  await tabChild('待ち時間が長い');
  await enterSib('記入漏れが多い');
  await enterSib('案内が分かりにくい');
  await clean(); await away();
  await shotMap('m_mind_02_topics', { m: 40 });
  // 3. 出た話をリザーブへ（Enter で追加）
  await page.click('#mind-reserve-text');
  for (const t of ['整理券機の費用は？', '高齢の来庁者への配慮', '他市の事例を調べる']) { await page.keyboard.type(t); await page.keyboard.press('Enter'); await wait(150); }
  await page.mouse.click(PARK[0], PARK[1]); await wait(150);
  await shot('m_mind_03_reserve', { clip: [{ sel: '#right-sidebar .ph', i: 0 }, { sel: '#mind-reserve-list .mr-row', i: 2 }], pad: 6, anno: [{ box: '#mind-reserve-text', n: 1, at: 'l', out: true, pad: 2 }, { box: { sel: '#mind-reserve-list .mr-row > svg', i: 0 }, n: 2, at: 'l', out: true, pad: 2 }] });
  // 4. 議題を選び、パレットの「対策」「補足情報」をクリック配置 → 名前
  await sel('待ち時間が長い');
  const spot = (t, dx, dy) => ev(([t, dx, dy]) => { const n = S.nodes.find(x => x.text === t); return [n.x + n.w / 2 + dx, n.y + n.h / 2 + dy]; }, [t, dx, dy]);
  await palPut('mind_action', await spot('待ち時間が長い', 190, -40), '整理券を配る');
  await sel('待ち時間が長い');
  await palPut('mind_note', await spot('待ち時間が長い', 190, 45), '昼は30分待ち');
  // リザーブの「整理券機の費用は？」を「整理券を配る」の上へドラッグ
  const rsv = await box({ sel: '#mind-reserve-list .mr-row > svg', i: 0 });
  const tgt = await pt({ node: '整理券を配る' });
  await page.mouse.move(rsv.x + rsv.w / 2, rsv.y + rsv.h / 2, { steps: 4 }); await page.mouse.down();
  await page.mouse.move(tgt[0] - 100, tgt[1], { steps: 8 }); await page.mouse.move(tgt[0], tgt[1], { steps: 6 }); await wait(150);
  await page.mouse.up(); await wait(300); await clean();
  await ev(() => { S.sel = []; render(); }); await away();
  await shotMap('m_mind_04_add', { m: 30 });
  // 残りの対策・補足情報（同じ操作で入れたものと同じ結果）
  await ev(() => {
    const add = (pt, text, type) => { const p = S.nodes.find(n => n.text === pt); const d = SD[type]; const n = { id: uid(), type, text, x: p.x, y: p.y, w: d.w, h: d.h }; S.nodes.push(n); S.edges.push({ id: uid(), from: p.id, to: n.id, label: '', fromLabel: '', toLabel: '', fromLid: null, toLid: null }); };
    add('記入漏れが多い', '必須欄に色を付ける', 'mind_action');
    add('記入漏れが多い', '記入例を窓口に置く', 'mind_action');
    add('案内が分かりにくい', '案内板を作り直す', 'mind_action');
    add('案内が分かりにくい', '苦情は月に10件', 'mind_note');
    mindLayout(); S.sel = []; render(); markSaved();
  });
  // 5. 状態を付ける（選んで「選択ノードの属性」のボタン）
  await pane('mind');
  const setAttr = async (t, key, v) => { await sel(t); await click({ sel: `.mind-seg[data-key="${key}"] button[data-v="${v}"]` }); await wait(200); };
  await setAttr('整理券を配る', 'status', 'agreed');
  await setAttr('必須欄に色を付ける', 'status', 'agreed');
  await setAttr('記入例を窓口に置く', 'status', 'open');
  await setAttr('案内板を作り直す', 'status', 'objection');
  await setAttr('整理券機の費用は？', 'status', 'open');
  await sel('案内板を作り直す'); await away();
  await shot('m_mind_05_attr', {
    clip: [{ sel: '#mind-settings .ph', i: 2 }, { sel: '#mind-settings .gset-body', i: 2 }], pad: 6,
    anno: [{ box: '.mind-seg[data-key="status"]', n: 1, at: 'r', out: true, pad: 2 }],
  });
  // 6. 未決・反対一覧
  await ev(() => document.getElementById('mind-issue-list').scrollIntoView({ block: 'end' }));
  await shot('m_mind_06_issues', { clip: [{ sel: '#mind-settings .ph', i: 4 }, '#mind-issue-list'], pad: 6 });
  // 7. 重要度・工数 → 重要度「高」で絞り込み
  await setAttr('待ち時間が長い', 'importance', 'high');
  await setAttr('記入漏れが多い', 'importance', 'mid');
  await setAttr('整理券を配る', 'effort', 'mid');
  await setAttr('案内板を作り直す', 'effort', 'high');
  await ev(() => { S.sel = []; render(); markSaved(); });
  await ev(() => { const a = document.getElementById('mind-filter-attr'); a.value = 'importance'; a.dispatchEvent(new Event('change')); });
  await ev(() => { const v = document.getElementById('mind-filter-val'); v.value = 'high'; v.dispatchEvent(new Event('change')); });
  await wait(200); await away();
  await shotMap('m_mind_07_filter', { m: 30 });
  await ev(() => { const a = document.getElementById('mind-filter-attr'); a.value = ''; a.dispatchEvent(new Event('change')); });
  // 8. ⊞ 整列 → ツリー
  const setLayout = (v) => ev((v) => { const s = document.getElementById('mind-layout-sb'); s.value = v; s.dispatchEvent(new Event('change')); }, v);
  await setLayout('tree'); await wait(400); await clean(); await away();
  await shotMap('m_mind_08_tree', { m: 30 });
  // 9. レベル 2 → テキスト出力のダイアログ
  await click({ sel: '#mind-tools .fb', i: 1 }); await wait(300); await clean(); await away();
  await shotMap('m_mind_09_level', { m: 30 });
  await shot('m_mind_09_level_btn', { clip: '#mind-tools', pad: 4, anno: [{ box: { sel: '#mind-tools .fb', i: 1 }, n: 1, at: 't', out: true, pad: 1, r: 10 }] });
  await click({ sel: '#mind-tools .fb', i: 3 }); await wait(300); await clean();
  await ev(() => openMindTextExport()); await wait(200);
  await shot('m_mind_10_export', { clip: '#mindexp-modal > div:nth-child(2)', pad: 4 });
  await ev(() => closeMindTextExport());
  // 完成図（放射状）
  await setLayout('radial'); await wait(400); await clean();
  await ev(() => { S.sel = []; render(); markSaved(); }); await away();
  await shotMap('m_mind_done', { m: 30 });
  const saved = await ev(() => JSON.stringify({ nodes: S.nodes, edges: S.edges, ml: S.mindLayout, rs: S.mindReserve }));
  const reset = () => ev((j) => { const o = JSON.parse(j); S.nodes = o.nodes; S.edges = o.edges; S.mindLayout = o.ml; S.mindReserve = o.rs; S.sel = []; mindFocusId = null; mindEmphasisOpen = false; document.getElementById('mind-emph-open').checked = false; updateMindToolbar(); renderMindReserve(); snap(); render(); markSaved(); }, saved);

  // 7.6 付け替え（「記入例を窓口に置く」を「案内が分かりにくい」の上へドラッグ）
  await reset();
  {
    const a = await pt({ node: '記入例を窓口に置く' }), b = await pt({ node: '案内が分かりにくい' });
    await page.mouse.move(a[0], a[1], { steps: 4 }); await page.mouse.down();
    await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 8 }); await page.mouse.move(b[0], b[1] + 3, { steps: 8 }); await wait(200);
    await shotMap('m_mind_reparent', { m: 40, anno: [{ cursor: [b[0], b[1] + 3] }] });
    await page.keyboard.press('Escape'); await page.mouse.move(a[0], a[1], { steps: 4 }); await page.mouse.up(); await wait(300);
  }
  // 7.9 畳む（＋N）とフォーカス
  await reset();
  await sel('記入漏れが多い'); await page.keyboard.press(' '); await wait(300); await clean();
  await ev(() => { S.sel = []; render(); }); await away();
  await shotMap('m_mind_collapse', { m: 30, anno: [{ box: { sel: '#g-nodes text', text: '+2' }, n: 1, at: 'r', out: true, pad: 6 }] });
  await reset();
  await sel('待ち時間が長い'); await clickSel('#btn-mind-focus'); await wait(300); await away();
  await shotMap('m_mind_focus', { m: 30 });
  await clickSel('#btn-mind-focus'); await wait(200);
  // 7.11 未決・反対のみ強調
  await reset();
  await page.click('#mind-emph-open'); await wait(300); await away();
  await shotMap('m_mind_emph', { m: 30 });
  await page.click('#mind-emph-open'); await wait(200);
  // 7.14 アウトライン（箇条書き）から作る
  await ev(() => openText2Diagram()); await wait(300);
  await ev(() => {
    const f = document.getElementById('t2d-format'); f.value = 'outline-mindmap'; f.dispatchEvent(new Event('change'));
    const ta = document.getElementById('t2d-input');
    ta.value = '受付窓口の改善会議\n  待ち時間が長い\n    整理券を配る\n    昼は30分待ち\n  記入漏れが多い\n    必須欄に色を付ける\n  案内が分かりにくい\n    案内板を作り直す';
    ta.dispatchEvent(new Event('input'));
  });
  await wait(200);
  await shot('m_mind_outline_1', { clip: '#t2d-modal > div:nth-child(2)', pad: 4 });
  await page.keyboard.down('Control'); await page.keyboard.press('Enter'); await page.keyboard.up('Control');
  await wait(600);
  await ev(() => { try { closeText2Diagram(); } catch (e) { } });
  await ev(() => fitView());
  await clean(); await away();
  await shotMap('m_mind_outline_2', { m: 30 });
  void nodeId;
};

// ---------- 第11章 保存とエクスポート ----------
sections.m11 = async () => {
  // 11.1 上書き保存の流れ（このアプリのフローチャートで作図）
  await open('flowchart');
  await ev(() => {
    S.gridOn = false; updateGridBtn();
    const st = addNode('terminal', 300, 60, { text: 'Ctrl+S（上書き保存）' });
    const d1 = addNode('diamond', 300, 190, { text: '上書き先が\n決まっている?' });
    const a1 = addNode('rect', 640, 190, { text: '上書き先のファイルに\n書き込む' });
    const a3 = addNode('rect', 300, 330, { text: '保存先を選ぶ画面を出す\n（名前の候補＝図の名称）' });
    const a4 = addNode('rect', 300, 450, { text: '選んだファイルに書き込み\n以後の上書き先にする' });
    const en = addNode('terminal', 640, 450, { text: '保存完了' });
    const E = (f, t, l) => { const id = addEdge(f.id, t.id); if (l) S.edges.find(x => x.id === id).label = l; };
    E(st, d1); E(d1, a1, 'はい'); E(d1, a3, 'いいえ'); E(a1, en); E(a3, a4); E(a4, en);
    S.sel = []; render(); markSaved();
  });
  await park();
  {
    const b = await ev(() => { const ns = S.nodes; const x0 = Math.min(...ns.map(n => n.x)), y0 = Math.min(...ns.map(n => n.y)), x1 = Math.max(...ns.map(n => n.x + n.w)), y1 = Math.max(...ns.map(n => n.y + n.h)); return [x0 - 24, y0 - 20, x1 - x0 + 48, y1 - y0 + 40]; });
    await shot('m11_save_flow', { clip: { d: b }, pad: 0 });
  }
  // 保存したファイルを開いた直後の「上書き先」のダイアログ（2 通り）
  await open('swimlane'); await sampleApproval();
  for (const [name, known] of [['m11_bind_known', true], ['m11_bind_pick', false]]) {
    const shown = await ev(async (known) => {
      if (!FSA_OK) return false;
      const orig = fhLoad;
      window.fhLoad = async () => (known ? { name: '経費精算の承認フロー.html' } : null);
      fileHandle = null; fileHandleTried = false;
      try { await askBindSaveTarget(); } finally { window.fhLoad = orig; }
      return document.getElementById('bind-modal').style.display === 'flex';
    }, known);
    if (!shown) throw new Error('上書き先のダイアログが出ません');
    await wait(200);
    await shot(name, { clip: '#bind-box', pad: 8 });
    await ev(() => hideBind());
  }
  // 11.5 ［出力］→［印刷設定］の画面
  await open('swimlane'); await sampleApproval();
  await pickMenu('#btn-out', '#menu-out', '印刷設定'); await wait(200); await park();
  const prow = (t) => ({ sel: '#print-pop .fr', text: t });
  await shot('m11_output', {
    clip: '#print-pop', pad: 26,
    anno: [
      { box: prow('用紙'), n: 1, at: 'l', out: true, pad: 4, r: 9 },
      { box: prow('倍率'), n: 2, at: 'l', out: true, pad: 4, r: 9 },
      { box: prow('ページ数'), n: 3, at: 'l', out: true, pad: 4, r: 9 },
      { box: '#print-band-set', n: 4, at: 'l', out: true, pad: 4, r: 9 },
      { box: '#print-pop .fb.pri', n: 5, at: 'b', out: true, pad: 1, r: 11 },
      { box: '#btn-pagebreak', n: 6, at: 'b', out: true, pad: 1, r: 11 },
    ],
  });
  // 改ページ位置の表示（ページ数 縦 2）
  await ev(() => {
    // 図を縦に伸ばして 2 ページ分の長さにする
    const h = headerSize(), lx = (i) => laneX(S.lanes[i].id) + S.lanes[i].w / 2;
    const end = S.nodes.find(n => n.text === '終了');
    const steps = [[2, '経理へ回付'], [1, '支払いを承認'], [2, '振込を予約'], [2, '振込を実行'], [0, '入金を確認'], [0, '精算書を保管'], [2, '帳簿に記帳']];
    let prev = S.nodes.find(n => n.text === '受付・登録');
    S.edges = S.edges.filter(e => e.to !== end.id);
    S.nodes = S.nodes.filter(n => n !== end);
    steps.forEach(([li, t], i) => { const n = addNode('rect', lx(li), h + 620 + i * 130, { text: t }); addEdge(prev.id, n.id); prev = n; });
    const fin = addNode('terminal', lx(2), h + 620 + steps.length * 130, { text: '完了' }); addEdge(prev.id, fin.id);
    S.sel = []; render(); markSaved();
  });
  await click('#print-fit-tall'); await page.keyboard.type('2'); await wait(200);
  await click('#print-fit-wide'); await page.keyboard.type('1'); await wait(300);   // 縦 2 × 横 1（横を空けると、縦 2 ページに合わせて拡大し横にも分かれる）
  await clickSel('#btn-pagebreak'); await wait(400);
  const pb = await ev(() => { const l = document.querySelector('#g-pagebreak line'); if (!l) return null; return [+l.getAttribute('y1')]; });
  if (!pb) throw new Error('改ページ位置の線がありません');
  await page.evaluate((y) => { const w = document.getElementById('canvas-wrap'); w.scrollTop = Math.max(0, y - 330); }, pb[0]);
  await wait(300);
  await park();
  {
    const c = await d2c(0, pb[0]);
    await shot('m11_pagebreak', { clip: { c: [c[0], c[1] - 200, 700, 330] }, pad: 0, within: '#canvas-wrap', anno: [{ badge: 1, at: [c[0] + 640, c[1] - 16] }] });
  }
  await shot('m11_fit_readout', { clip: [prow('倍率'), prow('ページ数')], pad: 4, anno: [{ box: '#pdf-scale-eff', pad: 2, sw: 2 }] });
  // 書き出し（凡例つき）の見た目
  await open('swimlane'); await sampleApproval();
  await ev(() => {
    const lx = (i) => laneX(S.lanes[i].id) + S.lanes[i].w / 2, h = headerSize();
    addNode('doc', lx(0) + 80, h + 175, { text: '申請書' });
    addNode('supplement', lx(1), h + 420, { text: '5万円以上は部長' });
    render(); markSaved();
    const r = buildExportSvg();
    const host = document.createElement('div'); host.id = '__mnl_exp';
    host.style.cssText = 'position:fixed;left:0;top:0;background:#fff;z-index:2147483646;padding:0';
    r.svg.style.display = 'block';
    host.appendChild(r.svg); document.body.appendChild(host);
  });
  await wait(300);
  {
    const eb = await box('#__mnl_exp svg');
    await shot('m11_export_legend', { clip: { c: [eb.x, eb.y, eb.w, Math.min(eb.h, 760)] }, pad: 0 });
  }
  await ev(() => document.getElementById('__mnl_exp')?.remove());

  // 11.2 名前をつけて保存（アプリのダイアログ）
  await open('swimlane'); await sampleApproval();
  await pickMenu('#btn-save-more', '#menu-save', '名前をつけて保存'); await wait(300);
  await shot('m11_saveas', { clip: '#save-modal-box', pad: 8 });
  await ev(() => closeSaveDialog());
  // 11.6 未保存の確認（4 択）
  await open('flowchart');
  await ev(() => { addNode('rect', 200, 160, { text: '未保存の変更' }); S.sel = []; render(); });
  await ev(() => selectDiagramType('mindmap')); await wait(400);
  await shot('m11_save4', { clip: '#save4-box', pad: 8 });
  await ev(() => { const m = document.getElementById('save4-modal'); if (m) m.style.display = 'none'; markSaved(); });
  // 11.7 保存結果の表示
  await open('flowchart');
  await ev(() => { toast('上書き保存しました', '', '経費精算の承認フロー.html', 60000); });
  await wait(400);
  await shot('m11_toast_ok', { clip: '#toast', pad: 10 });
  await ev(() => { toast('上書き保存に失敗しました', 'ng', 'ファイルが他のアプリで開かれているため書き込めません', 60000); });
  await wait(400);
  await shot('m11_toast_ng', { clip: '#toast', pad: 10 });
  await ev(() => toastHide());
};

// ---------- 第12章 テキストから作図 ----------
sections.m12 = async () => {
  await open('flowchart');
  await ev(() => openText2Diagram()); await wait(300);
  const sel12 = '#t2d-modal > div:nth-child(2)';
  await shot('m12_t2d_1', {
    clip: sel12, pad: 24,
    anno: [
      { box: '#t2d-format', n: 1, at: 'b', out: true, pad: 2 },
      { box: { sel: '#t2d-modal .tbtn', text: '例を挿入' }, n: 2, at: 't', out: true, pad: 2 },
      { box: '#t2d-input', n: 3, at: 'l', out: true, pad: 2 },
      { box: '#t2d-modal .btn-primary', n: 4, at: 'b', out: true, pad: 2 },
    ],
  });
  await ev(() => {
    const ta = document.getElementById('t2d-input');
    ta.value = 'flowchart TD\n  A[受付] --> B{在庫あり?}\n  B -->|はい| C[出荷]\n  B -->|いいえ| D[発注]\n  D --> C';
    ta.dispatchEvent(new Event('input'));
  });
  await wait(200);
  await shot('m12_t2d_2', { clip: sel12, pad: 4 });
  await page.keyboard.down('Control'); await page.keyboard.press('Enter'); await page.keyboard.up('Control');
  await wait(600);
  await ev(() => { try { closeText2Diagram(); } catch (e) { } });
  await clean();
  await park();
  const b = await ev(() => { const ns = S.nodes; if (!ns.length) return null; const x0 = Math.min(...ns.map(n => n.x)), y0 = Math.min(...ns.map(n => n.y)), x1 = Math.max(...ns.map(n => n.x + n.w)), y1 = Math.max(...ns.map(n => n.y + n.h)); return [x0 - 30, y0 - 30, x1 - x0 + 60, y1 - y0 + 60]; });
  if (!b) throw new Error('テキスト作図の結果がありません');
  await shot('m12_t2d_3', { clip: { d: b }, pad: 0, within: '#canvas-wrap' });
};

// ---------- 付録 B（ほかの図種のシェイプの実物）----------
sections.mB = async () => {
  await open('orgchart');
  await ev(() => {
    placeShape('org_node', 160, 120); placeShape('org_node_plain', 420, 120);
    const g = { id: uid(), type: 'org_group', x: 620, y: 70, w: 200, h: 110, text: 'グループ', lid: VIRTUAL_LANE.id };
    S.nodes.push(g); S.sel = []; render(); markSaved();
  });
  await park();
  // 「ノード」（org_node_plain）は置くと 1 段だけの org_node になる＝並び順で引く
  for (const [t, i] of [['org_node', 0], ['org_node_plain', 1], ['org_group', 2]]) {
    const bb = await ev((i) => { const n = S.nodes[i]; return [n.x, n.y, n.w, n.h]; }, i);
    await shot('shape_' + t, { clip: { d: bb }, pad: 8 });
  }
  await open('gantt');
  await ganttSample();
  await park();
  // ガントのシェイプは時間軸の上に描かれる＝パレットの見本（絵と名前）を切り抜く
  for (const t of ['gantt_task', 'gantt_milestone', 'gantt_summary']) await shot('shape_' + t, { clip: '#ps-' + t, pad: 2 });
  await open('mindmap');
  await ev(() => {
    const root = S.nodes.find(n => n.type === 'mind_root'); root.text = 'テーマ';
    ['mind_topic', 'mind_action', 'mind_note'].forEach((t, i) => {
      const d = SD[t];
      const n = { id: uid(), type: t, text: ['問題', '対策', '補足情報'][i], x: 0, y: 0, w: d.w, h: d.h };
      S.nodes.push(n); S.edges.push({ id: uid(), from: root.id, to: n.id, label: '', fromLabel: '', toLabel: '', fromLid: null, toLid: null });
    });
    mindLayout(); S.sel = []; render(); markSaved();
  });
  await wait(300);
  for (const [t, nm] of [['mind_topic', '問題'], ['mind_action', '対策'], ['mind_note', '補足情報']]) {
    const bb = await ev((nm) => { const n = S.nodes.find(x => x.text === nm); return [n.x, n.y, n.w, n.h]; }, nm);
    await page.evaluate((b) => { const w = document.getElementById('canvas-wrap'); w.scrollLeft = Math.max(0, b[0] - 300); w.scrollTop = Math.max(0, b[1] - 300); }, bb);
    await wait(150);
    await shot('shape_' + t, { clip: { d: bb }, pad: 10 });
  }
};

// ---------- 第3章 右クリックメニュー・シェイプ揃え・書式コピー・位置と大きさ・種類変更・作図点検 ----------
sections.edit = async () => {
  // 右クリックメニュー
  await open('swimlane'); await sampleApproval();
  await captureContextMenu();
  await captureAlign();
  await captureFormatCopy();
  await captureGeometry();
  await captureCheck();
};
async function rightClick(p) { const [x, y] = await move(p); await page.mouse.click(x, y, { button: 'right' }); await wait(250); return [x, y]; }
async function captureContextMenu() {
  const c = await rightClick({ node: '内容を確認', at: 'c', dx: 10 });
  await page.mouse.move(c[0], c[1]);
  await shot('m13_ctx_node', { clip: [{ node: '内容を確認', pad: 20 }, '.ui-dyn'], pad: 10, within: '#canvas-wrap', anno: [{ cursor: c }] });
  await page.keyboard.press('Escape');
  await ev(() => { S.sel = []; render(); });
  const p = await ev(() => { const a = S.nodes.find(n => n.text === '内容を確認'), b = S.nodes.find(n => n.text === '承認する?'); return [a.x + a.w / 2, (a.y + a.h + b.y) / 2]; });
  const e1 = await rightClick({ dp: p });
  await shot('m13_ctx_edge', { clip: [{ node: '内容を確認', pad: 20 }, '.ui-dyn'], pad: 10, within: '#canvas-wrap', anno: [{ cursor: e1 }] });
  await page.keyboard.press('Escape');
}
async function captureAlign() {
  await open('flowchart');
  await ev(() => {
    S.gridOn = false; updateGridBtn();
    [['受付', 150, 100], ['確認', 330, 128], ['登録', 470, 88], ['通知', 700, 112]].forEach(([t, x, y]) => addNode('rect', x, y, { text: t }));
    S.sel = S.nodes.map(n => n.id); snap(); render(); markSaved();
  });
  const area = { d: [70, 40, 720, 130] };
  await park(); await ev(() => hint(''));
  await shot('m13_align_1', { clip: area, pad: 0 });
  await openMenu('#btn-align');
  await shot('m13_align_menu', { clip: ['#btn-align', '#menu-align'], pad: 6 });
  await click({ sel: '#menu-align button', text: '上下中央揃え' }); await wait(200);
  await pickMenu('#btn-align', '#menu-align', '左右等間隔'); await wait(200);
  await park(); await ev(() => hint(''));
  await shot('m13_align_2', { clip: area, pad: 0 });
}
async function captureFormatCopy() {
  await open('flowchart');
  await ev(() => {
    S.gridOn = false; updateGridBtn();
    const a = addNode('rect', 160, 120, { text: '申請書を作成' }); addNode('rect', 380, 120, { text: '内容を確認' });
    a.color = '#fce4d6'; a.stroke = '#c55a11'; a.textColor = '#843c0c'; a.sw = 3;
    S.sel = [a.id]; snap(); render(); markSaved();
  });
  const area = { d: [70, 60, 410, 120] };
  await park();
  await shot('m13_brush_1', { clip: area, pad: 0, anno: [{ box: { node: '申請書を作成' }, n: 1, at: 't', out: true, pad: 8 }] });
  await clickSel('#btn-brush');
  const t = await move({ node: '内容を確認', at: 'c', dx: 20, dy: 4 });
  await shot('m13_brush_2', { clip: area, pad: 0, anno: [{ box: { node: '内容を確認' }, n: 2, at: 't', out: true, pad: 8 }, { cursor: t }] });
  await click(t); await park(); await wait(300);
  await ev(() => { S.sel = []; render(); });
  await shot('m13_brush_3', { clip: area, pad: 0 });
}
async function captureGeometry() {
  await open('flowchart');
  await ev(() => { S.gridOn = false; updateGridBtn(); const a = addNode('rect', 200, 120, { text: '内容を確認' }); S.sel = [a.id]; render(); markSaved(); });
  await dock('fmt');
  await shot('m13_geo', {
    clip: ['#fmt-geo', '#fmt-ops'], pad: 8, within: '#dock',
    anno: [{ box: ['#fmt-x', '#fmt-y'], n: 1, at: 'r', out: true, pad: 2, r: 9 }, { box: ['#fmt-w', '#fmt-h'], n: 2, at: 'r', out: true, pad: 2, r: 9 }, { box: '#fmt-type', n: 3, at: 'b', out: true, pad: 2, r: 9 }],
  });
  await click('#fmt-type'); await wait(200);
  await shot('m13_type', { clip: ['#fmt-type', '.ui-dyn'], pad: 8 });
  await page.keyboard.press('Escape');
}
async function captureCheck() {
  await open('swimlane', { size: [VW, 860] });
  await ev(() => {
    ['申請部署', '総務課', '経理課'].forEach((t, i) => { S.lanes[i].name = t; });
    const h = headerSize(), id = {}, put = (k, type, lane, y, text) => { id[k] = addNode(type, laneX(S.lanes[lane].id) + S.lanes[lane].w / 2, h + y, { text }).id; };
    put('a', 'rect', 0, 70, '備品購入申請'); put('b', 'rect', 1, 160, '申請内容の登録'); put('c', 'diamond', 1, 260, '10万円以上'); put('d', 'rect', 1, 370, '決裁');
    put('e', 'rect', 0, 480, '納品検収'); put('f', 'rect', 2, 580, '支払登録'); put('g', 'terminal', 2, 670, '終了');
    [['a', 'b'], ['b', 'c'], ['c', 'd', 'はい'], ['e', 'f'], ['f', 'g']].forEach(([a, b, t]) => { const e = addEdge(id[a], id[b]); if (t) S.edges.find(x => x.id === e).label = t; });
    S.sel = []; clearPal(); snap(); render(); lanePanel(); markSaved();
  });
  await pane('check'); await wait(300);
  const cards = await ev(() => document.querySelectorAll('#check-list .ck').length);
  await click('#check-list .ck:nth-child(' + cards + ') .b button:last-child'); await wait(300);   // 最後の指摘を［確認済み］にする
  await click({ sel: '#check-list .ck .m', text: '決裁' }); await park(); await wait(300);
  await ev(() => { hint(''); document.getElementById('canvas-wrap').scrollTop = 0; }); await wait(200);
  await shot('m13_check', {
    clip: ['#side-nav', '#sidebar', { node: '申請内容の登録', pad: 60 }, { node: '終了', pad: 40 }], pad: 0, fmt: 'jpeg', within: '#main',
    anno: [
      { box: '#check-sum', n: 1, at: 'r', out: true, pad: -2, r: 11 },
      { box: { sel: '#check-list .ck', text: '決裁' }, n: 2, at: 'r', out: true, pad: 1, r: 11 },
      { badge: 3, at: { node: '決裁', at: 'r', dx: 24 }, r: 11 },
      { box: '#check-list .ck.cur .b button:first-child', n: 4, at: 'b', out: true, pad: 1, r: 9 },
      { box: '#check-list .ck.cur .b button:last-child', n: 5, at: 'b', out: true, pad: 1, r: 9 },
      { box: '#check-list .ol-h', n: 6, at: 'r', out: true, pad: 0, r: 11 },
      { box: '#btn-check-run', n: 7, at: 'r', out: true, pad: 1, r: 11 },
      { box: '#btn-check-ai', n: 8, at: 'r', out: true, pad: 1, r: 11 },
    ],
  });
}

// ---------- 4.3 連続作図・工程挿入・削除時の接続維持、3.3.14 簡易書式 ----------
sections.flow = async () => {
  await captureFlowNext();
  await captureFlowInsert();
  await captureFlowRemove();
  await captureQuickFormat();
};
async function typeName(text) { await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control'); await page.keyboard.type(text); await wait(150); }
async function captureFlowNext() {
  await open('swimlane'); await lanes3();
  const [px, py] = await lanePt(0, 60);
  await ev(([x, y]) => { addNode('terminal', x, y, { text: '開始' }); S.sel = []; snap(); render(); markSaved(); }, [px, py]);
  const area = { d: await ev(() => [laneX(S.lanes[0].id) - 4, 0, S.lanes[0].w * 3 + 8, headerSize() + 470]) };
  const stage = (name, anno) => shot(name, { clip: area, pad: 0, within: '#canvas-wrap', anno });
  await move({ node: '開始', at: 'b', dy: 8, dx: -30 }); await wait(200);
  await click({ sel: '.qc-icon[opacity="1"]' }); await wait(250);
  await stage('m04_flow_1', [
    { box: { sel: '.flow-pv' }, n: 1, at: 'l', out: true, pad: 3 },
    { box: '.flow-menu', n: 2, at: 'tr', out: true, pad: 2, bdy: 16 }]);
  await page.keyboard.press('1'); await wait(250); await typeName('申請書を作成');
  await stage('m04_flow_2', [{ box: { node: '申請書を作成' }, n: 3, at: 'l', out: true, pad: 4 }, { box: '.flow-tag', n: 4, at: 'r', out: true, pad: 3 }]);
  await page.keyboard.press('Enter'); await wait(300);
  await page.keyboard.press('ArrowRight'); await wait(200);
  await stage('m04_flow_3', [{ box: { sel: '.flow-pv' }, n: 5, at: 'b', out: true, pad: 3 }, { box: '.flow-menu .flow-lanes', n: 6, at: 'r', out: true, pad: 2 }]);
  await page.keyboard.press('1'); await wait(250); await typeName('内容を確認');
  await page.keyboard.press('Enter'); await wait(300);
  await page.keyboard.press('4'); await wait(250); await page.keyboard.press('Enter'); await wait(300);
  await park(); await ev(() => hint('')); await wait(150);
  await stage('m04_flow_4');
}
const approvalArea = () => ev(() => [laneX(S.lanes[0].id) - 4, headerSize() + 90, S.lanes[0].w * 3 + 8, 390]);
async function captureFlowInsert() {
  await open('swimlane'); await sampleApproval();
  const area = { d: await approvalArea() };
  const p = await ev(() => { const a = S.nodes.find(n => n.text === '内容を確認'), b = S.nodes.find(n => n.text === '承認する?'); return [a.x + a.w / 2, (a.y + a.h + b.y) / 2]; });
  await drag('#ps-sys_input', { dp: p }, { hold: true }); await wait(300);
  await shot('m04_ins_1', { clip: area, pad: 0, within: '#canvas-wrap', anno: [{ cursor: { dp: p } }] });
  await page.mouse.up(); await wait(400); await park(); await wait(150);
  await shot('m04_ins_2', { clip: area, pad: 0, within: '#canvas-wrap', anno: [{ box: '.flow-tag', n: 1, at: 'r', out: true, pad: 3 }] });
}
async function captureFlowRemove() {
  await open('swimlane'); await sampleApproval();
  await click({ node: '内容を確認' }); await park(); await wait(150);
  const area = { d: await approvalArea() };
  await shot('m04_del_1', { clip: area, pad: 0, within: '#canvas-wrap' });
  await page.keyboard.press('Delete'); await wait(400);
  await shot('m04_del_2', { clip: area, pad: 0, within: '#canvas-wrap', anno: [{ box: '.flow-tag', n: 1, at: 'r', out: true, pad: 3 }] });
}
async function captureQuickFormat() {
  await open('swimlane'); await sampleApproval();
  await click({ node: '内容を確認' }); await park(); await wait(200);
  const q = (k) => ({ sel: '.quick-fmt [data-q=' + k + ']' });
  const mark = (t, n) => ({ box: t, n, at: 't', out: true, pad: 0, r: 9, sw: 2, rx: 4 });
  await shot('m13_quick', {
    clip: [{ sel: '.quick-fmt' }, { node: '内容を確認', pad: 12 }], pad: 12, quick: true,
    anno: [mark(q('type'), 1), mark([q('fill'), q('font')], 2), mark(q('size'), 3), mark(q('dash'), 4), mark(q('brush'), 5), mark(q('dup'), 6), mark(q('del'), 7)],
  });
}

// ---------- 3.9 自動バックアップ ----------
// 保管の時刻は、setToday で決めた日時になる。5 分の待ちは、保管の関数を直接呼んで省く
sections.keep = async () => {
  await clearBackups();
  await open('swimlane', { size: [NW, 760] }); await sampleApproval();
  const keep = async (at, change, saved) => {
    await setToday(at); await ev(change);
    await ev(async (saved) => { S.sel = []; snap(); render(); if (saved) { markSaved(); keepSaved(''); } else keepTick(); await _keepQ; }, !!saved);
  };
  await keep('2026-12-22T16:05', () => { });
  await keep('2026-12-22T16:30', () => { S.edges.find(x => x.label === 'はい').label = '承認'; }, true);
  await keep('2026-12-23T09:10', () => { const n = S.nodes.find(x => x.text === '申請書を作成'); addNode('doc', n.x + n.w + 14, n.y + n.h + 22, { text: '申請書' }); });
  await keep('2026-12-23T09:15', () => { addLane(); S.lanes[3].name = '経理課'; lanePanel(); });
  await keep('2026-12-23T09:40', () => { const l = laneX(S.lanes[3].id) + S.lanes[3].w / 2; addNode('rect', l, headerSize() + 420, { text: '支払処理' }); }, true);
  await keep('2026-12-23T09:45', () => { const a = S.nodes.find(x => x.text === '受付・登録'), b = S.nodes.find(x => x.text === '支払処理'); addEdge(a.id, b.id); });
  await click({ sel: '#side-nav .nv[data-pane=backup]' }); await wait(300);
  const row = { sel: '.kp-row', text: '16:30' };
  await click(row); await wait(300);
  await click('.kp-pick input'); await page.keyboard.type('部内確認版'); await page.keyboard.press('Tab'); await wait(300);
  await ev(async () => { await _keepQ; document.activeElement.blur(); hint(''); }); await park(); await wait(200);
  await shot('m15_keep', {
    anno: [
      { box: { sel: '.kp-row', i: 0 }, n: 1, at: 'r', out: true, pad: 1, r: 11 },
      { box: { sel: '.kp-tag.save', i: 0 }, n: 2, at: 'r', out: true, pad: 2, r: 11 },
      { box: '.kp-pick', n: 3, at: 'r', out: true, pad: 1, r: 11 },
      { badge: 4, at: { sel: '.fv-band > span', i: 0, at: 'r', dx: 24 }, r: 11 },
      { box: '.fv-act', n: 5, at: 'b', out: true, pad: 3, r: 11 },
      { box: '.kp-sw', n: 6, at: 'r', out: true, pad: -3, r: 11 },
      { box: '.kp-del button', n: 7, at: 'r', out: true, pad: 3, r: 11 },
    ],
  });
};
// ---------- 3.10 新旧比較 ----------
sections.compare = async () => {
  await open('swimlane', { size: [NW, 700] }); await sampleApproval();
  const old = await ev(() => { const n = S.nodes.find(x => x.text === '申請書を作成'); addNode('doc', n.x + n.w + 14, n.y + n.h + 42, { text: '申請書' }); S.sel = []; snap(); render(); return JSON.parse(JSON.stringify(docState())); });
  await ev(async () => {
    const run = async (n, a) => { const r = await MDM.run(n, a); if (!r.ok) throw new Error(n + ': ' + r.error); }, id = t => S.nodes.find(n => n.text === t).id;
    await run('ops.apply', { ops: [{ op: 'node.update', id: id('申請書を作成'), text: '申請内容を入力' }, { op: 'node.delete', id: id('申請書') }] });
    await run('flow.insert', { edge: S.edges.find(x => x.to === id('終了')).id, type: 'sys_input', text: '支払データを登録' });
    S.sel = []; render();
  });
  await click({ sel: '#side-nav .nv[data-pane=compare]' }); await wait(200);
  await ev((s) => { cmpStart('経費精算_現行.html', s); hint(''); }, old); await park(); await wait(300);
  await shot('m15_compare', {
    anno: [
      { box: '.cmp-src', n: 1, at: 'r', out: true, pad: 2, r: 11 },
      { box: '.cmp-list', n: 2, at: 'r', out: true, pad: -4, r: 11 },
      { box: '.cmp-two', n: 3, at: 'r', out: true, pad: 2, r: 11 },
      { box: { sel: '.cmp-foot > .cmp-mode' }, n: 4, at: 'r', out: true, pad: 2, r: 11 },
    ],
  });
  await click({ sel: '.cmp-mode', text: '並べて表示' }); await ev(() => hint('')); await park(); await wait(300);
  await shot('m15_compare_side', { anno: [{ badge: 1, at: { sel: '.fv-title', i: 0, at: 'r', dx: -24 }, r: 11 }, { badge: 2, at: { sel: '.fv-title', i: 1, at: 'r', dx: -24 }, r: 11 }] });
  await page.keyboard.press('Escape');
};
// このパソコンのブラウザに保管した図を、すべて消す（撮影用の一時プロファイルの中だけ）
async function clearBackups() {
  await open(null);
  await ev(async () => { await _keepQ; await keepTx('readwrite', s => { ['items', 'bodies', 'docs'].forEach(k => s(k).clear()); }); });
}

// ---------- 4.14〜4.17 工程一覧・工程情報・業務手順書作成・発表表示、4.18.3 経路確認 ----------
// 作例: 備品購入業務フロー（3 レーン・段階のグループ枠 3 つ・作業時間と使用システムを入力済み）
async function samplePurchase() {
  await ev(async () => {
    ['申請部署', '総務課', '経理課'].forEach((t, i) => { S.lanes[i].name = t; });
    const h = headerSize(), W = S.lanes[0].w, lx = (i) => laneX(S.lanes[i].id) + W / 2, id = {};
    const put = (k, type, lane, y, text, o) => { const n = addNode(type, lx(lane), h + y, { text }); Object.assign(n, o || {}); id[k] = n.id; return n; };
    const grp = (text, y, bh) => { const n = addNode('group_box', 100, h + y + 20, { text }); Object.assign(n, { x: laneX(S.lanes[0].id) + 10, y: h + y, w: W * 3 - 20, h: bh }); };
    grp('申請', 20, 305); grp('審査', 345, 215); grp('発注・支払', 580, 390);
    put('s', 'terminal', 0, 85, '開始');
    put('a', 'note', 0, 170, '申請書作成', { note: '品名・数量・理由を記入する', info: { min: 15, count: 40, docs: '', note: '見積書を添付する' } });
    put('b', 'sys_input', 1, 275, '申請登録', { info: { min: 10, count: 40, system: '購買管理システム' } });
    put('c', 'diamond', 1, 415, '10万円以上', { info: { min: 5, count: 40 } });
    put('k', 'rect', 1, 520, '決裁', { info: { min: 10, count: 12, system: '電子決裁システム' } });
    put('o', 'rect', 1, 660, '発注', { info: { min: 20, count: 40, system: '購買管理システム' } });
    put('r', 'rect', 0, 740, '納品検収', { info: { min: 10, count: 40 } });
    put('p', 'sys_input', 2, 840, '支払登録', { info: { min: 5, count: 40, system: '会計システム' } });
    put('e', 'terminal', 2, 925, '終了');
    const d = addNode('doc', lx(0) + 72, h + 222, { text: '購入申請書' }); d.x = lx(0) + 40;
    const sp = addNode('supplement', lx(2), h + 660, { text: '発注先は、登録済みの\n取引先から選定' }); sp.x = lx(2) - sp.w / 2;
    const L = (a, b, t) => { const e = addEdge(id[a], id[b]); if (t) S.edges.find(x => x.id === e).label = t; };
    L('s', 'a'); L('a', 'b'); L('b', 'c'); L('c', 'k', 'はい'); L('c', 'o', 'いいえ');
    Object.assign(S.edges.find(x => x.label === 'はい'), { fromPin: { side: 'bottom' }, toPin: { side: 'top' } }); Object.assign(S.edges.find(x => x.label === 'いいえ'), { fromPin: { side: 'right' }, toPin: { side: 'right' } }); L('k', 'o'); L('o', 'r'); L('r', 'p'); L('p', 'e');
    const nm = document.getElementById('diagram-name'); nm.value = '備品購入業務フロー'; onDiagramNameInput(nm.value);
    S.sel = []; clearPal(); snap(); render(); lanePanel(); markSaved();
  });
}
const quiet = async () => { await ev(() => { if (document.activeElement) document.activeElement.blur(); hint(''); }); await park(); await wait(250); };
sections.steps = async () => {
  await captureOutline();
  await captureStepInfo();
  await captureManualDoc();
  await captureShow();
  await captureRoute();
};
async function captureOutline() {
  await open('swimlane', { size: [NW, 740] }); await samplePurchase();
  await pane('outline'); await wait(200);
  await click({ sel: '#outline-list .ol-r', text: '決裁' }); await wait(500); await quiet();
  await shot('m15_outline', {
    anno: [
      { box: '#outline-q', n: 1, at: 'r', out: true, pad: 1, r: 11 },
      { box: { sel: '#outline-list .ol-h', i: 0 }, n: 2, at: 'r', out: true, pad: 0, r: 11 },
      { box: '#outline-list .ol-r.cur', n: 3, at: 'r', out: true, pad: 0, r: 11 },
      { box: { node: '決裁' }, n: 4, at: 'r', out: true, pad: 8, r: 11 },
      { box: '#stage-bar', n: 5, at: 'l', out: true, pad: 4, r: 11 },
    ],
  });
}
async function captureStepInfo() {
  await open('swimlane', { size: [NW, 800] }); await samplePurchase();
  await click({ node: '申請書作成', at: 'c', dy: -22 }); await click('#btn-fmt'); await wait(200); await click({ sel: '#dock-tabs [data-tab=info]' }); await wait(300); await quiet();
  await shot('m15_info', {
    clip: ['#dock-tabs', '#info-pane [data-f=note]', { sel: '#info-pane button', text: '工程一覧表を表示' }], pad: 10, within: '#dock',
    anno: [
      { box: '#dock-tabs [data-tab=info]', n: 1, at: 'b', out: true, pad: -1, r: 9 },
      { box: ['#info-pane [data-f=min]', '#info-pane [data-f=count]'], n: 2, at: 'r', inset: true, pad: 3, r: 9 },
      { box: '#info-pane [data-f=system]', n: 3, at: 'r', inset: true, pad: 2, r: 9 },
      { box: '#info-pane [data-f=docs]', n: 4, at: 'r', inset: true, pad: 2, r: 9 },
      { box: '#info-pane [data-f=note]', n: 5, at: 'r', inset: true, pad: 2, r: 9 },
      { box: { sel: '#info-pane button', text: '工程一覧表を表示' }, n: 6, at: 'r', inset: true, pad: 1, r: 9 },
    ],
  });
  await dock(''); await ev(() => { ui.sheetH = 330; sheetOpen('steps'); }); await wait(300);
  await pane('file'); await click({ sel: '#sheet tbody tr:nth-child(5) [data-f=min]' }); await wait(300); await quiet();
  await shot('m15_sheet', {
    anno: [
      { box: { sel: '#grp-docs button', text: '工程一覧表' }, n: 1, at: 'r', out: true, pad: 2, r: 11 },
      { box: '#sheet-body table', n: 2, at: 'tl', inset: true, pad: -2, r: 11, bdx: 4, bdy: 44 },
      { box: '#sheet tbody tr.cur', n: 3, at: 'r', inset: true, pad: 0, r: 11 },
      { box: { sel: '#sheet-head button', text: 'Excel 出力' }, n: 4, at: 't', out: true, pad: 1, r: 11 },
      { badge: 5, at: { sel: '#sheet-grip', at: 't', dx: 235, dy: -13 }, r: 11, label: 'ここをドラッグ' },
    ],
  });
}
async function captureManualDoc() {
  await open('swimlane', { size: [VW, 860] }); await samplePurchase();
  await pane('file'); await click({ sel: '#grp-docs button', text: '業務手順書作成' }); await wait(500); await park(); await ev(() => document.activeElement.blur()); await wait(200);
  const M = '#manual-modal ';
  await shot('m15_manual', {
    clip: { sel: M + '.dlg-box' }, pad: 6,
    anno: [
      { box: M + 'select', n: 1, at: 'r', out: true, pad: 1, r: 11 },
      { box: [M + '[data-k=item-lane]', { sel: M + '.mn-side label', i: 4 }], n: 2, at: 'r', out: true, pad: 3, r: 11 },
      { box: M + '.two', n: 3, at: 'r', out: true, pad: 1, r: 11 },
      { box: M + '[data-k=ai]', n: 4, at: 'r', out: true, pad: 1, r: 11 },
      { box: M + '.mn-view', n: 5, at: 'tr', inset: true, pad: -3, r: 11 },
      { box: [M + '.dlg-foot [data-b="Word で保存"]', M + '.dlg-foot [data-b="印刷"]'], n: 6, at: 'l', out: true, pad: 2, r: 11 },
      { box: M + '.dlg-foot .pnote', n: 7, at: 'r', out: true, pad: 4, r: 11 },
    ],
  });
  await click(M + '[data-k=figfalse]'); await wait(300);
  const cell = async (name) => M + '[data-k="' + await idOf(name) + ':work"]';
  const put = async (name, text) => { await click(await cell(name)); await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control'); await page.keyboard.type(text); await wait(100); };
  await put('申請登録', '申請書の内容を購買管理システムに登録する。');
  await put('発注', '登録済みの取引先に発注する。要確認：発注書の送付方法');
  await put('決裁', '申請内容と予算を確認し、決裁する。');
  await park(); await wait(300);
  await shot('m15_manual_table', {
    clip: { sel: M + '.mn-view' }, pad: 0,
    anno: [
      { box: M + 'h1', n: 1, at: 'r', out: true, pad: 4, r: 11 },
      { box: await cell('決裁'), n: 2, at: 't', out: true, pad: 3, r: 11 },
      { box: { sel: M + 'tbody mark', i: 0 }, n: 3, at: 'r', out: true, pad: 2, r: 11 },
    ],
  });
}
async function captureShow() {
  await open('swimlane', { size: [NW, 700] }); await samplePurchase();
  await ev(() => { document.getElementById('canvas-wrap').scrollTop = 420; }); await wait(200);
  await click({ node: '発注' }); await pickMenu('#btn-out', '#menu-out', '発表表示'); await wait(900);
  await page.mouse.move(800, 500); await wait(300);
  await shot('m15_show', {
    anno: [
      { box: '#show-card', n: 1, at: 'r', out: true, pad: 3 },
      { box: { sel: '#show-bar [data-k=prev]' }, n: 2, at: 't', out: true, pad: 2, r: 11 },
      { box: '#show-bar .dots', n: 3, at: 't', out: true, pad: 2, r: 11 },
      { box: { sel: '#show-bar [data-k=next]' }, n: 4, at: 't', out: true, pad: 2, r: 11 },
      { box: { sel: '#show-bar [data-k=end]' }, n: 5, at: 'r', out: true, pad: 2, r: 11 },
    ],
  });
  await page.keyboard.press('Escape'); await wait(400);
}
async function captureRoute() {
  await open('flowchart', { size: [VW, 800] });
  await ev(() => {
    S.gridOn = false; updateGridBtn(); const id = {};
    [['a', 'terminal', '受付', 240, 40], ['b', 'rect', '内容確認', 240, 130], ['c', 'diamond', '回答実績あり', 240, 230], ['d', 'rect', '担当部署へ照会', 540, 230], ['e', 'rect', '回答案の作成', 540, 340],
      ['f', 'diamond', '内容承認', 540, 450], ['g', 'rect', '回答文の送付', 240, 450], ['h', 'sys_input', '対応記録の登録', 240, 550], ['i', 'terminal', '完了', 240, 640]]
      .forEach(([k, type, text, x, y]) => { id[k] = addNode(type, x, y, { text }).id; });
    [['a', 'b'], ['b', 'c'], ['c', 'd', 'いいえ'], ['c', 'g', 'はい'], ['d', 'e'], ['e', 'f'], ['f', 'g', '承認'], ['f', 'e', '差戻し'], ['g', 'h'], ['h', 'i']]
      .forEach(([a, b, t]) => { const e = addEdge(id[a], id[b]); if (t) S.edges.find(x => x.id === e).label = t; });
    const nm = document.getElementById('diagram-name'); nm.value = '問い合わせ対応フロー'; onDiagramNameInput(nm.value);
    S.sel = []; clearPal(); snap(); render(); markSaved();
  });
  await pane('route'); await wait(200);
  await click({ sel: '#pane-route .rt', i: 1 }); await wait(300); await quiet();
  await shot('m15_route', {
    clip: ['#side-nav', '#sidebar', { d: [120, 0, 620, 690] }], pad: 0, fmt: 'jpeg',
    anno: [
      { box: { sel: '#pane-route .rt', i: 1 }, n: 1, at: 'r', out: true, pad: 0, r: 11 },
      { badge: 2, at: { node: '担当部署へ照会', at: 'r', dx: 20 }, r: 11 },
      { box: { sel: '#pane-route .rt', i: 2 }, n: 3, at: 'r', out: true, pad: 0, r: 11 },
      { box: { sel: '#pane-route .fbtn', text: '画像を保存' }, n: 4, at: 'r', out: true, pad: 0, r: 11 },
    ],
  });
}

// ---------- 5.13 一覧編集 ----------
sections.orgsheet = async () => {
  await open('orgchart', { size: [NW, 800] });
  await ev(async () => {
    const r = await MDM.run('import.text', { format: 'csv-orgchart', force: true, text: '役職,氏名,上司\n社長,青木,\n総務部長,井上,青木\n営業部長,上田,青木\n総務課長,遠藤,井上\n経理課長,小川,井上\n営業一課長,加藤,上田\n営業二課長,木村,上田' });
    if (!r.ok) throw new Error(r.error);
    const nm = document.getElementById('diagram-name'); nm.value = '組織図'; onDiagramNameInput(nm.value); S.sel = []; render(); snap(); markSaved();
  });
  await wait(300); await pane('shape');
  await click('#btn-org-sheet'); await wait(400);
  await ev(() => fitView()); await wait(200);
  await click({ sel: '#sheet-body .org-t tbody tr:nth-child(4) [data-k^="name:"]' }); await wait(300); await quiet();
  await shot('m_org_sheet', {
    anno: [
      { box: '#btn-org-sheet', n: 1, at: 'r', out: true, pad: 1, r: 11 },
      { box: '#sheet-body .org-t', n: 2, at: 't', inset: true, pad: -2, r: 11, bdx: -110 },
      { box: '#sheet-body tr.cur', n: 3, at: 'l', out: true, pad: 0, r: 11 },
      { box: [{ sel: '#sheet-head button', text: '行を追加' }, { sel: '#sheet-head button', text: '行を削除' }], n: 4, at: 't', out: true, pad: 1, r: 11 },
      { box: [{ sel: '#sheet-head button', text: 'Excel から貼り付け' }, { sel: '#sheet-head button', text: 'CSV 出力' }], n: 5, at: 't', out: true, pad: 1, r: 11 },
      { box: '#sheet-body .org-cnt', n: 6, at: 't', out: true, pad: 2, r: 11, bdx: 40 },
    ],
  });
  await click({ sel: '#sheet-head button', text: 'Excel から貼り付け' }); await wait(300);
  const P = '#org-paste-modal ';
  await ev(([sel, t]) => { const a = document.querySelector(sel); a.value = t; a.dispatchEvent(new Event('input', { bubbles: true })); a.dispatchEvent(new Event('change', { bubbles: true })); a.blur(); },
    [P + 'textarea', '氏名\t役職\t上司\n遠藤\t総務部次長\t井上\n佐々木\t総務課長\t遠藤\n清水\t営業三課長\t上田']);
  await wait(400); await park();
  await shot('m_org_paste', { clip: P + '.fs-box, ' + P + '.dlg-box', pad: 8 });
};

// ---------- 6.11 日程自動調整とクリティカルパス、6.12 進捗確認と当初計画 ----------
async function makeGantt(name, rows, deps, end) {
  await ev(async ([name, rows, deps, end]) => {
    const run = async (n, a) => { const r = await MDM.run(n, a); if (!r.ok) throw new Error(n + ': ' + r.error); };
    S.nodes = []; S.edges = [];   // 新しい工程表に入っている作例のタスクを除く
    await run('gantt.set', { scale: 'day', startDate: '2026-12-01', endDate: end, header: { collapsed: true } });
    const props = ([, s, e, progress, a, b]) => Object.assign(e ? { startDate: s, endDate: e, progress: progress || 0 } : { date: s }, a ? { plan: b ? { start: a, end: b } : { start: a } } : {});
    await run('ops.apply', { ops: rows.map((r, i) => ({ op: 'node.add', ref: 'r' + i, type: r[2] ? 'gantt_task' : 'gantt_milestone', text: r[0], props: props(r) }))
      .concat(deps.map(([a, b]) => ({ op: 'edge.add', from: '@r' + a, to: '@r' + b, depType: 'FS' }))) });
    const nm = document.getElementById('diagram-name'); nm.value = name; onDiagramNameInput(nm.value);
    S.gantt.colWidth = 20; S.sel = []; render(); snap(); markSaved();
  }, [name, rows, deps, end]);
  await wait(300);
}
sections.progress = async () => {
  const setCheck = (id, v) => ev(([id, v]) => { const c = document.getElementById(id); if (c.checked !== v) c.click(); }, [id, v]);
  await open('gantt', { size: [NW, 700] }); await setToday('2026-12-02T10:00');
  await makeGantt('設備更新工程表', [['調査', '2026-12-01', '2026-12-04'], ['設計', '2026-12-07', '2026-12-11'], ['製作', '2026-12-14', '2026-12-18'], ['設置場所の整備', '2026-12-14', '2026-12-15'], ['設置', '2026-12-21', '2026-12-25'], ['運用開始', '2026-12-25']],
    [[0, 1], [1, 2], [1, 3], [2, 4], [3, 4], [4, 5]], '2027-01-15');
  // クリティカルパス
  await pane('gantt'); await setCheck('gantt-crit', true);
  await ev(() => { document.getElementById('gantt-crit').scrollIntoView({ block: 'center' }); }); await quiet();
  await shot('m_gantt_crit', { anno: [{ box: ['#gantt-crit', { sel: '#gantt-tools label', text: 'クリティカルパスを表示' }], n: 1, at: 'r', out: true, pad: 3, r: 11 }, { box: { node: '製作' }, n: 2, at: 't', out: true, pad: 8, r: 11 }, { box: '#gantt-key', n: 3, at: 'r', out: true, pad: 2, r: 11 }] });
  // 設計の終了日を 7 日延ばす
  await pane('shape');
  await click({ node: '設計' }); await wait(200);
  const d = await ev(() => ganttColW() * (new DOMMatrix(getComputedStyle(document.getElementById('diagram-svg')).transform).a || 1));
  const p0 = await pt({ node: '設計', at: 'r' });
  await page.mouse.move(p0[0], p0[1], { steps: 4 }); await page.mouse.down();
  await page.mouse.move(p0[0] + d * 3, p0[1], { steps: 6 }); await page.mouse.move(p0[0] + d * 7, p0[1], { steps: 6 }); await page.mouse.up(); await wait(400); await park(); await ev(() => hint('')); await wait(200);
  const M = '#gantt-move-modal ';
  await shot('m_gantt_move', {
    anno: [
      { box: { node: '設計' }, n: 1, at: 't', out: true, pad: 5, r: 11 },
      { box: { sel: '#g-mark .gm-old', i: 0 }, n: 2, at: 'l', out: true, pad: 3, r: 11 },
      { box: { node: '製作' }, n: 3, at: 'r', out: true, pad: 5, r: 11 },
      { box: [M + '.dlg-foot [data-b="移動"]', M + '.dlg-foot [data-b="移動しない"]'], n: 4, at: 'l', out: true, pad: 3, r: 11 },
    ],
  });
  await click(M + '.dlg-foot [data-b="移動"]'); await wait(300);
  // 進捗確認
  await open('gantt', { size: [NW, 800] }); await setToday('2026-12-23T10:00');
  await makeGantt('設備更新工程表', [['要件整理', '2026-12-01', '2026-12-11', 100, '2026-12-01', '2026-12-11'], ['業者選定', '2026-12-09', '2026-12-25', 60, '2026-12-09', '2026-12-18'], ['契約手続', '2026-12-28', '2027-01-06', 0, '2026-12-21', '2026-12-25'],
    ['機器設置', '2027-01-05', '2027-01-15', 0, '2027-01-05', '2027-01-15'], ['データ移行', '2027-01-12', '2027-01-22', 0, '2027-01-12', '2027-01-22'], ['操作研修', '2027-01-21', '2027-01-27', 0, '2027-01-21', '2027-01-27'], ['運用開始', '2027-02-01', null, 0, '2027-02-01']], [], '2027-02-05');
  await click({ sel: '#side-nav .nv[data-pane=progress]' }); await wait(400); await quiet();
  await shot('m_gantt_progress', {
    anno: [
      { box: '#pg-base', n: 1, at: 'l', out: true, pad: 2, r: 9 },
      { box: '.pg-two', n: 2, at: 'l', out: true, pad: 2, r: 9 },
      { box: { sel: '#pane-progress .pg-row', i: 0 }, n: 3, at: 'l', out: true, pad: 1, r: 9 },
      { box: { sel: '#pane-progress button', text: '現在の日程を当初計画に設定' }, n: 4, at: 'l', out: true, pad: 1, r: 9 },
      { box: { sel: '#g-mark .gm-late', i: 0 }, n: 5, at: 'r', out: true, pad: 4, r: 11 },
      { box: { sel: '#g-mark .gm-plan', i: 1 }, n: 6, at: 'l', out: true, pad: 3, r: 11 },
      { badge: 7, at: { sel: '.gm-now rect', at: 'r', dx: 15 }, r: 11 },
    ],
  });
};

// ---------- 7.14 対策一覧と工程表作成 ----------
sections.tasks = async () => {
  await open('mindmap', { size: [NW, 700] }); await setToday('2026-12-23T10:00');
  await ev(async () => {
    const r = await MDM.run('import.text', { format: 'outline-mindmap', force: true, text: '備品管理の見直し\n  在庫が分からない\n    台帳のシステム化\n    棚卸を年4回に変更\n  発注が遅い\n    電子決裁の導入\n  費用が増えた\n    購入窓口の一本化' });
    if (!r.ok) throw new Error(r.error);
    const T = { '台帳のシステム化': ['情報担当', '2027-03-31', 'high'], '棚卸を年4回に変更': ['総務課', '2027-01-29', 'mid'], '電子決裁の導入': ['情報担当', '2027-02-26', 'high'], '購入窓口の一本化': ['経理課', '', 'low'] };
    const q = await MDM.run('ops.apply', { ops: S.nodes.filter(n => T[n.text] && (n.type = 'mind_action')).map(n => ({ op: 'node.update', id: n.id, props: { task: Object.assign({ who: T[n.text][0], pri: T[n.text][2] }, T[n.text][1] ? { due: T[n.text][1] } : {}) } })) });
    if (!q.ok) throw new Error(q.error);
    const nm = document.getElementById('diagram-name'); nm.value = '備品管理の見直し'; onDiagramNameInput(nm.value);
    S.mindLayout = 'tree'; mindLayout(); S.sel = []; render(); snap(); markSaved();
  });
  await wait(300); await dock('task'); await ev(() => fitView()); await wait(300);
  await click({ sel: '#task-pane .mt-card', i: 0 }); await wait(300); await quiet();
  await shot('m_mind_tasks', {
    anno: [
      { box: '#dock-tabs [data-tab=task]', n: 1, at: 'l', out: true, pad: 0, r: 11 },
      { box: { sel: '#task-pane .mt-card', i: 0 }, n: 2, at: 'l', out: true, pad: 1, r: 11 },
      { box: { sel: '#task-pane .mt-row', i: 1 }, n: 3, at: 'l', out: true, pad: 1, r: 11 },
      { box: { sel: '.mt-foot button', text: '工程表を作成' }, n: 4, at: 'l', out: true, pad: 1, r: 11 },
      { box: { sel: '.mt-foot button', text: '対策一覧を Excel 出力' }, n: 5, at: 'l', out: true, pad: 1, r: 11 },
    ],
  });
  await click({ sel: '.mt-foot button', text: '工程表を作成' }); await wait(300);
  await ev(() => document.activeElement.blur()); await park(); await wait(150);
  await shot('m_mind_plan', { clip: '#mind-plan-modal > *', pad: 8 });
  await click({ sel: '#mind-plan-modal .dlg-foot button', text: '工程表を作成' }); await wait(600); await quiet();
  await shot('m_mind_plan_done', { clip: '#canvas-box', pad: 0, fmt: 'jpeg' });
};

// ---------- 第8章 AI機能（本物の Claude には送らず、決まった答えを返す代役で撮る）----------
// 利用者と同じ表示にするため、HTML ファイルを直接開く（file://）。API キーは形だけの値で、画面には伏せ字で表示される
const claudeStandIn = { replies: [], hold: null };
const sseBody = (text) => {
  const e1 = (o) => 'event: ' + o.type + '\ndata: ' + JSON.stringify(o) + '\n\n';
  let s = e1({ type: 'message_start', message: { usage: { input_tokens: 5120 } } });
  for (let i = 0; i < text.length; i += 60) s += e1({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(i, i + 60) } });
  return s + e1({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 640 } }) + e1({ type: 'message_stop' });
};
async function startClaudeStandIn() {
  if (B.kind !== 'puppeteer') throw new Error('AI機能の撮影は puppeteer で行ってください');
  await page.setRequestInterception(true);
  page.on('request', async (r) => {
    const u = r.url();
    if (/^(file|data|blob):/.test(u) || u.startsWith('http://localhost:')) return r.continue();
    if (!u.startsWith('https://api.anthropic.com/')) return r.abort();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': r.headers()['access-control-request-headers'] || '*' };
    if (r.method() === 'OPTIONS') return r.respond({ status: 200, headers: cors });
    if (claudeStandIn.hold) await claudeStandIn.hold;
    const a = claudeStandIn.replies.shift();
    if (!a) throw new Error('代役の答えがありません');
    r.respond({ status: 200, headers: cors, contentType: 'text/event-stream', body: sseBody(JSON.stringify(a)) }).catch(() => { });
  });
}
const claudeAnswer = (o) => claudeStandIn.replies.push(Object.assign({ kind: 'change', reply: '', items: [], learn: {}, commands: [] }, o));
const claudeIdle = async () => { await page.waitForFunction(() => !cl.busy, { timeout: 30000 }); await wait(300); };
async function typeAsk(text) { await page.click('#cl-input'); await page.keyboard.type(text); await wait(100); }
const idOf = (t) => ev((t) => window.__mnl.nodeOf(t).id, t);

sections.ai = async () => {
  await startClaudeStandIn();
  await B.setSize(VW, VH);
  await page.goto(require('url').pathToFileURL(path.join(__dirname, '..', '..', 'アプリケーション本体', 'MultipurposeDiagramMaker_v9.2.2.html')).href, { waitUntil: 'load', timeout: 90000 });
  await page.waitForSelector('#new-modal'); await installHelpers();
  await ev(() => { ui.mini = false; doSelectDiagramType('swimlane'); });
  await wait(250); await sampleApproval();
  await captureClaudeSetup();
  await captureClaudeOrder();
  await captureClaudeItems();
  await captureClaudeMemory();
  await captureClaudeCheck();
  await captureAiLink();
};
async function captureClaudeSetup() {
  await click('#btn-claude'); await wait(300);
  await shot('m14_key', {
    clip: ['#dock-tabs', '#cl-key'], pad: 0,
    anno: [{ box: '#cl-key-input', n: 1, at: 'l', out: true, pad: 0, r: 10 }, { box: '#cl-model', n: 2, at: 'l', out: true, pad: 0, r: 10 }, { box: { sel: '#cl-key button', text: '設定' }, n: 3, at: 'r', out: true, pad: 1, r: 10 }],
  });
  await page.click('#cl-key-input'); await page.keyboard.type('sk-ant-example-0000000000');
  await click({ sel: '#cl-key button', text: '設定' }); await wait(300);
  await ev(() => hint('')); await B.setSize(VW, 720); await park(); await wait(300);
  await shot('m14_panel', {
    clip: '#dock', pad: 0,
    anno: [
      { box: '#cl-log', n: 4, at: 'br', inset: true, pad: -3, r: 10 },
      { box: '#cl-new', n: 1, at: 'b', out: true, pad: 0, r: 10 }, { box: '#cl-membtn', n: 2, at: 'b', out: true, pad: 0, r: 10 }, { box: '#cl-keybtn', n: 3, at: 'b', out: true, pad: 0, r: 10 },
      { box: '#cl-input', n: 5, at: 'l', out: true, pad: 0, r: 10 },
      { box: ['#cl-drop', { sel: '#cl-form button', text: '添付資料を選択' }], n: 6, at: 'l', out: true, pad: 0, r: 10 },
      { box: '.cl-q', n: 7, at: 'b', out: true, pad: 1, r: 9 }, { box: '#cl-send', n: 8, at: 'b', out: true, pad: 1, r: 9 },
    ],
  });
}
// 指示を書く → 送る → 反映内容 → 1 行だけ取消
async function captureClaudeOrder() {
  const [cid, did] = [await idOf('内容を確認'), await idOf('承認する?')];
  const [e1, e2] = await ev(([c, d]) => [S.edges.find(e => e.from === c && e.to === d).id, S.edges.find(e => e.label === '差戻し').id], [cid, did]);
  await typeAsk('「内容を確認」の後に「見積書を照合」の工程を追加し、差戻しの線を点線にしてください');
  await shot('m14_ask_1', { clip: '#cl-form', pad: 0, anno: [{ box: '#cl-input', n: 1, at: 'tr', inset: true, pad: 0, r: 10 }, { box: '#cl-send', n: 2, at: 'b', out: true, pad: 1, r: 10 }] });
  claudeAnswer({
    reply: '「内容を確認」の後に「見積書を照合」を追加し、差戻しの線を点線にしました。',
    commands: [{ command: 'ops.apply', args: { ops: [
      { op: 'node.add', ref: 'n', type: 'rect', text: '見積書を照合', lane: 1 }, { op: 'edge.delete', id: e1 },
      { op: 'edge.add', from: cid, to: '@n' }, { op: 'edge.add', from: '@n', to: did }, { op: 'edge.update', id: e2, props: { dashed: true } }] } },
    { command: 'layout.auto', args: {} }],
  });
  await B.setSize(VW, 600); await wait(200);
  let release; claudeStandIn.hold = new Promise(r => { release = r; });
  await page.click('#cl-send'); await wait(1600);
  await shot('m14_ask_2', { clip: [{ sel: '#cl-log .cl-ask', i: 0 }, '#cl-form'], pad: 0, within: '#dock', anno: [{ box: '#cl-send', n: 3, at: 'l', out: true, pad: 1, r: 10 }] });
  await B.setSize(VW, VH);
  claudeStandIn.hold = null; release();
  await claudeIdle(); await park(); await ev(() => hint(''));
  await shot('m14_result', { anno: [{ box: { node: '見積書を照合' }, n: 1, at: 'r', out: true, pad: 8 }, { box: '.cl-diff', n: 2, at: 'l', out: true, pad: 4 }] });
  await B.setSize(VW, 1000); await wait(300);
  await shot('m14_diff', {
    clip: '.cl-ans', pad: 14, within: '#cl-log',
    anno: [{ box: { sel: '.cl-diff li', i: 0 }, n: 1, at: 'l', out: true, pad: 0, r: 9 }, { box: { sel: '.cl-diff .cl-x', i: 0 }, n: 2, at: 't', out: true, pad: 1, r: 9 }, { box: { sel: '.cl-acts button', text: 'すべて元に戻す' }, n: 3, at: 'r', out: true, pad: 1, r: 9 }],
  });
  const li = await ev(() => [...document.querySelectorAll('.cl-diff li')].findIndex(x => /点線/.test(x.textContent)));
  if (li < 0) throw new Error('反映内容に点線の変更がありません: ' + await ev(() => document.querySelector('.cl-diff').innerText));
  await click({ sel: '.cl-diff li:nth-child(' + (li + 1) + ') .cl-x' }); await wait(200); await park(); await ev(() => hint(''));
  await shot('m14_cancel', { clip: ['.cl-cap', '.cl-diff'], pad: 8, within: '#cl-log', anno: [{ box: '.cl-offt', n: 1, at: 't', out: true, pad: 2, r: 9 }] });
}
// 指示ごとの結果・質問だけ・添付資料
async function captureClaudeItems() {
  await ev(() => { cl.turns = []; clRender(); });
  claudeAnswer({
    reply: '3つの指示のうち、1つはすべて、1つは一部を反映しました。',
    items: [{ ask: '「受付・登録」を「受付と登録」に変更', result: 'done' }, { ask: '承認を2段階にする', result: 'partial', why: '2段階目の承認者が書かれていないため、工程だけを追加しました' }, { ask: '完成した図をメールで送る', result: 'no', why: 'メールの送信は、このアプリの機能にありません' }],
    commands: [{ command: 'ops.apply', args: { ops: [{ op: 'node.update', id: await idOf('受付・登録'), text: '受付と登録' }, { op: 'node.add', type: 'rect', text: '2段階目の承認', lane: 1 }] } }],
  });
  await typeAsk('「受付・登録」を「受付と登録」に変え、承認を2段階にして、完成した図をメールで送って'); await page.click('#cl-send'); await claudeIdle(); await park();
  await shot('m14_items', { clip: ['.cl-ans', '.cl-items'], pad: 10, within: '#cl-log' });
  await ev(() => { undo(); cl.turns = []; clRender(); markSaved(); });
  await B.setSize(VW, 640); await wait(200);
  claudeAnswer({ kind: 'answer', reply: '差戻しは「承認する?」から「申請書を作成」へ戻ります。申請者が申請書を直した後、もう一度「内容を確認」から進みます。' });
  await page.click('#cl-qonly'); await typeAsk('差戻しになった申請書は、どの工程に戻りますか'); await page.click('#cl-send'); await claudeIdle(); await park();
  await shot('m14_question', { clip: [{ sel: '.cl-ask' }, { sel: '.cl-ans' }, '#cl-form'], pad: 0, within: '#dock', anno: [{ box: '.cl-q', n: 1, at: 'b', out: true, pad: 1, r: 10 }] });
  await page.click('#cl-qonly');
  await ev(() => { cl.turns = []; clRender(); clAddFiles([new File(['備品購入の手順\n1. 申請者が購入申請書を作成する\n2. 上長が承認する'], '備品購入の手順書.txt', { type: 'text/plain' })]); });
  await wait(300); await typeAsk('添付した手順書から、スイムレーン図を作成してください');
  await shot('m14_attach', { clip: '#cl-form', pad: 0, anno: [{ box: '.cl-chip', n: 1, at: 'r', out: true, pad: 1, r: 10 }] });
  await ev(() => { cl.atts = []; document.getElementById('cl-input').value = ''; clRenderForm(); });
}
// Claudeメモリ・名寄せ辞書・指示からの自動登録
async function captureClaudeMemory() {
  claudeAnswer({ reply: '承認の後に記録の工程を置く決まりと、呼び方を覚えました。', learn: { rules: [{ text: '承認の後に必ず記録の工程を置く', scope: 'all', quote: '承認の後に必ず記録の工程を置いてください' }], words: [{ wrong: '取引先', right: '得意先', quote: '「取引先」ではなく「得意先」' }] } });
  await typeAsk('今後は、承認の後に必ず記録の工程を置いてください。「取引先」ではなく「得意先」と呼びます'); await page.click('#cl-send'); await claudeIdle(); await park();
  const n = await ev(() => document.querySelectorAll('.cl-learn').length);
  if (n !== 2) throw new Error('自動登録の表示が 2 件ではありません: ' + n);
  await B.setSize(VW, 1000); await wait(200);
  await shot('m14_learn', { clip: ['.cl-ask', '.cl-ans'], pad: 10, within: '#cl-log', anno: [{ box: { sel: '.cl-learn .cl-acts', i: 0 }, n: 1, at: 'r', out: true, pad: 2, r: 9 }, { box: { sel: '.cl-learn .cl-acts', i: 1 }, n: 2, at: 'r', out: true, pad: 2, r: 9 }] });
  await click({ sel: '.cl-learn button', text: '登録', i: 0 }); await wait(300);
  await click('#cl-membtn'); await wait(300);
  await page.click('#cl-mem textarea'); await page.keyboard.type('工程の名前は「〜を〜する」の形にする');
  await ev(() => { document.querySelector('#cl-mem select').value = 'swimlane'; });
  await click({ sel: '#cl-mem .cl-memf button', i: 0 }); await wait(300);
  await ev(() => { document.activeElement.blur(); hint(''); }); await park();
  await shot('m14_memory', {
    clip: ['#cl-mem > :first-child', '#cl-mem > :last-child'], pad: 26,
    anno: [
      { box: { sel: '#cl-mem .cl-memr', i: 0 }, n: 1, at: 'l', out: true, pad: 0, r: 9 }, { box: { sel: '#cl-mem .cl-memf', i: 0 }, n: 2, at: 'l', out: true, pad: 0, r: 9 },
      { box: { sel: '#cl-mem .cl-memr', i: 2 }, n: 3, at: 'l', out: true, pad: 0, r: 9 }, { box: { sel: '#cl-mem .cl-memf', i: 1 }, n: 4, at: 'l', out: true, pad: 0, r: 9 },
      { box: { sel: '#cl-mem .cl-acts' }, n: 5, at: 'l', out: true, pad: 0, r: 9 },
    ],
  });
  await click('#cl-membtn'); await wait(200);
}
async function captureClaudeCheck() {
  await B.setSize(VW, 640);
  await dock(''); await pane('check');
  claudeStandIn.replies.push({ findings: [{ id: await idOf('承認する?'), kind: '分岐', message: '差戻しの条件が書かれていません。どの場合に差し戻すかを確認してください' }, { id: await idOf('終了'), kind: '流れ', message: '登録の後に、申請者へ結果を知らせる工程があるかを確認してください' }] });
  await click('#btn-check-ai'); await wait(300); await claudeIdle(); await park(); await ev(() => hint(''));
  await shot('m14_check', {
    clip: ['#side-head', '#sidebar .npane[data-pane=check] .pnote'], pad: 4, within: '#sidebar', anno: [
      { box: [{ sel: '#check-list .ck', i: 0 }, { sel: '#check-list .ck', i: 1 }], n: 1, at: 'tr', inset: true, pad: 1, r: 10, bdy: -16 },
      { box: '#btn-check-ai', n: 2, at: 'r', inset: true, pad: 0, r: 10 }, { box: '#btn-check-ask', n: 3, at: 'b', out: true, pad: 0, r: 9 }],
  });
}
async function captureAiLink() {
  await pane('file');
  await shot('m14_link_btn', { clip: '#grp-ai', pad: 6, within: '#sidebar', anno: [{ box: '#btn-ai-link', n: 1, at: 'r', inset: true, pad: 1, r: 10 }] });
  await click('#btn-ai-link'); await wait(300);
  await page.keyboard.type('ABCD-2345'); await wait(150);
  await shot('m14_link_code', { clip: '#ai-code-modal .fs-box', pad: 10 });
  await page.keyboard.press('Escape'); await wait(150);
  // 接続中の見た目（MCP サーバーは動かさず、ボタンの表示だけを接続中にする）
  await ev(() => mdmLiveUi('on')); await park();
  await shot('m14_link_on', { clip: '#btn-ai-link', pad: 6, within: '#sidebar' });
  await ev(() => mdmLiveUi('off'));
}

// ============================================================
//  実行
// ============================================================
(async () => {
  B = await launch();
  page = B.page;
  page.on('dialog', d => d.accept().catch(() => { }));
  // 画面の開き方（サイドバーと右側の欄の表示）はブラウザに記憶される＝毎回、最初の表示から始める
  const forget = () => { try { localStorage.removeItem('mdm-ui'); } catch (e) { } };
  await (page.evaluateOnNewDocument ? page.evaluateOnNewDocument(forget) : page.addInitScript(forget));
  page.on('pageerror', e => console.log('  [pageerror] ' + e.message));
  const only = process.argv.slice(2);
  const names = Object.keys(sections).filter(k => !only.length || only.includes(k));
  console.log('browser: ' + B.kind + ' / sections: ' + names.join(' '));
  let failed = false;
  for (const k of names) {
    console.log('[' + k + ']');
    try { await sections[k](); } catch (e) { failed = true; console.error('  ✗ ' + k + ': ' + e.message); }
  }
  const mf = path.join(outDir, '_manifest.json');
  let prev = {};   // 章を絞って撮ったときだけ既存の一覧に足す（全部撮ったときは作り直す＝消えた画像を一覧に残さない）
  if (only.length) { try { prev = JSON.parse(fs.readFileSync(mf, 'utf8')); } catch (e) { } }
  fs.writeFileSync(mf, JSON.stringify(Object.assign(prev, manifest), null, 1));
  await B.close();
  if (failed) { console.error('一部の撮影に失敗しました'); process.exit(1); }
  console.log('All screenshots captured successfully.');
})();
