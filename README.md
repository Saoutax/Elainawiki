# Elainawiki

魔法统合协会 Wiki 的界面代码库。这里维护站点小工具、全站脚本和样式，以及旅行日记首页等自定义页面。

## 本地开发

使用 Node.js 24 和仓库 `package.json` 指定版本的 pnpm。

```sh
pnpm install --frozen-lockfile
pnpm run validate
pnpm test
pnpm run typecheck
pnpm run build
```

`validate` 检查小工具定义、分组和源文件；`build` 在本地生成 `dist/`，不会修改 Wiki。

## 目录

- `src/gadgets/`：小工具源码、定义和分组清单。
- `src/global/`：全站脚本和样式。
- `src/html/`：自定义 HTML 页面。
- `scripts/`：校验、构建和部署；`dev/` 提供本地预览，`tests/` 放测试。

## 小工具入口

在 `src/gadgets/<目录名>/` 下，`index.ts` 或 `index.js` 生成 `Gadget-<目录名>.js`，`index.css` 生成 `Gadget-<目录名>.css`。目录名也是小工具 ID。把启用的小工具加入 `src/gadgets/Gadgets-definition-list.yaml`。

普通小工具的 `definition.yaml` 不需要写 `files`。同时有脚本和样式时，默认样式在前；要先加载脚本可设 `entryOrder: script-first`。特殊入口仍可通过 `files` 显式声明。

## HTML 页面预览

运行 `pnpm dev`，打开 <http://127.0.0.1:4173/>。首页预览路径是 `/Mainpage`。

新增页面时，在 `src/html/<页面名>/index.tsx` 编写入口；页面会自动出现在预览列表中。需要加载小工具时，在页面目录的 `preview.json` 中填写，例如 `{ "gadgets": ["SiteStyles"] }`。预览会从源码构建并在改动后刷新，但不能代替在真实 Wiki 上验证。

首页构建产物是 `dist/html/Mainpage.html`。Wiki 页面用以下方式引用：

```wikitext
__NOTOC__
{{#html:Mainpage}}
[[Category:旅行日记首页]]
```

请保留首页分类：角色切换小工具依赖它加载。分类页用 `__HIDDENCAT__` 隐藏页脚分类展示。

## 提交与部署

修改源码后先校验并运行相关测试，再开 PR。如果改了小工具 ID、启用状态或入口，注意检查生成的 `dist/gadgets/Gadgets-definition`。

[部署工作流](.github/workflows/deploy.yaml) 只从 `main` 向 Wiki 发布；合并到 `main` 会触发部署。要本地预览部署，运行 `pnpm run deploy --dry-run`：未配置凭据时只构建并列出可部署页面，不查询远端差异。不要把部署凭据提交到仓库。
