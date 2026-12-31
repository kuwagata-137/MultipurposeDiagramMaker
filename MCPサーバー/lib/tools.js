// MCP のツール。どのツールも、アプリの中の命令の登録簿（window.MDM）を呼ぶだけ。
//   文書（session）は 2 種類: 画面なし（h1, h2 …＝このサーバーが裏で開いたページ）と、開いている画面（live:… ＝「AI連携」で接続中のウインドウ）。
'use strict';
const path = require('path');
const { z } = require('zod');
const files = require('./files');

const DIAGRAM_TYPES = ['swimlane', 'flowchart', 'bpmn', 'statechart', 'er', 'orgchart', 'sequence', 'gantt', 'mindmap', 'uml'];

class Sessions {
  constructor({ headless, live }) {
    this.headless = headless; this.live = live;
    this.docs = new Map(); this.seq = 0; this.current = null; this._catalog = null;
  }
  async createHeadless() {
    const page = await this.headless.openPage();
    const id = 'h' + (++this.seq);
    this.docs.set(id, { id, kind: 'headless', page, filePath: null, createdAt: new Date().toISOString() });
    this.current = id;
    return this.docs.get(id);
  }
  liveIds() { return this.live ? this.live.list().map(w => 'live:' + w.windowId) : []; }
  resolve(sessionArg) {
    const pick = id => {
      if (this.docs.has(id)) return this.docs.get(id);
      if (id && id.startsWith('live:') && this.liveIds().includes(id)) return { id, kind: 'live', windowId: id.slice(5) };
      return null;
    };
    if (sessionArg) {
      const s = pick(sessionArg) || pick('live:' + sessionArg);
      if (!s) throw new Error('文書が見つかりません: ' + sessionArg + '（mdm_sessions で一覧を確かめてください）');
      this.current = s.id; return s;
    }
    const cur = this.current && pick(this.current);
    if (cur) return cur;
    const all = [...this.docs.keys(), ...this.liveIds()];
    if (all.length === 1) { this.current = all[0]; return pick(all[0]); }
    if (!all.length) throw new Error('開いている文書がありません。mdm_new で新しい図を作るか mdm_open で開いてください（画面の図を編集するなら、ユーザーにアプリの「AI連携」を押してもらってください）');
    throw new Error('文書が複数あります。session で指定してください: ' + all.join(', '));
  }
  async run(s, command, args) {
    if (s.kind === 'headless') return this.headless.run(s.page, command, args);
    return this.live.call(s.windowId, command, args);
  }
  async catalogPage() {
    for (const d of this.docs.values()) if (d.kind === 'headless') return d.page;
    if (!this._catalog || this._catalog.isClosed()) this._catalog = await this.headless.openPage();
    return this._catalog;
  }
  async close(id) {
    const d = this.docs.get(id);
    if (!d) throw new Error('閉じられるのは画面なしの文書（h1 など）だけです: ' + id);
    await d.page.close().catch(() => {});
    this.docs.delete(id);
    if (this.current === id) this.current = null;
  }
}

const text = obj => ({ content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj) }] });
const fail = msg => ({ content: [{ type: 'text', text: String(msg) }], isError: true });
function must(r) {
  if (!r || r.ok !== true) throw new Error((r && r.error) || '失敗しました');
  return r.result;
}
function wrap(fn) {
  return async (args) => {
    try { return await fn(args || {}); }
    catch (e) { return fail(e && e.message ? e.message : String(e)); }
  };
}
function pdfPages(buf) { return (buf.toString('latin1').match(/\/Type\s*\/Page(?!s)/g) || []).length; }

