// アプリ本体（アプリケーション本体/MultipurposeDiagramMaker_vX.Y.Z.html。v8.32 までは diagram_v…）の場所。いちばん新しい版を選ぶ。環境変数 MDM_APP_PATH で固定できる。
'use strict';
const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '..', '..');
const APP_DIR = path.join(REPO, 'アプリケーション本体');

function verKey(name) {
  const m = /^(?:MultipurposeDiagramMaker|diagram)_v([\d.]+)\.html$/i.exec(name);
  return m ? m[1].split('.').map(n => parseInt(n, 10) || 0) : null;
}
function cmpVer(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d) return d;
  }
  return 0;
}
function appPath() {
  if (process.env.MDM_APP_PATH) return path.resolve(process.env.MDM_APP_PATH);
  const files = fs.existsSync(APP_DIR) ? fs.readdirSync(APP_DIR).filter(f => verKey(f)) : [];
  if (!files.length) throw new Error('アプリ本体が見つかりません: ' + APP_DIR + '（MultipurposeDiagramMaker_vX.Y.Z.html）');
  files.sort((a, b) => cmpVer(verKey(b), verKey(a)));
  return path.join(APP_DIR, files[0]);
}
module.exports = { REPO, appPath };
