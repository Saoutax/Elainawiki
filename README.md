# Elainawiki

魔法统合协会（Miraheze）的 MediaWiki 界面代码。

## 本地验证

需要 Node.js 24 和 `package.json` 指定的 pnpm 版本。

```sh
pnpm install --frozen-lockfile
pnpm run lint:dev
pnpm run typecheck
pnpm test
pnpm run build
```

`scripts/build/` 检查小工具定义和输出文件名，编译 `src/gadgets/` 与 `src/global/`，产物在 `dist/`。测试不连接 Wiki。

## 发布

PR 仅验证和构建。推送到 `main` 后才会使用仓库的 Wiki 凭据发布；也可在 `main` 手动运行工作流。同一时间只运行一次部署。部署先更新 JS/CSS，再更新小工具定义，全部成功后才保存 `MediaWiki:Deployment.json`。没有变化的页面不会重写；仓库里移除的文件不会自动删 Wiki 页面。

`pnpm run deploy` 是本地发布入口，会写入正式 Wiki，只有确实要发布时才执行。所需环境变量为 `USERAGENT` 和 `PASSWORD`。
