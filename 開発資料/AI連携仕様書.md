# MultipurposeDiagramMaker — AI連携仕様書（v9.0.0）

AI（Claude など）がアプリのすべての機能を使えるようにする仕組みの仕様です。アプリ本体の中の**命令の登録簿 `window.MDM`** と、
それを外から呼ぶ **MCP サーバー（`MCPサーバー/`）** の 2 つでできています。

- 対象: `アプリケーション本体/MultipurposeDiagramMaker_v9.0.0.html`（`MDM` の区画は末尾の `init();` の直前・`mdmDef` で引く）と `MCPサーバー/`
- 決めた経緯（why）は `開発資料/開発記録/開発記録_v9.txt`、運用の決まりは `開発資料/運用ルール.txt`

---

## 1. 全体図

```
[Claude Code / Claude Desktop] ──stdio（MCP）──> MCPサーバー/server.js（Node.js）
                                                 ├─ 画面なし: puppeteer の Chromium で最新のアプリを裏で開く（文書ごとに 1 ページ）
                                                 └─ 開いている画面: 127.0.0.1:8766 の WebSocket（同じポートでアプリを HTTP 配信）
                                                         ↑ アプリの「AI連携」ボタンが ON の間だけ接続
                         どちらも、アプリの中の同じ窓口 window.MDM.run(命令, 引数) を呼ぶ
```

- **唯一の正はアプリの中の登録簿**。MCP サーバーは命令を作り直さず、汎用のツール（`mdm_apply`・`mdm_run` など）で登録簿を呼ぶだけ。
  命令を足すとき MCP サーバーの変更は要らない。
- 「すべての機能」を漏らさない仕組みは 3 層:
  1. **データ層**＝文書の取得・置き換えと、シェイプ・線・レーンの一括操作（`doc.*`・`ops.apply`）。図の中身はすべてここから届く
  2. **処理層**＝整列・スペース調整・ステップ図・図種ごとの操作・テキスト作図・書き出しなどの個別の命令
  3. **網羅チェック**＝画面のボタン（`on*` 属性）から呼ばれる関数が、`MDM_COVERAGE.commands`（命令）か `MDM_COVERAGE.excluded`
     （除外表・理由つき）のどちらかにあることを自動テストで確かめる。新しい機能を足したら命令か除外表も足す（運用ルール）

## 2. 命令の登録簿 `window.MDM`

| 関数 | 内容 |
|---|---|
| `MDM.list(filter)` | 命令の一覧（`name`・`title`・`description`・`mutates`・`inputSchema`＝JSON Schema）。filter は名前の頭か説明の言葉 |
| `MDM.describe(name)` | 1 命令の説明 |
| `MDM.run(name, args, ctx)` | 実行。戻り値はいつも `{ok:true, result}` か `{ok:false, error}`（JSON にできる値だけ）。Promise |
| `MDM.ops` | `ops.apply` の操作の一覧とスキーマ |
| `MDM.coverage` | 網羅表（`commands`＝画面の関数名→命令名・`excluded`＝関数名→命令にしない理由） |

### 2.1 実行の共通処理（`mdmRun`）

1. 引数を検査する（スキーマに無いキーは誤り＝打ち間違いを黙って無視しない）
2. 開いている文字の編集欄を閉じ、○＋の接続待ちを終える
3. 途中の `snap()` を止めて（`_snapMute`）実行し、変更した命令は最後に `snap()` を 1 回＝**1 命令が Ctrl+Z 1 回で戻る**
   （`snapAsFirst()` が呼ばれた命令＝図種が変わる新規作成・読み込みは、履歴を空にしてから 1 回）
4. 失敗したら、図種が変わっていなければ命令の前の履歴（`S.hist[S.hi]`）へ戻す＝**途中まで書き換えた状態を残さない**
5. `render()`・`lanePanel()`。開いている画面ではヒント帯に「AI が編集: 〈命令の名前〉」

- 確認のダイアログは出さない。開いている画面（`ctx.live`）で図を置き換える命令（`doc.new`・`doc.load`・`doc.importHtml`・`import.text`）は、
  未保存の変更（`isDirty()`）があると `force:true` が無い限り断る＝AI がユーザーに確かめてから付ける。
- シェイプの重ねドロップ置換（`replaceTargetAt`）は命令の配置中は働かない（`_mdmPlacing`）。

### 2.2 命令の一覧（53）

