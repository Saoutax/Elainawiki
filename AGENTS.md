# AGENTS.md

`elaina.miraheze.org` 的 MediaWiki 小工具与全站样式/脚本管理仓库。`src/` 下的源码经校验与打包构建至 `dist/`，通过 `mwn` 增量部署到 Wiki。

## 常用命令

包管理器使用 `pnpm`：

```bash
pnpm run check             # 一键执行提交前检查（自动格式化，不含部署预检）
pnpm run validate          # 校验小工具定义、区块列表与源文件
pnpm run build             # 校验并打包 JS/TS (Rolldown) 与 CSS (LightningCSS) 到 dist/
pnpm run deploy --dry-run  # 构建并预览部署计划（无需凭据，不修改 Wiki）
pnpm run deploy --audit    # 匿名只读核对部署记录、线上内容与构建产物
pnpm run deploy            # 构建并增量部署到 Wiki（需 .env 凭据，支持 --no-build / --no-delete）
pnpm run test              # 运行 Vitest 单元测试
pnpm run typecheck         # TypeScript 类型检查 (tsc --noEmit)
pnpm run lint              # oxlint 类型感知检查
pnpm run fmt               # oxfmt 格式化
```

## 目录结构

```text
scripts/                  # 构建与部署 CLI（TypeScript ESM，入口 cli.ts）
src/
  gadgets/
    Gadgets-definition-list.toml  # MediaWiki:Gadgets-definition 的区块与启用顺序
    {GadgetName}/
      definition.toml             # 小工具元数据（enable, files, dependencies, rights 等）
      index.{js,ts,css}           # 常规入口（可拆分本地模块导入）
      Gadget-*.{js,ts,css,json}    # 显式 files 配置的特殊入口
  global/                 # 全站脚本/样式（Common.css, Citizen.css, Group-*.css/ts）
  types/                  # 全局类型声明
dist/                     # 构建产物（git 忽略）
```

## 小工具界面文字

- 在各小工具的 `definition.toml` 末尾添加 `[description]`，必填 `name`，按需填写 `desc`、`warn`、`remind`。这些字段默认为简体中文 Wikitext。仅在需要覆写时添加如 `[description.zh-tw]` 的子表，只填写有差异的字段。构建自动组装 `{{Gadget}}`，从顶层 `default` 推导默认开启标记。`external` 为布尔值，`doc` 为不转换的链接目标。
- 在分区列表的每个 `[[sections]]` 下直接填写非空简体中文标题，例如 `title = "用户工具"`。
- 构建时离线生成主页面和五个变体。主页面（`main`）、`zh-hans` 默认使用原文，`zh-tw` 和 `zh-hk` 由 OpenCC 转换，`zh-hant` 跟随最终的 `zh-tw`。小工具说明可按字段覆写。项目词典位于 `scripts/gadgets/messages.ts`。复杂标记请核对 `dist/messages/` 中的转换结果。
- 消息独立部署到 `MediaWiki:Gadget-名称` 和 `MediaWiki:Gadget-section-分区名`，不加入 ResourceLoader 文件列表。停用或移除小工具（或移除可选的说明表）会使对应说明和变体进入删除计划。分区标题仅在移除分区时清理。只删除已纳管且未发生冲突的页面，`--no-delete` 和 `--no-build` 禁止删除。

## 关键约定

- 首次发布小工具说明及其变体时，可按刚读取的修订号接管未纳管的同名 Wikitext 页面。分区标题和其他页面不适用。已纳管页面仍检查内容冲突。保存失败时记录已成功的页面，跳过删除；重新执行完整部署时按最新状态补齐保存，再清理已纳管的旧页面。

- **小工具校验与删除**：`definition.toml` 默认启用小工具；省略 `files` 时从 `index.ts`、`index.js`（脚本二选一）和 `index.css` 推导实际存在的入口。显式配置 `files` 时，每个文件必须有对应源文件（`.js` 可对应 `.ts`）。`enable = false` 或被移除的小工具在允许删除的部署中会自动从 Wiki 删除。
- **打包约束**：JS/TS 编译目标为 `es2017`（`cjs` 单文件，禁止 code splitting，MediaWiki ResourceLoader 仅加载声明文件）。构建产物自动添加警告头并包裹 `/* <nowiki> */`。
- **代码风格**（由 `oxlint` / `oxfmt` 强制检查）：
    - 使用函数表达式（`const fn = () => ...`），不用 `function` 声明。
    - 对象类型优先使用 `interface`；类型导入使用内联 `type`（`import { type Foo } from '...'`）；简单数组用 `T[]`。
    - 小工具目录和 ID 使用 PascalCase。单个小工具的测试按 `tests/gadgets/<ID>[.<功能>].test.ts` 命名，例如 `Popups.targets.test.ts`。
    - 构建和部署测试分别放在 `tests/build/` 和 `tests/deploy/`。`scripts/`、跨小工具测试及其他测试文件名使用 kebab-case。
- **Git 提交规范**：必须使用**英文约定式提交（Conventional Commits）**，格式为 `<type>(<scope>): <subject>`（如 `feat(gadget): add ...`、`fix(deploy): ...`、`chore: ...`）。

## 变更验证

修改代码或配置后，提交前运行完整的本地检查。命令会写回格式化结果，随后执行 typecheck、lint、test、validate、build。部署预检按需单独运行。

```bash
pnpm run check
```
