# Popups 导航弹窗

在工具栏或弹窗标题栏打开「导航弹窗设置」。通过左侧分类或搜索定位选项。外观示例随草稿更新，点击保存后生效。拖动标题栏或按住 Shift 拖动可以移动窗口。固定子窗后，父窗关闭时它会独立保留。按 Esc 先收起操作区，再关闭当前弹窗。

## 本地验证

运行 `pnpm run dev:popups`，打开 [本地预览](http://127.0.0.1:4186/)。模拟器使用真实的构建产物、Vue 和 Codex，数据和账号写入均在当前浏览器中模拟。修改源码后重新运行 `pnpm run build` 并刷新。生产环境使用 ResourceLoader 提供的模块，图标随脚本一起打包。

- 悬停「伊蕾娜」，进入摘要中的《魔女之旅》，固定后移出。仅子窗保留。拖动和取消固定应正常。
- 打开页面操作，核对各组、图标、权限和键盘入口。点击页面链接会离开模拟页，模拟器不提供目标 Wiki 页面。
- 检查用户、分类、历史、差异和请求失败的状态。切换布局并检查窄屏与长标题。
- 模拟断网后调整宽度并保存。恢复联网后重新打开设置检查同步状态。冲突合并见 `tests/gadgets/Popups.test.ts`。
- 切换前要在目标 Wiki 验证 ResourceLoader、实际账号偏好、Echo、明暗皮肤和有权限的编辑操作。恢复旧版本时同步恢复旧定义、脚本和 CSS。

## 从旧版迁移

新版不读取旧的全局变量。请在设置面板中搜索下表的字段名，按原偏好重新设置。延迟从秒换算成毫秒，例如 0.5 秒填 500。拖动手柄改为标题栏或仅 Shift，修饰键的关闭值改为 none。日期格式可在下拉菜单中直接按实时示例选择，指定新窗口操作可直接勾选操作分类（仍兼容已保存的自定义 JSON 配置）。旧 CSS 选择器需要改为新组件的选择器，建议用 `.ep-window` 限制作用域。

登录用户使用本站 `userjs-elaina-popups-v1` 偏好，仅写入非默认项。访客或网络故障时按站点和账号保存到本地。恢复联网后比较上次同步快照、当前草稿和账号值，同一项冲突时采用账号值。

## JavaScript 扩展

在个人脚本中监听初始化钩子。下例演示原 `popupFilters` 和 `extraPopupFilters` 的替代接口。第二个参数传 true 会覆盖默认过滤器，省略时追加。回调接收页面标题、源文本、时间戳和字节数，输出按纯文本显示。仅希望追加时，删去第一条注册即可。

```js
mw.hook('elaina.popups.ready').add(({ registerFilter }) => {
    registerFilter(({ title, size }) => `${title} · ${size ?? 0} 字节`, true);
    registerFilter(({ source }) => (source.includes('{{小作品') ? '小作品' : undefined));
});
```

钩子还提供 `openSettings()` 和 `clearCache()`。函数保留在个人脚本中，不进入账号偏好。

## 设置对照表

| 旧变量                                | 新字段                           | 面板标签               |
| ------------------------------------- | -------------------------------- | ---------------------- |
| `popupDelay`                          | `delay`                          | 显示延迟（毫秒）       |
| `popupHideDelay`                      | `hideDelay`                      | 隐藏延迟（毫秒）       |
| `popupSubpopups`                      | `subpopups`                      | 嵌套预览               |
| `popupDraggable`                      | `draggable`                      | 允许拖动               |
| `popupDragHandle`                     | `dragHandle`                     | 拖动方式               |
| `popupOnlyArticleLinks`               | `onlyArticleLinks`               | 仅正文区域             |
| `popupTocLinks`                       | `tocLinks`                       | 目录链接               |
| `removeTitles`                        | `removeTitles`                   | 隐藏原生提示           |
| `popupModifier`                       | `modifier`                       | 触发修饰键             |
| `popupModifierAction`                 | `modifierAction`                 | 修饰键行为             |
| `popupActiveNavlinks`                 | `activeNavlinks`                 | 菜单快捷键             |
| `popupNewWindows`                     | `newWindows`                     | 新窗口打开             |
| `popupLinksNewWindow`                 | `linksNewWindow`                 | 指定新窗口操作         |
| `popupStructure`                      | `structure`                      | 布局                   |
| `popupMaxWidth`                       | `maxWidth`                       | 最大宽度（像素）       |
| `popupSimplifyMainLink`               | `simplifyMainLink`               | 简化标题               |
| `popupNavLinks`                       | `navLinks`                       | 显示导航操作           |
| `popupActionsMenu`                    | `actionsMenu`                    | 显示操作按钮           |
| `popupSetupMenu`                      | `setupMenu`                      | 显示设置按钮           |
| `popupNavLinkSeparator`               | `navLinkSeparator`               | 经典布局分隔符         |
| `popupSummaryData`                    | `summaryData`                    | 显示页面统计           |
| `popupLastModified`                   | `lastModified`                   | 显示编辑时间           |
| `popupPreviews`                       | `previews`                       | 启用预览               |
| `simplePopups`                        | `simplePopups`                   | 简单弹窗               |
| `popupMaxPreviewSentences`            | `maxPreviewSentences`            | 最多句数               |
| `popupMaxPreviewCharacters`           | `maxPreviewCharacters`           | 最多字符数             |
| `popupPreviewFirstParOnly`            | `previewFirstParOnly`            | 仅首段                 |
| `popupPreviewCutHeadings`             | `previewCutHeadings`             | 遇到标题时截断         |
| `popupPreviewKillTemplates`           | `previewKillTemplates`           | 隐藏模板               |
| `popupPreviewRawTemplates`            | `previewRawTemplates`            | 原始模板文本           |
| `popupPreviewButton`                  | `previewButton`                  | 手动加载预览           |
| `popupPreviewButtonEvent`             | `previewButtonEvent`             | 加载方式               |
| `popupImages`                         | `images`                         | 显示图片               |
| `imagePopupsForImages`                | `imagePopupsForImages`           | 预览文件链接           |
| `popupNeverGetThumbs`                 | `neverGetThumbs`                 | 禁用缩略图             |
| —                                     | `imageLayout`                    | 预览图位置             |
| `popupThumbAction`                    | `thumbAction`                    | 缩略图操作             |
| `popupImageSize`                      | `imageSize`                      | 缩略图宽度             |
| `popupImageSizeLarge`                 | `imageSizeLarge`                 | 大图宽度               |
| `popupImageLinks`                     | `imageLinks`                     | 文件使用情况           |
| `popupCategoryMembers`                | `categoryMembers`                | 分类成员               |
| `popupUserInfo`                       | `userInfo`                       | 用户信息               |
| `popupShowGender`                     | `showGender`                     | 显示性别               |
| `popupPreviewHistory`                 | `previewHistory`                 | 历史记录预览           |
| `popupHistoryPreviewLimit`            | `historyPreviewLimit`            | 历史显示条数           |
| `popupContribsPreviewLimit`           | `contribsPreviewLimit`           | 贡献显示条数           |
| `popupHistoryLimit`                   | `historyLimit`                   | 历史查询条数           |
| `popupHistoricalLinks`                | `historicalLinks`                | 历史版本导航           |
| `popupPreviewDiffs`                   | `previewDiffs`                   | 差异预览               |
| `popupDiffMaxLines`                   | `diffMaxLines`                   | 差异最大行数           |
| `popupDiffContextLines`               | `diffContextLines`               | 上下文行数             |
| `popupDiffContextCharacters`          | `diffContextCharacters`          | 上下文字符数           |
| `popupDiffDates`                      | `diffDates`                      | 显示版本日期           |
| `popupLastEditLink`                   | `lastEditLink`                   | 最近编辑链接           |
| `popupAdminLinks`                     | `adminLinks`                     | 管理操作               |
| `popupAppendRedirNavLinks`            | `appendRedirNavLinks`            | 重定向目标操作         |
| `popupEditCounterTool`                | `editCounterTool`                | 编辑统计工具           |
| `popupEditCounterUrl`                 | `editCounterUrl`                 | 统计地址（$1为用户名） |
| `popupMinorReverts`                   | `minorReverts`                   | 回退标为小编辑         |
| `popupRevertSummaryPrompt`            | `revertSummaryPrompt`            | 回退前编辑摘要         |
| `popupRevertSummary`                  | `revertSummary`                  | 回退摘要               |
| `popupRevertToPreviousSummary`        | `revertToPreviousSummary`        | 回退到上一版摘要       |
| `popupExtendedRevertSummary`          | `extendedRevertSummary`          | 详细回退摘要           |
| `popupQueriedRevertSummary`           | `queriedRevertSummary`           | 指定版本回退摘要       |
| `popupQueriedRevertToPreviousSummary` | `queriedRevertToPreviousSummary` | 指定上一版摘要         |
| `popupLazyPreviews`                   | `lazyPreviews`                   | 延迟渲染               |
| `popupLazyDownloads`                  | `lazyDownloads`                  | 延迟下载               |
| `popupAllDabsStubs`                   | `allDabsStubs`                   | 检测消歧义和小作品     |
| `popupStubRegexp`                     | `stubRegexp`                     | 小作品匹配式           |
| `popupImageVarsRegexp`                | `imageVarsRegexp`                | 图片参数匹配式         |
| `popupLocale`                         | `locale`                         | 日期语言               |
| `popupDateTimeFormatterOptions`       | `dateTimeFormatterOptions`       | 完整时间格式           |
| `popupDateFormatterOptions`           | `dateFormatterOptions`           | 日期格式               |
| `popupTimeFormatterOptions`           | `timeFormatterOptions`           | 时间格式               |
| `popupDebugging`                      | `debugging`                      | 调试信息               |