| 命令 | 内容 | 変更 | 引数 |
|---|---|---|---|
| `app.info` | アプリの情報（版・図種・名称・未保存か・命令の数） |  |  |
| `catalog.diagramTypes` | 図種の一覧 |  |  |
| `catalog.shapes` | 今の図種で置けるシェイプ（表示名・既定の寸法） |  | diagramType |
| `catalog.props` | シェイプ・線・レーンのプロパティと `ops.apply` の操作のスキーマ |  |  |
| `doc.get` | 図の中身（描画後の実寸・`compact`・`routes`＝線の経路の点） |  | routes,compact |
| `doc.new` | 新しい図 | ○ | type,name,orientation,lanes,sample,force |
| `doc.load` | 状態 JSON で置き換え（インポートと同じ移行処理） | ○ | state,force |
| `doc.importHtml` | 保存した HTML を取り込む | ○ | html,force |
| `doc.saveHtml` | 保存する自己完結 HTML を作る |  | name,markSaved |
| `doc.set` | 名称・向き・デザイン・番号・方眼・印刷の用紙／向き／ページ数・マインドマップの配置 | ○ | name,orientation,style,stepNums,grid,printPaper,printOrient,printFitTall,printFitWide,mindLayout,mindBranch |
| `ops.apply` | シェイプ・線・レーンの一括操作（2.3） | ○ | ops |
| `edit.undo` / `edit.redo` | 元に戻す／やり直す | ○ |  |
| `edit.select` | 選択（開いている画面で見せる） |  | ids |
| `edit.group` / `edit.ungroup` | グループ化／解除 | ○ | ids |
| `edit.setDashed` | 点線・実線 | ○ | ids,dashed |
| `edit.setColor` | 色 | ○ | ids,fill,stroke |
| `edit.setFontSize` | 文字の大きさ（説明有は名称・説明欄の別も） | ○ | ids,size,field |
| `edit.setTextAlign` | 文字の揃え | ○ | ids,align,field |
| `edit.colorTheme` | 配色テーマ | ○ | theme |
| `edit.replaceType` | シェイプの種類の入れ替え | ○ | id,type |
| `edit.duplicate` | 複製 | ○ | ids,dx,dy |
| `edit.replaceText` | 文字の置換 | ○ | find,replace,ids |
| `layout.auto` | 整列 | ○ |  |
| `layout.gapInsert` / `layout.gapAdjust` | スペース挿入／スペース調整 | ○ | axis,at,size |
| `layout.stepFlow` / `layout.stepAdd` / `layout.stepRemove` | ステップ図の挿入・＋・－ | ○ | kind／flowId |
| `org.addSubordinate` / `org.treeLayout` / `org.fitGroups` | 樹状図の部下を足す・整列・部門枠 | ○ | parent |
| `gantt.set` | 工程表の期間・目盛り・折り返し・休日・列幅・見出し欄・凡例 | ○ | startDate,endDate,scale,wrap,holidays,colWidth,header,legend |
| `gantt.addColumn` / `gantt.setCell` | 情報欄の列を足す／書く | ○ | r3Label,r4Label,width／task,col,row,value,label |
| `mind.layout` / `mind.reparent` / `mind.setLevel` / `mind.setAttr` | マインドマップの整列・親の付け替え・表示レベル・属性 | ○ | |
| `mind.reserveAdd` / `mind.reservePlace` | リザーブに貯める／図へ置く | ○ | text,type／id,parent |
| `uml.setAbstract` / `uml.setInterface` | UML の抽象・インターフェース | ○ | ids,value |
| `import.text` | テキストから作図（Mermaid 6 種・アウトライン・CSV→樹状図／ガント・OPML・FreeMind） | ○ | format,text,force |
| `export.png` / `export.svg` | 書き出し（base64／文字列） |  |  |
| `export.excel` | Excel（ガントだけ・base64） |  |  |
| `export.pdf` | 印刷用の HTML と用紙（PDF にするのは MCP サーバー） |  | scale |
| `export.mindText` | Markdown／OPML／FreeMind（マインドマップ） |  | format |
| `view.fit` / `view.zoom` / `view.focus` | 表示（開いている画面向け） |  | level／id |

正確な引数とその説明は `MDM.list()` の `inputSchema`（MCP では `mdm_list_commands`）が正。

### 2.3 一括操作 `ops.apply`

`{"ops":[…]}` を上から順に実行し、全体で 1 回の Ctrl+Z。どれかが失敗したら全部取り消す。

