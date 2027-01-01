# Elainawiki

魔法统合协会 Wiki 的站点界面代码库，用于维护全站脚本、样式和小工具。

## 小工具命名

小工具目录名即小工具 ID，统一使用 PascalCase（大驼峰），例如 `QuickUndo`、`HeimuToggleDefaultOn` 和 `WikiplusHighlight`。分区列表、模块依赖和用户选项中的 ID 保持相同大小写。

## Gadget API changes

The legacy `ext.gadget.libOOUIDialog` module and its `window.oouiDialog` API have been retired as part of the Codex migration. Userscripts should declare their own `vue` and `@wikimedia/codex` dependencies and use Codex components for dialogs.
