// 配布用のファイルを作る（v9.0.0 から）。もとは アプリケーション本体/MultipurposeDiagramMaker_v*.html の 1 本だけで、ここで中身は変えない。
//   node 配布/作成ツール/build.js          → 配布/出力/Claude版/index.html・配布/出力/html版/（index.html ほか）
//   node 配布/作成ツール/build.js --icons  → 配布/html版/ のアイコンも作り直す（アプリの mdmIcon から。puppeteer が要る）
//   Claude版 … Claude のアーティファクトとして公開する 1 ファイル
//   html版   … https で配る一式（GitHub Pages など）。Edge・Chrome で「アプリとしてインストール」できる
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..', '..'), OUT = path.join(ROOT, '配布', '出力'), WEB = path.join(ROOT, '配布', 'html版');

function source() {
  const dir = path.join(ROOT, 'アプリケーション本体');
  const ver = f => f.match(/_v([\d.]+)\.html$/)[1].split(".").map(Number);
  const list = fs.readdirSync(dir).filter(f => /^(MultipurposeDiagramMaker|diagram)_v\d+(\.\d+)+\.html$/.test(f)).sort((a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (y[i] || 0) - (x[i] || 0); return 0; });
  if (!list.length) throw new Error('アプリ本体が見つかりません');
  return { file: path.join(dir, list[0]), version: list[0].match(/v([\d.]+)\.html$/)[1] };
}
function insertAfterTitle(html, add) {
  const n = (html.match(/<title>[^<]*<\/title>/g) || []).length;
  const i = html.indexOf('</title>'), head = html.indexOf('</head>');
  if (!n || i < 0 || i > head) throw new Error('<title> が見つかりません');
  return html.slice(0, i + 8) + '\n' + add + html.slice(i + 8);
}

const SEARCH = 'スイムレーン図・フローチャート・BPMN・ER図・樹状図・ガント工程表・マインドマップなどの業務図を作るエディター。' +
  '図を変えたい内容を文章と添付資料で Claude に伝えると、図を作ったり直したりし、変えた所を一覧で見せて元にも戻せる。' +
  '作った図は HTML・PNG・PDF・Excel に書き出せる。デスクトップアプリとしてもインストールできる。';

function buildClaude(html, version) {
  // アプリが最初から持っている要素に印を付ける＝保存するとき、Claude の枠があとから足した要素と見分ける（アプリの hostPageHtml）
  const main = html.lastIndexOf('\n<script>\n');
  if (main < 0) throw new Error('本体の <script> が見つかりません');
  let a = html.slice(0, main), b = html.slice(main);
  a = a.replace(/^<(meta|style|script|svg|div|input|textarea)(?=[\s>])/gm, '<$1 data-mdm="app"');
  b = b.replace('\n<script>\n', '\n<script data-mdm="app">\n');
  // Claude の「共有」のボタンを「ファイル」の欄に置く（枠の上の列は出さない宣言＝ui の claims:"all"）。出せない画面では自動で隠れる
  const share = '      <div class="gset-body" id="grp-install">';
  if (a.split(share).length !== 2) throw new Error('「ファイル」の欄の「アプリとしてインストール」が見つかりません');
  a = a.replace(share, '      <claude-share data-mdm="host" style="margin:9px 12px 0;--claude-color:#1e293b;--claude-background:#f9fafb;--claude-radius:6px;--claude-height:28px"></claude-share>\n' + share);
  return insertAfterTitle(a + b,
    '<meta data-mdm="host" name="claude:search" content="' + SEARCH + '">\n' +
    '<script data-mdm="host" type="application/json" id="claude-artifacts-manifest">{"permissions":["full-access"]}</script>');
}

