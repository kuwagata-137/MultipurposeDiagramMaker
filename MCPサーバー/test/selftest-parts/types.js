// ツールの一覧と、書き出しの確認に使わない 6 図種。
'use strict';
const { checkDiagramTypes } = require('./shape-roundtrip');

module.exports = async function types(ctx) {
  const { check, client, call, J } = ctx;
  console.log('■ ツール');
  const tools = (await client.listTools()).tools.map(t => t.name).sort();
  const want = ['mdm_apply', 'mdm_close', 'mdm_export', 'mdm_get_document', 'mdm_list_commands', 'mdm_new', 'mdm_open', 'mdm_run', 'mdm_save', 'mdm_screenshot', 'mdm_sessions'];
  check('ツールが 11 個', JSON.stringify(tools) === JSON.stringify(want), tools);
  const cmds = J(await call('mdm_list_commands', {}));
  check('命令の一覧が返る（40 以上）', Array.isArray(cmds) && cmds.length >= 40, cmds && cmds.length);
  check('命令に入力スキーマがある', cmds.every(c => c.inputSchema && c.inputSchema.type === 'object'));

  console.log('■ 6 図種: 作る → 置く → 取得 → Ctrl+Z 1 回');
  const sess = await checkDiagramTypes(ctx, ['bpmn', 'statechart', 'er', 'orgchart', 'sequence', 'uml']);
  for (const id of Object.values(sess)) await call('mdm_close', { session: id });
};