function register(server, ctx) {
  const ss = ctx.sessions;
  const sessionArg = z.string().optional().describe('対象の文書（h1 など／live:… ＝開いている画面）。省くと直前に使った文書');

  server.registerTool('mdm_sessions', {
    title: '文書の一覧',
    description: '画面なしで開いている文書（h1, h2 …）と、「AI連携」でつながっている画面（live:…）の一覧、開いている画面との連携の状態を返します。',
    inputSchema: {}
  }, wrap(async () => {
    const docs = [];
    for (const d of ss.docs.values()) {
      const r = await ss.headless.run(d.page, 'app.info', {}).catch(e => ({ ok: false, error: e.message }));
      docs.push(Object.assign({ session: d.id, kind: 'headless', filePath: d.filePath }, r.ok ? r.result : { error: r.error }));
    }
    for (const id of ss.liveIds()) {
      const r = await ss.run({ kind: 'live', windowId: id.slice(5) }, 'app.info', {});
      docs.push(Object.assign({ session: id, kind: 'live' }, r.ok ? r.result : { error: r.error }));
    }
    return text({
      current: ss.current, documents: docs,
      live: ctx.live ? { status: ctx.live.status, url: ctx.live.url(), code: ctx.live.code(), error: ctx.live.error,
        howTo: '画面の図を AI が編集するには、ユーザーがアプリの「AI連携」を押して接続コード ' + ctx.live.code() + ' を入れるか、' + ctx.live.url() + ' を開きます。接続コードと URL はユーザーにだけ伝え、ファイルや外部には書かないでください' } : null,
      allowedDirs: files.allowedDirs()
    });
  }));

  // 図を別の図に置き換える命令。実行した後は、開いた・保存したファイルを上書き先にしない（v9.2.5・監査 D-4。
  //   mdm_open で開いた文書を mdm_new や doc.new で別の図にした後、path を省いた mdm_save が、開いたファイルを確認なしで別の図に書き換えていた）
  const REPLACES = new Set(['doc.new', 'doc.load', 'doc.importHtml', 'import.text', 'mind.toGantt']);
  const forgetFile = s => { const d = s.kind === 'headless' ? ss.docs.get(s.id) : null; if (d && d.filePath) { d.filePath = null; d.replaced = true; } };

  server.registerTool('mdm_new', {
    title: '新しい図を作る',
    description: '新しい図を作ります。session を省くと画面なしの新しい文書（h1 など）を作り、その id を返します。session を指定するとその文書を新しい図に置き換えます（開いている画面で未保存の変更があるときは force:true が必要＝先にユーザーに確かめる）。',
    inputSchema: {
      type: z.enum(DIAGRAM_TYPES).describe('図種: swimlane＝スイムレーン図・flowchart＝フローチャート・bpmn・statechart＝状態遷移図・er＝ER図・orgchart＝樹状図・sequence＝シーケンス図・gantt＝ガント工程表・mindmap＝マインドマップ・uml＝クラス図'),
      name: z.string().optional().describe('図の名称'),
      orientation: z.enum(['vertical', 'horizontal']).optional().describe('向き（既定 vertical）'),
      lanes: z.array(z.string()).optional().describe('レーン名の並び（レーンを使う図種だけ）'),
      sample: z.boolean().optional().describe('ガントの見本の工程を入れる'),
      session: sessionArg,
      force: z.boolean().optional().describe('保存していない変更を捨ててよい（開いている画面のとき）')
    }
  }, wrap(async (a) => {
    const s = a.session ? ss.resolve(a.session) : await ss.createHeadless();
    const args = { type: a.type };
    ['name', 'orientation', 'lanes', 'sample', 'force'].forEach(k => { if (a[k] !== undefined) args[k] = a[k]; });
    const r = must(await ss.run(s, 'doc.new', args));
    forgetFile(s);
    return text(Object.assign({ session: s.id }, r));
  }));

  server.registerTool('mdm_open', {
    title: '保存した図を開く',
    description: 'このアプリで保存した .html を開きます。ファイルの中の古いアプリではなく、最新のアプリに取り込みます（アプリの「インポート」と同じ移行処理）。session を省くと画面なしの新しい文書で開きます。',
    inputSchema: {
      path: z.string().describe('保存した .html の場所'),
      session: sessionArg,
      force: z.boolean().optional().describe('保存していない変更を捨ててよい（開いている画面のとき）')
    }
  }, wrap(async (a) => {
    const f = files.readText(a.path);
    const s = a.session ? ss.resolve(a.session) : await ss.createHeadless();
    const r = must(await ss.run(s, 'doc.importHtml', { html: f.text, force: !!a.force }));
    if (s.kind === 'headless') { const d = ss.docs.get(s.id); d.filePath = f.path; d.replaced = false; }
    return text(Object.assign({ session: s.id, path: f.path }, r));
  }));

  server.registerTool('mdm_save', {
    title: '図を保存する',
    description: '図を、そのまま開ける .html（アプリごと 1 ファイル）として保存します。path を省くと、開いたとき・前に保存したときのファイルへ上書きします。ほかのファイルがある場所へは overwrite:true が必要です（先にユーザーに確かめる）。',
    inputSchema: {
      path: z.string().optional().describe('保存先（.html）'),
      name: z.string().optional().describe('図の名称（省くと今の名称）'),
      overwrite: z.boolean().optional().describe('同じ名前のファイルに上書きしてよい（先にユーザーに確かめる）'),
      session: sessionArg
    }
  }, wrap(async (a) => {
    const s = ss.resolve(a.session);
    const d = s.kind === 'headless' ? ss.docs.get(s.id) : null;
    const target = a.path || (d && d.filePath);
    if (!target) throw new Error(d && d.replaced ? '保存先（path）を指定してください。この文書は、開いたファイルとは別の図に置き換わっています（開いたファイルへは、path を省いて上書きできません）' : '保存先（path）を指定してください');
    const args = { markSaved: s.kind === 'headless' };
    if (a.name !== undefined) args.name = a.name;
    const r = must(await ss.run(s, 'doc.saveHtml', args));
    const w = files.writeFile(target, r.html, '.html', { overwrite: a.overwrite, own: d && d.filePath });
    if (d) { d.filePath = w.path; d.replaced = false; }
    return text({ session: s.id, path: w.path, bytes: w.bytes });
  }));

  server.registerTool('mdm_get_document', {
    title: '図の中身を取得',
    description: '図の中身（レーン・シェイプ・接続線・図種ごとの設定）を JSON で返します。座標は描画後の実際の値。compact:true で要点だけ、routes:true で接続線の経路の点も。',
    inputSchema: {
      session: sessionArg,
      compact: z.boolean().optional().describe('シェイプと線を要点だけにする'),
      routes: z.boolean().optional().describe('接続線の経路の点も返す')
    }
  }, wrap(async (a) => {
    const s = ss.resolve(a.session);
    const r = must(await ss.run(s, 'doc.get', { compact: !!a.compact, routes: !!a.routes }));
    return text(Object.assign({ session: s.id }, r));
  }));

  server.registerTool('mdm_apply', {
    title: 'シェイプ・線・レーンをまとめて操作',
    description: '操作の並び ops を上から順に実行します（全体で Ctrl+Z 1 回・どれかが失敗したら全部取り消し）。' +
      '操作: node.add（type・text・lane・x/y/w/h・parent・props…）／node.update（id・text・位置・props）／node.delete（id か ids）／' +
      'edge.add（from・to・label・fromSide/toSide…）／edge.update／edge.delete／lane.add（name・w）／lane.update／lane.delete／lane.move（id・index）。' +
      'ref:"名前" を付けた操作の id は後の操作から "@名前" で使えます。レーンは id・名前・0 からの番号で指定できます。' +
      '置けるシェイプは catalog.shapes、プロパティと各操作の引数は catalog.props（mdm_run で呼ぶ）。' +
      '例: [{"op":"node.add","ref":"a","type":"rect","text":"受付","lane":0},{"op":"node.add","ref":"b","type":"diamond","text":"在庫あり？","lane":1},{"op":"edge.add","from":"@a","to":"@b"}]',
    inputSchema: {
      ops: z.array(z.record(z.string(), z.any())).describe('操作の並び'),
      session: sessionArg
    }
  }, wrap(async (a) => {
    const s = ss.resolve(a.session);
    const r = must(await ss.run(s, 'ops.apply', { ops: a.ops }));
    return text(Object.assign({ session: s.id }, r));
  }));

  server.registerTool('mdm_list_commands', {
    title: '命令の一覧',
    description: 'アプリの命令（mdm_run で呼べるもの）の名前・説明・引数のスキーマを返します。filter で名前の頭（例 "gantt."）や言葉で絞れます。',
    inputSchema: { filter: z.string().optional().describe('絞り込み（名前の頭・説明の言葉）') }
  }, wrap(async (a) => {
    const page = await ss.catalogPage();
    return text(await page.evaluate(f => window.MDM.list(f), a.filter || ''));
  }));

  server.registerTool('mdm_run', {
    title: '命令を実行',
    description: 'アプリの命令を 1 つ実行します（命令の一覧は mdm_list_commands）。例: layout.auto（整列）・doc.set（名称・向き・デザイン・印刷の用紙）・gantt.set・mind.setAttr・import.text（Mermaid などから作図）・edit.undo・catalog.shapes。',
    inputSchema: {
      command: z.string().describe('命令の名前（例 layout.auto）'),
      args: z.record(z.string(), z.any()).optional().describe('命令の引数'),
      session: sessionArg
    }
  }, wrap(async (a) => {
    const s = ss.resolve(a.session);
    const r = must(await ss.run(s, a.command, a.args || {}));
    if (REPLACES.has(a.command)) forgetFile(s);
    return text({ session: s.id, result: r });
  }));

  server.registerTool('mdm_export', {
    title: '書き出す',
    description: '図を書き出します。png（画像・図面名の帯と凡例つき）・svg・pdf（印刷と同じ改ページ。用紙とページ数は mdm_run の doc.set で）・xlsx（ガントのみ）・md / opml / mm（マインドマップのみ）。pdf・xlsx は path が必要。png は画像でも返します。',
    inputSchema: {
      format: z.enum(['png', 'svg', 'pdf', 'xlsx', 'md', 'opml', 'mm']).describe('形式'),
      path: z.string().optional().describe('書き出す先（拡張子は自動で付く）'),
      scale: z.number().optional().describe('pdf の倍率（%・10〜400）'),
      overwrite: z.boolean().optional().describe('同じ名前のファイルに上書きしてよい（先にユーザーに確かめる）'),
      session: sessionArg
    }
  }, wrap(async (a) => {
    const s = ss.resolve(a.session);
    const fmt = a.format;
    if ((fmt === 'pdf' || fmt === 'xlsx') && !a.path) throw new Error(fmt + ' は書き出す先（path）を指定してください');
    if (fmt === 'png') {
      const r = must(await ss.run(s, 'export.png', {}));
      const out = { session: s.id, format: fmt };
      if (a.path) Object.assign(out, files.writeFile(a.path, Buffer.from(r.base64, 'base64'), '.png', { overwrite: a.overwrite }));
      return { content: [{ type: 'text', text: JSON.stringify(out) }, { type: 'image', data: r.base64, mimeType: 'image/png' }] };
    }
    if (fmt === 'svg') {
      const r = must(await ss.run(s, 'export.svg', {}));
      if (a.path) return text(Object.assign({ session: s.id, format: fmt }, files.writeFile(a.path, r.text, '.svg', { overwrite: a.overwrite })));
      return text(r.text);
    }
    if (fmt === 'pdf') {
      const args = {}; if (a.scale !== undefined) args.scale = a.scale;
      const r = must(await ss.run(s, 'export.pdf', args));
      const buf = await ss.headless.pdf(r.html, r.paper);
      return text(Object.assign({ session: s.id, format: fmt, pages: pdfPages(buf), paper: r.paper, note: r.hint }, files.writeFile(a.path, buf, '.pdf', { overwrite: a.overwrite })));
    }
    if (fmt === 'xlsx') {
      const r = must(await ss.run(s, 'export.excel', {}));
      return text(Object.assign({ session: s.id, format: fmt }, files.writeFile(a.path, Buffer.from(r.base64, 'base64'), '.xlsx', { overwrite: a.overwrite })));
    }
    const r = must(await ss.run(s, 'export.mindText', { format: fmt }));
    if (a.path) return text(Object.assign({ session: s.id, format: fmt }, files.writeFile(a.path, r.text, '.' + fmt, { overwrite: a.overwrite })));
    return text(r.text);
  }));

  server.registerTool('mdm_screenshot', {
    title: '図を画像で見る',
    description: '今の図を PNG 画像で返します（書き出しの PNG と同じ）。作った図が意図どおりか目で確かめるときに使います。',
    inputSchema: { session: sessionArg }
  }, wrap(async (a) => {
    const s = ss.resolve(a.session);
    const r = must(await ss.run(s, 'export.png', {}));
    return { content: [{ type: 'image', data: r.base64, mimeType: 'image/png' }] };
  }));

  server.registerTool('mdm_close', {
    title: '文書を閉じる',
    description: '画面なしの文書（h1 など）を閉じます。保存していない変更は消えます（先に mdm_save）。開いている画面は閉じられません（ユーザーが「AI連携」を OFF にします）。',
    inputSchema: { session: z.string().describe('閉じる文書（h1 など）') }
  }, wrap(async (a) => {
    await ss.close(a.session);
    return text({ closed: a.session });
  }));
}

module.exports = { register, Sessions, DIAGRAM_TYPES };