// html版は、動かしてよい処理と通信できる相手をページ自身にも守らせる（API キーを扱うため）。
//   処理は「アプリに最初から書いてあるもの」だけ（1 つずつハッシュで指定）＝図に仕込まれた処理は、画面に入り込んでも動かない。
//   そのため、アプリの onclick="…" などには変わる値を埋め込まない（埋め込むと、ここで止まる）。値は data-… から読む。
//   PDF はそのまま API に送るので、cdnjs（pdf.js）は要らない＝許可しない
const sha = s => "'sha256-" + crypto.createHash('sha256').update(s, 'utf8').digest('base64') + "'";
function scriptSrc(html) {
  const set = new Set();
  const blocks = [...html.matchAll(/^<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gm)].map(m => m[1]);
  blocks.forEach(b => set.add(sha(b)));
  const pr = /const PRINT_SCRIPT='([^'\\]+)';/.exec(html);
  if (!pr) throw new Error('印刷の窓の処理（PRINT_SCRIPT）が見つかりません');
  set.add(sha(pr[1]));   // 印刷の窓は、開いた画面の CSP を引き継ぐ
  const lib = html.indexOf('<script id="exceljs-lib">'), libEnd = html.indexOf('</script>', lib);
  const own = html.slice(0, lib) + html.slice(libEnd);
  for (const m of own.matchAll(/[\s"](on[a-z]+)="([^"]*)"/g)) {
    if (/\$\{|\\|&/.test(m[2])) throw new Error('画面の処理に変わる値が埋め込まれています（data-… から読む形に直す）: ' + m[0].slice(0, 120));
    set.add(sha(m[2]));
  }
  const setOn = [...own.matchAll(/setAttribute\('on[a-z]+',('[^'\\]*'\))?/g)];
  setOn.forEach(m => { if (!m[1]) throw new Error('画面の処理に変わる値が埋め込まれています: ' + own.slice(m.index, m.index + 100)); set.add(sha(m[1].slice(1, -2))); });
  return "script-src 'self' 'unsafe-hashes' " + [...set].join(' ');
}
const csp = html => ["default-src 'none'", scriptSrc(html), "style-src 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self' data:",
  "connect-src 'self' blob: data: https://api.anthropic.com", "worker-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'none'"].join('; ');
function buildWeb(html) {
  const boot = "window.MDM_HOST='web';if('serviceWorker' in navigator)addEventListener('load',function(){navigator.serviceWorker.register('sw.js').catch(function(){})});";
  html = html.replace(/\n$/, '') + '\n';
  const h = (tag, attrs) => '<' + tag + ' data-mdm="host" ' + attrs + '>';
  return insertAfterTitle(html, [
    h('meta', 'http-equiv="Content-Security-Policy" content="' + csp(html + '\n<script data-mdm="host">' + boot + '</script>\n') + '"'),
    h('meta', 'name="description" content="スイムレーン図・フローチャート・ガント工程表・マインドマップなどの業務図を、ブラウザだけで作れる無料のエディター。"'),
    h('meta', 'name="theme-color" content="#0f172a"'),
    h('link', 'rel="manifest" href="manifest.webmanifest"'),
    h('link', 'rel="icon" href="icon-192.png" type="image/png"'),
    h('link', 'rel="apple-touch-icon" href="icon-192.png"'),
    '<script data-mdm="host">' + boot + '</script>',
  ].join('\n'));
}

async function icons(file) {
  const puppeteer = require('puppeteer');
  const br = await puppeteer.launch({ headless: true });
  try {
    const pg = await br.newPage(); await pg.goto('file:///' + file.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/').replace('%3A', ':'));
    for (const px of [192, 512]) fs.writeFileSync(path.join(WEB, 'icon-' + px + '.png'), Buffer.from((await pg.evaluate(p => mdmIcon(p), px)).split(',')[1], 'base64'));
  } finally { await br.close(); }
}

async function build() {
  const src = source(), html = fs.readFileSync(src.file, 'utf8').replace(/\r\n/g, '\n');   // Windows で取り出すと CRLF になる
  if (process.argv.includes('--icons')) await icons(src.file);
  const cdir = path.join(OUT, 'Claude版'), wdir = path.join(OUT, 'html版');
  for (const d of [cdir, wdir]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(cdir, 'index.html'), buildClaude(html, src.version));
  const web = buildWeb(html); fs.writeFileSync(path.join(wdir, 'index.html'), web);
  const hash = crypto.createHash('sha256').update(web).digest('hex').slice(0, 12);
  for (const f of fs.readdirSync(WEB)) {
    if (f === 'sw.js') fs.writeFileSync(path.join(wdir, f), fs.readFileSync(path.join(WEB, f), 'utf8').replace('__CACHE__', 'mdm-' + src.version + '-' + hash));
    else fs.copyFileSync(path.join(WEB, f), path.join(wdir, f));
  }
  fs.copyFileSync(path.join(ROOT, 'THIRD_PARTY_NOTICES.md'), path.join(wdir, 'THIRD_PARTY_NOTICES.md'));
  console.log('v' + src.version + ' から作りました: ' + path.relative(ROOT, cdir) + '・' + path.relative(ROOT, wdir));
}
module.exports = { build, OUT };
if (require.main === module) build().catch(e => { console.error(e); process.exit(1); });
