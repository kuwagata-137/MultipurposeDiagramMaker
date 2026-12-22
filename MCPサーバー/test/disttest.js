// 配布用の 2 つ（Claude版・html版）の自動テスト。Claude の仕組み（downloads・desktop）は代役で確かめる。
//   実行: リポジトリのルートで node MCPサーバー/test/disttest.js（先に配布用のファイルを作り直す。画像も残すなら SHOT=<フォルダ>）
'use strict';
const path = require('path'), fs = require('fs'), os = require('os'), http = require('http');
const { pathToFileURL } = require('url');
const puppeteer = require('puppeteer');
const { build, OUT } = require('../../配布/作成ツール/build.js');
const { appPath } = require('../lib/app');
const SHOT = process.env.SHOT || '';
let pass = 0, failN = 0;
const check = (n, c, d) => { if (c) { pass++; console.log('  ok  ' + n); } else { failN++; console.log('  NG  ' + n + (d !== undefined ? '  → ' + String(typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 600) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ページの中に置く Claude の代役。mode: 'app'（インストールした窓）・'panel'（Claude の中の画面）・'none'（サインインなし）
function fakeClaude(mode, perm) {
  const FS = window.__fs = { 'C:\\Users\\t': null, 'C:\\Users\\t\\OneDrive': null, 'C:\\Users\\t\\OneDrive\\デスクトップ': null, 'C:\\Users\\t\\Downloads': null, 'C:\\Users\\t\\Temp': null, 'C:\\Users\\t\\OneDrive\\デスクトップ\\図': null, 'C:\\Users\\t\\OneDrive\\デスクトップ\\メモ.txt': 'x' };
  window.__saved = []; window.__opened = []; window.__icon = ''; window.__asked = 0; window.__install = 'available'; window.__decline = false;
  const err = (c, m) => Object.assign(new Error(c + ': ' + m), {});
  const fsApi = {
    readdir: async p => { if (FS[p] !== null) throw err('ENOENT', p); return Object.keys(FS).filter(k => k !== p && k.slice(0, k.lastIndexOf('\\')) === p).map(k => ({ name: k.slice(k.lastIndexOf('\\') + 1), isFile: FS[k] !== null, isDirectory: FS[k] === null, isSymbolicLink: false })); },
    exists: async p => p in FS, stat: async () => ({ mtimeMs: 1.79e12, size: 1 }),
    readFile: async p => { if (!(p in FS)) throw err('ENOENT', p); return FS[p]; },
    writeFile: async (p, d) => { if (window.__busy) throw err('EBUSY', p); FS[p] = typeof d === 'string' ? d : d.slice(); },
  };
  const desktop = mode === 'app' ? {
    install: { state: async () => 'installed' }, app: { dock: { setIcon: async u => { window.__icon = u; return { written: true }; } } }, fs: fsApi,
    permissions: { state: async () => perm === 'ask' && !window.__asked ? 'prompt' : (perm === 'no' ? 'denied' : 'granted'), request: async () => { window.__asked++; return { 'full-access': 'granted' }; } },
    os: { info: async () => ({ platform: 'win32', homedir: 'C:\\Users\\t', tmpdir: 'C:\\Users\\t\\Temp' }) }, shell: { openPath: async p => { window.__opened.push(p); } },
  } : { install: { state: async () => window.__install, request: async () => 'installed', open: async () => 'opened' } };
  const downloads = { save: async o => { if (window.__decline) throw { code: 'declined', message: '' }; window.__saved.push({ name: o.filename, text: typeof o.data === 'string' ? o.data : await o.data.text(), size: o.data.size || o.data.length }); return { status: 'saved' }; } };
  window.claude = { use: async n => mode === 'none' ? null : n === 'desktop' ? desktop : n === 'downloads' ? downloads : null };
  // Claude の枠のまね: 塞がれている機能・枠があとから足す要素
  window.open = () => null; window.print = () => { throw new Error('blocked'); };
  window.showSaveFilePicker = window.showOpenFilePicker = async () => { throw new DOMException('x', 'SecurityError'); };
  document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('script'); s.textContent = '/*PLATFORM*/'; document.head.prepend(s); const d = document.createElement('div'); d.id = 'claude-frame-x'; d.textContent = 'PLATFORM'; document.body.append(d); document.documentElement.setAttribute('data-theme', 'dark'); });
}

(async () => {
  await build();
  const cfile = path.join(OUT, 'Claude版', 'index.html'), wdir = path.join(OUT, 'html版');
  const br = await puppeteer.launch({ headless: true, args: ['--proxy-server=direct://', '--proxy-bypass-list=*', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost'] });
  const errs = [];
  const open = async (url, before, ...args) => {
    const p = await (await br.createBrowserContext()).newPage(); await p.setViewport({ width: 1440, height: 900 });
    p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); p.net = []; p.on('request', r => { if (!/^(data|blob|file):/.test(r.url())) p.net.push(r.url()); });
    if (before) await p.evaluateOnNewDocument(before, ...args);
    await p.goto(url, { waitUntil: 'load', timeout: 90000 }); await p.waitForFunction(() => window.MDM); await sleep(80); return p;
  };
  const shot = async (p, n) => { if (SHOT) await p.screenshot({ path: path.join(SHOT, n + '.png') }); };
  const draw = p => p.evaluate(async () => { doSelectDiagramType('swimlane'); await MDM.run('doc.new', { type: 'swimlane', name: '受注の流れ', force: true }); await MDM.run('ops.apply', { ops: [{ op: 'node.add', ref: 'a', type: 'rect', text: '受注する', lane: 0 }, { op: 'node.add', ref: 'b', type: 'rect', text: '出荷する', lane: 1 }, { op: 'edge.add', from: '@a', to: '@b' }] }); return isDirty(); });
  const btn = async (p, sel, t) => { const h = await p.evaluateHandle((s, t) => [...document.querySelectorAll(s)].find(x => x.offsetParent && x.textContent.includes(t)), sel, t); await h.click(); await sleep(120); };
  const curl = pathToFileURL(cfile).href;

  console.log('■ Claude版のファイル');
  const raw = fs.readFileSync(cfile, 'utf8');
  check('claude:search は <title> のすぐ後ろ・600 字未満', /<\/title>\n<meta data-mdm="host" name="claude:search" content="[^"]{30,599}">/.test(raw));
  check('使う権限は full-access だけ', /id="claude-artifacts-manifest">\{"permissions":\["full-access"\]\}</.test(raw));
  let p = await open(curl, fakeClaude, 'panel');
  const un = await (async () => { const q = await (await br.createBrowserContext()).newPage(); await q.setJavaScriptEnabled(false); await q.goto(curl); const r = await q.evaluate(() => [...document.head.children, ...document.body.children].filter(e => !e.hasAttribute('data-mdm') && e.tagName !== 'TITLE').map(e => e.outerHTML.slice(0, 80))); await q.close(); return r; })();
  check('もとからある要素すべてに印が付いている', !un.length, un);

  console.log('■ Claude の中の画面（インストール前）');
  await p.evaluate(() => uiPane('file', true)); check('「AI連携」は出さない', await p.$eval('#grp-ai', e => e.offsetParent === null));
  await p.evaluate(() => uiPane('file', true)); check('「アプリとしてインストール」が出る', await p.$eval('#btn-install', e => e.offsetParent !== null && e.textContent.includes('アプリとしてインストール')));
  await shot(p, 'd01_panel');
  check('図を作る', await draw(p));
  await p.keyboard.down('Control'); await p.keyboard.press('s'); await p.keyboard.up('Control'); await sleep(300);
  let sv = await p.evaluate(() => window.__saved);
  check('Ctrl+S＝ファイルとして保存（ダウンロード）・保存済みになる', sv.length === 1 && sv[0].name === '受注の流れ.html' && await p.evaluate(() => !isDirty()), sv.map(x => x.name));
  const sh = sv[0].text;
  check('保存した図に Claude の枠の要素・配布用の印が残らない', !/PLATFORM|data-mdm=|<claude-share|claude-artifacts-manifest"|claude-frame-x"|data-host=|data-theme/.test(sh.replace(/<script>[\s\S]*?<\/script>/g, '')), (sh.replace(/<script>[\s\S]*?<\/script>/g, '').match(/.{40}(PLATFORM|data-mdm=|claude-artifacts-manifest"|data-host=|data-theme).{40}/) || [])[0]);
  const sf = path.join(os.tmpdir(), 'mdm-dist-' + process.pid + '.html'); fs.writeFileSync(sf, sh);
  const pf = await open(pathToFileURL(sf).href);
  check('保存した図はふつうの HTML として開ける（同じ中身・AI連携も出る）', await pf.evaluate(() => { uiPane('file', true); return true; }) && await pf.evaluate(() => HOST === 'file' && S.nodes.length === 2 && S.edges.length === 1 && document.getElementById('grp-ai').offsetParent !== null && document.getElementById('btn-install').offsetParent === null && !document.querySelector('[data-mdm]')));
  const norm = h => h.replace(/<script id="swimlane-state">[\s\S]*?<\/script>\n?/, '');
  const base = await (async () => { const q = await open(pathToFileURL(appPath()).href); await draw(q); return q.evaluate(() => [...document.head.children, ...document.body.children].map(e => e.tagName + '#' + e.id).join()); })();
  const got = await pf.evaluate(() => [...document.head.children, ...document.body.children].map(e => e.tagName + '#' + e.id).join());
  check('保存した図の骨組みは、もとのアプリと同じ', got.replace('SCRIPT#swimlane-state,', '') === base, [got, base]);
  await pf.close(); fs.rmSync(sf, { force: true });
  await p.evaluate(() => { window.__decline = true; S.nodes[0].text = '変えた'; render(); snap(); }); await p.evaluate(() => overwriteSave());
  check('保存を断ったら未保存のまま・失敗とは出さない', await p.evaluate(() => isDirty() && /中止/.test(document.getElementById('hint').textContent)));
  await p.evaluate(() => { window.__decline = false; window.__saved = []; }); await p.evaluate(() => expPNG()); await sleep(1500);
  check('PNG の書き出し', await p.evaluate(() => window.__saved.length === 1 && /\.png$/.test(window.__saved[0].name) && window.__saved[0].size > 3000), await p.evaluate(() => window.__saved.map(x => x.name)));
  await p.evaluate(() => { window.__saved = []; }); await p.evaluate(() => expPDF()); await sleep(300);
  check('印刷＝印刷用のページを保存（開くと印刷の画面が出る）', await p.evaluate(() => window.__saved.length === 1 && /_印刷用\.html$/.test(window.__saved[0].name) && /window\.print\(\)/.test(window.__saved[0].text) && /受注の流れ/.test(window.__saved[0].text)));
  await p.evaluate(() => draftTick());
  check('保存していない変更は下書きに残る', await p.evaluate(() => !!localStorage.getItem('mdm-draft')));
  await p.reload({ waitUntil: 'load', timeout: 90000 }); await sleep(150);
  check('開き直すと「続きを開く」が出る', await p.$eval('#btn-nm-draft', e => e.offsetParent !== null && /続きを開く（スイムレーン図「受注の流れ」/.test(e.textContent)), await p.$eval('#btn-nm-draft', e => e.textContent));
  await shot(p, 'd02_draft'); await p.click('#btn-nm-draft'); await sleep(100);
  check('続きを開ける・未保存のまま', await p.evaluate(() => S.nodes.length === 2 && S.nodes[0].text === '変えた' && isDirty()));
  await p.evaluate(() => overwriteSave()); await p.evaluate(() => draftTick()); check('保存したら下書きは消える', await p.evaluate(() => localStorage.getItem('mdm-draft') === null));

  console.log('■ サインインしていない人・古いアプリ');
  let pn = await open(curl, fakeClaude, 'none'); await draw(pn); await pn.evaluate(() => overwriteSave());
  check('保存できないことを伝え、未保存のまま', await pn.evaluate(() => isDirty() && /保存できません/.test(document.getElementById('hint').textContent)), await pn.$eval('#hint', e => e.textContent));

  console.log('■ インストールした窓（ファイルを直接読み書き）');
  let a = await open(curl, fakeClaude, 'app', 'ask');
  check('アイコンを渡す（PNG・256KB 未満）', await a.evaluate(() => /^data:image\/png/.test(window.__icon) && window.__icon.length < 256 * 1024));
  check('開いただけでは権限を求めない', await a.evaluate(() => window.__asked === 0));
  check('インストールのボタンは出さない', await a.$eval('#btn-install', e => e.offsetParent === null));
  await draw(a); a.evaluate(() => { overwriteSave(); }); await sleep(300);
  check('初めての保存＝権限を求めてから、場所を選ぶ画面', await a.evaluate(() => window.__asked === 1 && !!document.getElementById('fs-modal')));
  check('デスクトップから始まる・フォルダーと .html だけ出る', await a.evaluate(() => document.querySelector('.fs-bar input').value.endsWith('デスクトップ') && [...document.querySelectorAll('.fs-row')].map(x => x.textContent).join('|') === '↑ 上のフォルダーへ|📁 図'), await a.evaluate(() => [...document.querySelectorAll('.fs-row')].map(x => x.textContent)));
  await shot(a, 'd03_save'); await btn(a, '.fs-row', '図'); await btn(a, '.fs-foot button', '保存'); await sleep(200);
  const PTH = 'C:\\Users\\t\\OneDrive\\デスクトップ\\図\\受注の流れ.html';
  check('選んだフォルダーに保存', await a.evaluate(q => typeof window.__fs[q] === 'string' && /swimlane-state/.test(window.__fs[q]) && !isDirty(), PTH));
  await a.evaluate(() => { S.nodes[0].text = '二回目'; render(); snap(); }); await a.evaluate(() => overwriteSave());
  check('2 回目からは聞かずに上書き', await a.evaluate(q => window.__fs[q].includes('二回目') && !document.getElementById('fs-modal') && !isDirty(), PTH));
  await a.evaluate(() => { window.__busy = true; S.nodes[0].text = '三回目'; render(); snap(); }); await a.evaluate(() => overwriteSave());
  check('書けないときは理由を出し、未保存のまま', await a.evaluate(() => isDirty() && /ほかのアプリで開かれています/.test(document.getElementById('hint').textContent)), await a.$eval('#hint', e => e.textContent));
  await a.evaluate(() => { window.__busy = false; saveAsWithPicker(); }); await sleep(250); await btn(a, '.fs-foot button', '保存');
  check('同じ名前があるときは確かめる', await a.evaluate(q => !!document.getElementById('fs-modal') && /上書きしますか/.test(document.querySelector('.fs-msg').textContent) && !window.__fs[q].includes('三回目'), PTH)); await shot(a, 'd04_over');
  await btn(a, '.fs-foot button', '上書きする'); await sleep(150); check('確かめたあとは上書き', await a.evaluate(q => window.__fs[q].includes('三回目'), PTH));
  await a.evaluate(() => doSelectDiagramType('flowchart')); a.evaluate(() => { openImportFile(true); }); await sleep(250);
  check('開く＝前回のフォルダーから', await a.evaluate(() => document.querySelector('.fs-bar input').value.endsWith('図') && [...document.querySelectorAll('.fs-row.file')].length === 1));
  await btn(a, '.fs-row.file', '受注の流れ'); await shot(a, 'd05_open'); await btn(a, '.fs-foot button', '開く'); await sleep(150);
  check('保存した図を開ける・次の Ctrl+S はそのファイル', await a.evaluate(q => S.diagramType === 'swimlane' && S.nodes[0].text === '三回目' && host.path === q && !isDirty(), PTH));
  a.evaluate(() => { saveAsWithPicker(); }); await sleep(200); await a.keyboard.press('Escape'); await sleep(50); check('Esc で閉じる・図は変わらない', await a.evaluate(() => !document.getElementById('fs-modal') && S.nodes.length === 2));
  await a.evaluate(() => expPDF()); check('印刷＝一時フォルダーに作ってブラウザで開く', await a.evaluate(() => window.__opened.length === 1 && window.__opened[0].endsWith('Temp\\受注の流れ_印刷用.html') && /window\.print/.test(window.__fs[window.__opened[0]])), await a.evaluate(() => window.__opened));
  let d = await open(curl, fakeClaude, 'app', 'no'); await draw(d); await d.evaluate(() => overwriteSave());
  check('権限を断られてもダウンロードで保存できる', await d.evaluate(() => window.__saved.length === 1 && !isDirty()));

  console.log('■ html版（https に置いた形。Edge・Chrome でインストールできる）');
  const T = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.md': 'text/plain' };
  const srv = http.createServer((q, s) => { let u = decodeURIComponent(q.url.split('?')[0]); if (!u.startsWith('/app/')) { s.writeHead(404); return s.end(); } u = u.slice(5) || 'index.html'; const f = path.join(wdir, u); if (!f.startsWith(wdir) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); s.end(fs.readFileSync(f)); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base2 = 'http://127.0.0.1:' + srv.address().port + '/app/';
  const csp = []; let w = await open(base2); w.on('console', m => { if (/Content Security Policy/.test(m.text())) csp.push(m.text()); });
  check('「AI連携」は出さない・html版として動く', await w.evaluate(() => HOST === 'web' && document.getElementById('grp-ai').offsetParent === null));
  await w.evaluate(() => navigator.serviceWorker.ready); await sleep(300);
  const cdp = await w.createCDPSession(); const mf = await cdp.send('Page.getAppManifest'); const ins = await cdp.send('Page.getInstallabilityErrors');
  check('マニフェストに誤りなし・インストールの条件を満たす', !mf.errors.length && !ins.installabilityErrors.filter(e => e.errorId !== 'in-incognito').length, [mf.errors, ins.installabilityErrors]);
  await w.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.__p = 1; }; e.userChoice = Promise.resolve({}); window.dispatchEvent(e); });
  check('「アプリとしてインストール」が出て、押すとブラウザの確認へ', await (async () => { await w.evaluate(() => uiPane('file', true)); const s = await w.$eval('#btn-install', e => e.offsetParent !== null); return s; })());
  await draw(w); await shot(w, 'd06_web'); await w.evaluate(() => document.getElementById('btn-install').click()); check('押したあとはボタンを消す', await w.evaluate(() => window.__p === 1 && document.getElementById('btn-install').style.display === 'none'));
  const wh = await w.evaluate(() => buildSaveHtml('x').html);
  check('保存した図に配布用の印・通信の制限・html版の設定が残らない', !/data-mdm=|MDM_HOST='web'|Content-Security-Policy|manifest\.webmanifest|data-host=/.test(wh.replace(/<script>[\s\S]*?<\/script>/g, '')));
  check('キーの「このブラウザに記憶する」が選べる', await w.evaluate(() => { toggleClaudePanel(); return clCanRemember() && !!document.querySelector('#cl-key input[type=checkbox]'); })); await shot(w, 'd07_webpanel');
  check('開いて図を作るだけでは外と通信しない', w.net.every(u => u.startsWith(base2)), w.net.filter(u => !u.startsWith(base2)));
  check('決めた相手以外への通信は、ページ自身が止める', await w.evaluate(() => fetch('https://example.com/').then(() => false, () => true)) && csp.length > 0);
  csp.length = 0; await w.evaluate(() => expSVG()); await w.evaluate(() => expPNG()); await sleep(800); await w.evaluate(async () => { const c = new Blob(['x']); await (await fetch(URL.createObjectURL(c))).text(); });
  check('書き出しは止めない', !csp.length, csp);
  await w.evaluate(() => { localStorage.clear(); }); srv.closeAllConnections(); await new Promise(r => srv.close(r));
  await w.goto(base2, { waitUntil: 'load', timeout: 90000 }); check('つながらないときも開ける', await w.evaluate(() => !!window.MDM && HOST === 'web'));

  check('ページの誤りなし', !errs.length, errs);
  await br.close(); console.log('\n合格 ' + pass + ' / 不合格 ' + failN); process.exit(failN ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