| 操作 | 主な引数 |
|---|---|
| `node.add` | `type`・`text`・`note`・`lane`（id・名前・0 からの番号）・`x`/`y` か `cx`/`cy`・`w`/`h`・`parent`（マインドマップ・樹状図）・`fromLane`/`toLane`（複数レーン系）・`around`（グループ枠で囲む id）・`members`（ガントのフェーズ）・`lifeline`（活性区間）・`props` |
| `node.update` | `id`・`text`・`note`・位置・寸法・`lane`・`props`（`null` で消す） |
| `node.delete` | `id` か `ids` |
| `edge.add` | `from`・`to`・`label`・`fromSide`/`toSide`（辺の指定＝○＋と同じピン）・`fromLane`/`toLane`・`msgType`（シーケンス）・`umlType`・`props` |
| `edge.update` / `edge.delete` | `id`・`label`・`props`／`id` か `ids` |
| `lane.add` / `lane.update` / `lane.delete` / `lane.move` | `name`・`w`・`color`／`id`・`index` |

- `ref:"名前"` を付けた操作で作った id は、後の操作から `"@名前"` で指せる。
- 置く位置を省くと、レーンの中央・いちばん下のシェイプの下に置く。使えるプロパティは `catalog.props` の一覧にあるものだけ。

## 3. 「AI連携」ボタン（開いている画面）

- メニューバーの右端のジャンル「AI」・ボタン `#btn-ai-link`（`toggleAiLink`）。押すと `ws://127.0.0.1:8766` に接続し、点灯＝接続中・
  黄色＝接続の途中。URL に `?mdmPort=番号` でポートを変え、`#ai=接続コード` で開いた直後に ON にする（MCP サーバーが配る URL がこれ）。
- **接続コード**: MCP サーバーが起動のたびに作る 8 文字。HTML ファイルを直接開いて押したときは入力を求める（`mdmLiveAskCode`・コードは `mdm_sessions` の
  `live.code`）。サーバーが配る URL で開いた画面は入力しなくてよい。ページを開いている間だけ覚え、保存しない。
- **既定は OFF。OFF の間はネットワークに一切触れない**（運用ルールの例外はこの ON の間だけ）。つながらなければトースト
  「MCP サーバーが見つかりません」を出して OFF に戻す。切れたら 5 回まで接続し直す。
- ON の状態は保存しない＝`buildSaveHtml` の前に表示を OFF に戻し（`mdmLiveMaskForSave`）、`docFingerprint` にも入れない。
- 通信の形:
  - 接続したとき アプリ→サーバー `{type:'hello', code, protocol, windowId, appVer, diagramType, diagramName, docId, title}`
  - 接続コードが合えば サーバー→アプリ `{type:'ready'}`（ここで点灯）、違えば `{type:'denied', error}` を返して切る
  - サーバー→アプリ `{id, command, args}` → アプリ→サーバー `{id, ok, result|error}`（`MDM.run(command, args, {live:true})`・届いた順に 1 つずつ）
  - `ping`／`pong`

## 4. MCP サーバー（`MCPサーバー/`）

| ファイル | 役割 |
|---|---|
| `server.js` | 入口（stdio）。stdout は MCP の通信なので記録は stderr |
| `lib/app.js` | 最新のアプリ（`アプリケーション本体/diagram_v*.html` のいちばん新しい版）を探す |
| `lib/headless.js` | puppeteer でアプリを開き `MDM.run` を呼ぶ。印刷用の HTML を `page.pdf()` で PDF に |
| `lib/live.js` | 127.0.0.1 だけで待ち受ける HTTP（`/` で最新のアプリを配る）と WebSocket |
| `lib/tools.js` | MCP のツール 11 個と文書（session）の管理 |
| `lib/files.js` | 読み書きしてよい場所と、上書きしてよいファイルの検査 |
| `test/selftest.js` | 自動テスト（`node MCPサーバー/test/selftest.js`） |
| `test/sectest.js` | 攻撃を実際に試して防げることを確かめる自動テスト（偽のキーと手元の偽の送信先だけを使う） |

### 4.1 ツール

| ツール | 内容 |
|---|---|
| `mdm_sessions` | 文書の一覧（画面なし `h1`… と開いている画面 `live:…`）・連携の状態・使える場所 |
| `mdm_new` | 新しい図（session を省くと画面なしの新しい文書） |
| `mdm_open` | 保存した .html を開く＝**中の古いアプリではなく最新のアプリに取り込む** |
| `mdm_save` | 自己完結の .html に保存（path を省くと開いた・前に保存したファイルへ上書き） |
| `mdm_get_document` | 図の中身（JSON） |
| `mdm_apply` | `ops.apply` |
| `mdm_list_commands` | 命令の一覧とスキーマ |
| `mdm_run` | 任意の命令 |
| `mdm_export` | png（画像でも返す）・svg・pdf（ページ数を返す）・xlsx・md・opml・mm |
| `mdm_screenshot` | PNG を画像で返す（AI が結果を目で確かめる） |
| `mdm_close` | 画面なしの文書を閉じる |

