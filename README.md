# Elainawiki

## 小工具入口

在 `src/gadgets/<目录名>/` 下，`index.ts` 或 `index.js` 生成 `Gadget-<目录名>.js`，`index.css` 生成 `Gadget-<目录名>.css`。目录名也是小工具 ID。把启用的小工具加入 `src/gadgets/Gadgets-definition-list.yaml`。

普通小工具的 `definition.yaml` 不需要写 `files`。同时有脚本和样式时，默认样式在前；要先加载脚本可设 `entryOrder: script-first`。特殊入口仍可通过 `files` 显式声明。

## HTML 页面预览

运行 `pnpm dev` 后打开 `http://127.0.0.1:4173/`，即可预览 `src/html/` 下的页面。
首页位于 `/Mainpage`。新增页面只需创建 `src/html/页面名/index.tsx`，页面会自动出现在列表中。
如需加载线上同款小工具，在页面目录的 `preview.json` 中填写 `gadgets` 列表。
预览会从源码构建这些小工具，页面、文案和样式改动后会自动刷新。

`pnpm run build` 生成 `dist/html/Mainpage.html`，`pnpm run deploy --dry-run` 显示
它和相关小工具的部署计划。部署后，在 Wiki 预览页使用以下 wikitext，正式首页也使用相同的引用。

```wikitext
__NOTOC__
{{#html:Mainpage}}
[[Category:旅行日记首页]]
```

分类页的 `__HIDDENCAT__` 隐藏页面底部的分类展示，角色切换小工具仍通过该分类加载。
