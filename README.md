# Elainawiki

## 小工具入口

在 `src/gadgets/<目录名>/` 下，`index.ts` 或 `index.js` 生成 `Gadget-<目录名>.js`，`index.css` 生成 `Gadget-<目录名>.css`。目录名也是小工具 ID。把启用的小工具加入 `src/gadgets/Gadgets-definition-list.yaml`。

普通小工具的 `definition.yaml` 不需要写 `files`。同时有脚本和样式时，默认样式在前；要先加载脚本可设 `entryOrder: script-first`。特殊入口仍可通过 `files` 显式声明。