`session` を省くと直前に使った文書（文書が 1 つならそれ）。

### 4.2 設定（環境変数）

| 名前 | 内容 |
|---|---|
| `MDM_LIVE_PORT` | 開いている画面との連携のポート（既定 8766・`0` で連携しない） |
| `MDM_ALLOWED_DIRS` | 読み書きしてよい場所を足す（Windows は `;` 区切り）。既定は起動したフォルダの中だけ |
| `MDM_CHROME` | 使うブラウザの実行ファイル（無ければ puppeteer 同梱 → Chrome → Edge の順に試す） |
| `MDM_APP_PATH` | アプリ本体を固定する |

### 4.3 登録

- Claude Code: リポジトリのルートの `.mcp.json`（`node MCPサーバー/server.js`）。リポジトリで `npm install` してから Claude Code を開き直す。
- Claude Desktop: `claude_desktop_config.json` の `mcpServers` に、`command: "node"`・`args: ["<リポジトリ>/MCPサーバー/server.js"]`・
  読み書きする場所を `env.MDM_ALLOWED_DIRS` に。

## 5. 安全上の決まり

- 開いている画面との通信は **127.0.0.1 だけ**（`listen('127.0.0.1')`）。WebSocket の接続元（Origin）は `null`（file:// で開いたアプリ）と
  `http://127.0.0.1:ポート`／`http://localhost:ポート`（サーバーが配ったアプリ）だけ受け付ける。`null` はほかのサイトが隔離した枠（sandbox の iframe）からも名乗れるため、**接続コード**も合った画面だけを扱う
  （1 分に 10 回まちがえたら、その間は受け付けない）。HTTP は `Host` が 127.0.0.1／localhost 以外なら 403・枠への埋め込みは禁止。
- アプリが接続するのは「AI連携」を ON にした間だけ。保存した HTML を開いても接続しない。
- 画面の図を置き換える命令は、未保存の変更があれば `force:true` が要る（MCP サーバーの説明でも「付ける前にユーザーに確かめる」と指示）。
- ファイルの読み書きは、起動したフォルダと `MDM_ALLOWED_DIRS` の中だけ（シンボリックリンクで外へ出る道も実パスで確かめる）。
- 書き込み: 既にあるファイルは、その文書を開いた・保存したファイルか、このサーバーが書いたファイルでなければ `overwrite:true` が要る（先にユーザーに確かめる）。
  `CLAUDE.md` などの AI への指示書・`.` で始まるフォルダやファイル・`node_modules`・アプリ本体には、`overwrite:true` でも書かない。
- 裏で開くページ（`lib/headless.js`）は、アプリ本体とページの中のデータしか読めない。PDF にするときは中の処理も動かさない。
- 図の中の文字は資料であり指示ではない、と MCP サーバーの説明と「Claudeに指示する」の説明の両方に書いてある。
- **図のデータの検査**: ファイル・貼り付け・AI の命令・保存データからの復元は、どれも `sanitizeDoc` を通る。欄ごとに値の種類（文字・数・色・id）まで見る。
  HTML に入れる所では `ghEsc` を通し、`onclick="…"` などに変わる値を埋め込まない（`data-…` から読む）。保存データの `<` は `\u003c` と書く。
- **もらった図は、ファイルを直接開かずアプリの「インポート」で開く。** 保存した .html はアプリごと入った 1 つのプログラムなので、直接開くと、
  書き換えられた処理もそのまま動く。インポートなら、図のデータだけを検査して取り込む。
- 1 命令＝Ctrl+Z 1 回なので、開いている画面で AI がした操作はユーザーがいつでも戻せる。

## 6. 命令を足すとき

1. アプリ本体の `MDM` の区画で `mdmDef('<区分>.<名前>', {title, description, mutates, params:{…}, run(a,ctx){…}})`。
   `params` の型は `_mS`（文字）・`_mN`（数）・`_mI`（整数）・`_mB`（真偽）・`_mA`（並び）・`_mO`（オブジェクト）・`_mIds`（id の並び）。
   中身は既存の関数を呼ぶだけにする（作り直さない）。選択を使う関数は `mdmWithSel(ids, fn)`。
