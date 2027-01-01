# Elainawiki

魔法统合协会 Wiki 的站点界面代码库，用于维护全站脚本、样式和小工具。

## 小工具命名

小工具目录名即小工具 ID，统一使用 PascalCase（大驼峰），例如 `QuickUndo`、`HeimuToggleDefaultOn` 和 `WikiplusHighlight`。分区列表、模块依赖和用户选项中的 ID 保持相同大小写。

## 部署状态与核查

`pnpm run deploy --audit` 构建后匿名读取 Wiki，检查全部已纳管页面及构建中的新页面。可加 `--no-build` 使用现有产物。审计不修改 Wiki，也不会发现既未纳管又不在构建中的旧页面。

审计遇到记录异常、部分部署、已纳管页面缺失或内容冲突时以非零状态退出。待发布变更、可接管的说明页及内容一致的修订号变化会单独提示。审计显示完整部署的待删除数量。

`MediaWiki:Deployment.json` 在下次写入时自动从旧哈希表迁移到 V2。每个页面保留内容哈希，成功编辑或核实线上内容一致后记录修订号。`deployment` 保存目标 Git 提交、UTC 时间、状态和可选的 Actions 运行 ID。旧记录无法判断上次运行是否中断。

`partial` 表示保存或删除失败，或仍有推迟的删除。再次执行完整部署会从已保存的进度继续。`complete` 表示部署计划已完成，线上内容是否仍然一致可用审计命令核实。

## Gadget API changes

The legacy `ext.gadget.libOOUIDialog` module and its `window.oouiDialog` API have been retired as part of the Codex migration. Userscripts should declare their own `vue` and `@wikimedia/codex` dependencies and use Codex components for dialogs.
