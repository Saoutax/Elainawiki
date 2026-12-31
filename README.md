# Elainawiki

魔法统合协会 Wiki 的站点界面代码库，用于维护全站脚本、样式和小工具。

## Gadget API changes

The legacy `ext.gadget.libOOUIDialog` module and its `window.oouiDialog` API have been retired as part of the Codex migration. Userscripts should declare their own `vue` and `@wikimedia/codex` dependencies and use Codex components for dialogs.