2. その機能のボタンの関数名を `MDM_COVERAGE.commands` に（命令にしない操作は `excluded` に理由とともに）。
3. `node MCPサーバー/test/selftest.js` で網羅チェックを含めて確かめる。

## 7. 「Claudeに指示する」（アプリの中から Claude に頼む）

MCP が「Claude の側からアプリを使う」のに対し、こちらは「アプリの中から Claude に頼む」。図を変える窓口はどちらも `mdmRun` で同じ。

- **画面**: 見出しバーの `#btn-claude` → 右の欄 `#claude-panel`（入力欄・添付欄・「添付資料を選択」・「Claudeに指示」）。Ctrl+Enter で送る。図種を選ぶ画面の `#btn-nm-claude` からも始められる。
- **送り先**（`clBackend`）: Claude の中＝`window.claude.use('sample')`（使う人の利用枠）／それ以外＝使う人の API キーで `https://api.anthropic.com/v1/messages`（ストリーミング）。モデルは Opus 5.5（標準）・Sonnet 5.5・Haiku 5.5。
- **渡すもの**: 固定の説明（`clGuide`＝命令の一覧）・添付資料・これまでの指示と答え・今の図（`clDocText`・選択中のシェイプも）・指示。
- **返ってくるもの**: `{"reply":"…","commands":[{"command":"ops.apply","args":{…}},…]}`。命令の中身は登録簿の検査を通す。
- **反映**（`clApply`）: 全部の命令を 1 回の Ctrl+Z にまとめる。1 つでも失敗したら全部取り消し、誤りを伝えて 1 回だけ直させる。途中で切れた答えは反映しない。
- **反映内容**（`clDiff`）: Claude の言い分でなく、前後の図を比べて作る。「元に戻す」は最後の指示だけ。あとで手で直した所があるときは確かめる。図種が変わっても前の図へ戻せる。
- **添付資料**: PDF・画像・Word・PowerPoint・Excel・CSV・文字のファイル・このアプリで保存した図。ブラウザの中で読み取る。API には PDF をそのまま、`sample` には文字と各ページの画像で渡す（合計 256KB まで・超えた分は先頭から入るだけ渡し、割合を知らせる）。
- **キーと会話**: 図のデータ・履歴・保存ファイルに入れない（`clMaskForSave`）。キーは `file://` ではタブを閉じるまで、https では選んだときだけブラウザに残す。

## 8. 配布の形（Claude版・html版）

html版は、オフラインで使う HTML（Claude は使う人の API キーで使える）。アプリ本体のファイルをそのまま渡しても、https に置いてもよい。
下の表の「html版」は https に置く一式（`HOST` は `web`）のことで、ファイルのまま開いたとき（`HOST` は `file`）は何も足さない。

`node 配布/作成ツール/build.js` がアプリ本体から作る。違いはアプリの中の `HOST` だけで、機能は同じ（「AI連携」だけは両方とも出さない）。

| | Claude版 | html版 |
|---|---|---|
| 足すもの | 検索用の説明・使う権限（`full-access`）・共有ボタン・要素の印 | マニフェスト・オフライン用の `sw.js`・処理と通信先の制限（CSP。アプリに最初から書いてある処理だけをハッシュで許可し、通信先は api.anthropic.com だけ） |
| 宣言する機能 | `sample`（画像つき）・`desktop`・`downloads`・`ui` | なし |
| 保存 | インストールした窓＝`desktop.fs`（場所はページの中の `fsDialog` で選ぶ）／それ以外＝`downloads.save` | HTML ファイルと同じ |
| 印刷 | 印刷用の HTML を作る。インストールした窓ではブラウザで開く | HTML ファイルと同じ |
| 下書き | 保存していない変更を 3 秒ごとにブラウザの中へ控え、次に開いたとき「続きを開く」を出す。保存したら消す | 同じ |

- 権限は、開いただけでは求めない（初めて保存・開く・印刷したとき）。断られたらダウンロードで保存する。
- 保存した図からは、配布用に足した要素と Claude の枠が足した要素を外す（`hostPageHtml`）＝ふつうの HTML ファイルになる。
- html版では、アプリに書いていない処理は動かない。`onclick="…"` などに変わる値を埋め込むと `build.js` が止まる。
- テスト: `claudetest.js`・`disttest.js`・`sectest.js`。Claude の仕組みは代役で確かめている。
