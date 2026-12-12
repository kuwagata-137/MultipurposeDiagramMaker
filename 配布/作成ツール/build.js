// 配布用のファイルを作る（v9.0.0 から）。もとは アプリケーション本体/diagram_v*.html の 1 本だけで、ここで中身は変えない。
//   node 配布/作成ツール/build.js          → 配布/出力/Claude版/index.html・配布/出力/html版/（index.html ほか）
//   node 配布/作成ツール/build.js --icons  → 配布/html版/ のアイコンも作り直す（アプリの mdmIcon から。puppeteer が要る）
//   Claude版 … Claude のアーティファクトとして公開する 1 ファイル
//   html版   … https で配る一式（GitHub Pages など）。Edge・Chrome で「アプリとしてインストール」できる
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..', '..'), OUT = path.join(ROOT, '配布', '出力'), WEB = path.join(ROOT, '配布', 'html版');

function source() {
  const dir = path.join(ROOT, 'アプリケーション本体');
  const ver = f => f.match(/\d+/g).map(Number);
  const list = fs.readdirSync(dir).filter(f => /^diagram_v\d+(\.\d+)+\.html$/.test(f)).sort((a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (y[i] || 0) - (x[i] || 0); return 0; });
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
  a = a.replace(/^<(meta|style|script|div|input|textarea)(?=[\s>])/gm, '<$1 data-mdm="app"');
  b = b.replace('\n<script>\n', '\n<script data-mdm="app">\n');
  // Claude の「共有」のボタンを見出しバーの中に置く（枠の上の列は出さない宣言＝ui の claims:"all"）。出せない画面では自動で隠れる
  const share = '    <button id="btn-install"';
  if (a.split(share).length !== 2) throw new Error('見出しバーの「アプリとしてインストール」が見つかりません');
  a = a.replace(share, '    <claude-share data-mdm="host" style="--claude-color:#e2e8f0;--claude-background:#1e293b;--claude-radius:6px;--claude-height:26px"></claude-share>\n' + share);
  return insertAfterTitle(a + b,
    '<meta data-mdm="host" name="claude:search" content="' + SEARCH + '">\n' +
    '<script data-mdm="host" type="application/json" id="claude-artifacts-manifest">{"permissions":["full-access"]}</script>');
}

// html版は、通信できる相手をページ自身にも守らせる（API キーを扱うため）
const CSP = ["default-src 'none'", "script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com blob:", "style-src 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self' data:",
  "connect-src 'self' blob: data: https://api.anthropic.com https://cdnjs.cloudflare.com", "worker-src 'self' blob:", "manifest-src 'self'", "base-uri 'none'", "form-action 'none'"].join('; ');
function buildWeb(html) {
  const h = (tag, attrs) => '<' + tag + ' data-mdm="host" ' + attrs + '>';
  return insertAfterTitle(html, [
    h('meta', 'http-equiv="Content-Security-Policy" content="' + CSP + '"'),
    h('meta', 'name="description" content="スイムレーン図・フローチャート・ガント工程表・マインドマップなどの業務図を、ブラウザだけで作れる無料のエディター。"'),
    h('meta', 'name="theme-color" content="#0f172a"'),
    h('link', 'rel="manifest" href="manifest.webmanifest"'),
    h('link', 'rel="icon" href="icon-192.png" type="image/png"'),
    h('link', 'rel="apple-touch-icon" href="icon-192.png"'),
    '<script data-mdm="host">window.MDM_HOST=\'web\';if(\'serviceWorker\' in navigator)addEventListener(\'load\',function(){navigator.serviceWorker.register(\'sw.js\').catch(function(){})});</script>',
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
