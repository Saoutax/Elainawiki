export const groups = [
    '交互设置',
    '外观与布局',
    '预览与图片',
    '历史与差异',
    '导航与编辑',
    '高级设置',
];
export interface DateTimeFormatOptions extends Intl.DateTimeFormatOptions {
    dateStyle?: 'full' | 'long' | 'medium' | 'short';
    timeStyle?: 'full' | 'long' | 'medium' | 'short';
}
export interface Preferences {
    delay: number;
    hideDelay: number;
    subpopups: boolean;
    draggable: boolean;
    dragHandle: string;
    onlyArticleLinks: boolean;
    tocLinks: boolean;
    removeTitles: boolean;
    modifier: string;
    modifierAction: string;
    activeNavlinks: boolean;
    newWindows: boolean;
    linksNewWindow: Record<string, boolean>;
    structure: string;
    maxWidth: number;
    simplifyMainLink: boolean;
    navLinks: boolean;
    actionsMenu: boolean;
    setupMenu: boolean;
    navLinkSeparator: string;
    summaryData: boolean;
    lastModified: boolean;
    previews: boolean;
    simplePopups: boolean;
    maxPreviewSentences: number;
    maxPreviewCharacters: number;
    previewFirstParOnly: boolean;
    previewCutHeadings: boolean;
    previewKillTemplates: boolean;
    previewRawTemplates: boolean;
    previewButton: boolean;
    previewButtonEvent: string;
    images: boolean;
    imagePopupsForImages: boolean;
    neverGetThumbs: boolean;
    imageLayout: string;
    thumbAction: string;
    imageSize: number;
    imageSizeLarge: number;
    imageLinks: boolean;
    categoryMembers: boolean;
    userInfo: boolean;
    showGender: boolean;
    previewHistory: boolean;
    historyPreviewLimit: number;
    contribsPreviewLimit: number;
    historyLimit: number;
    historicalLinks: boolean;
    previewDiffs: boolean;
    diffMaxLines: number;
    diffContextLines: number;
    diffContextCharacters: number;
    diffDates: boolean;
    lastEditLink: boolean;
    adminLinks: boolean;
    appendRedirNavLinks: boolean;
    editCounterTool: string;
    editCounterUrl: string;
    minorReverts: boolean;
    revertSummaryPrompt: boolean;
    revertSummary: string;
    revertToPreviousSummary: string;
    extendedRevertSummary: string;
    queriedRevertSummary: string;
    queriedRevertToPreviousSummary: string;
    lazyPreviews: boolean;
    lazyDownloads: boolean;
    allDabsStubs: boolean;
    stubRegexp: string;
    imageVarsRegexp: string;
    locale: string;
    dateTimeFormatterOptions: DateTimeFormatOptions;
    dateFormatterOptions: DateTimeFormatOptions;
    timeFormatterOptions: DateTimeFormatOptions;
    debugging: boolean;
}
export const defaults: Preferences = {
    delay: 500,
    hideDelay: 500,
    subpopups: true,
    draggable: true,
    dragHandle: 'title',
    onlyArticleLinks: true,
    tocLinks: false,
    removeTitles: true,
    modifier: 'none',
    modifierAction: 'enable',
    activeNavlinks: true,
    newWindows: false,
    linksNewWindow: { lastContrib: true, sinceMe: true },
    structure: 'shortmenus',
    maxWidth: 350,
    simplifyMainLink: true,
    navLinks: true,
    actionsMenu: true,
    setupMenu: true,
    navLinkSeparator: '·',
    summaryData: true,
    lastModified: true,
    previews: true,
    simplePopups: false,
    maxPreviewSentences: 5,
    maxPreviewCharacters: 600,
    previewFirstParOnly: true,
    previewCutHeadings: true,
    previewKillTemplates: true,
    previewRawTemplates: true,
    previewButton: false,
    previewButtonEvent: 'click',
    images: true,
    imagePopupsForImages: true,
    neverGetThumbs: false,
    imageLayout: 'side',
    thumbAction: 'imagepage',
    imageSize: 60,
    imageSizeLarge: 200,
    imageLinks: true,
    categoryMembers: true,
    userInfo: true,
    showGender: true,
    previewHistory: true,
    historyPreviewLimit: 25,
    contribsPreviewLimit: 25,
    historyLimit: 50,
    historicalLinks: true,
    previewDiffs: true,
    diffMaxLines: 100,
    diffContextLines: 2,
    diffContextCharacters: 40,
    diffDates: true,
    lastEditLink: true,
    adminLinks: true,
    appendRedirNavLinks: true,
    editCounterTool: 'supercount',
    editCounterUrl: '',
    minorReverts: false,
    revertSummaryPrompt: false,
    revertSummary: '回退到修订版本%s',
    revertToPreviousSummary: '回退到修订版本%s的上一版',
    extendedRevertSummary: '回退到$2在$1的修订版本$3',
    queriedRevertSummary: '回退到$3在$2的修订版本$1',
    queriedRevertToPreviousSummary: '回退到修订$1的上一版',
    lazyPreviews: true,
    lazyDownloads: false,
    allDabsStubs: false,
    stubRegexp: 'stub|小作品',
    imageVarsRegexp: 'image|画像|图片|cover|logo',
    locale: '',
    dateTimeFormatterOptions: { dateStyle: 'medium', timeStyle: 'short' },
    dateFormatterOptions: { year: 'numeric', month: 'long', day: 'numeric' },
    timeFormatterOptions: { hour: '2-digit', minute: '2-digit' },
    debugging: false,
};
export type Key = keyof Preferences;
export interface Field {
    key: Key;
    label: string;
    group: number;
    min?: number;
    choices?: string[];
    hint?: string;
    placeholder?: string;
    codeInput?: boolean;
}
export const fields: Field[] = [
    { key: 'delay', label: '显示延迟（毫秒）', group: 0, min: 0 },
    { key: 'hideDelay', label: '隐藏延迟（毫秒）', group: 0, min: 0 },
    { key: 'subpopups', label: '嵌套预览', group: 0 },
    { key: 'draggable', label: '允许拖动', group: 0 },
    { key: 'dragHandle', label: '拖动方式', group: 0, choices: ['title', 'shift'] },
    { key: 'onlyArticleLinks', label: '仅正文区域', group: 0 },
    { key: 'tocLinks', label: '目录链接', group: 0 },
    { key: 'removeTitles', label: '隐藏原生提示', group: 0 },
    {
        key: 'modifier',
        label: '触发修饰键',
        group: 0,
        choices: ['none', 'Shift', 'Alt', 'Control', 'Meta'],
    },
    { key: 'modifierAction', label: '修饰键行为', group: 0, choices: ['enable', 'disable'] },
    { key: 'activeNavlinks', label: '菜单快捷键', group: 0 },
    { key: 'newWindows', label: '新窗口打开', group: 0 },
    {
        key: 'linksNewWindow',
        label: '指定新窗口操作',
        group: 0,
        hint: '未开启「新窗口打开」时，勾选的操作将在新标签页打开',
    },
    {
        key: 'structure',
        label: '布局',
        group: 1,
        choices: ['shortmenus', 'menus', 'original', 'lite'],
    },
    { key: 'maxWidth', label: '最大宽度（像素）', group: 1, min: 240 },
    { key: 'simplifyMainLink', label: '简化标题', group: 1 },
    { key: 'navLinks', label: '显示导航操作', group: 1 },
    { key: 'actionsMenu', label: '显示操作按钮', group: 1 },
    { key: 'setupMenu', label: '显示设置按钮', group: 1 },
    { key: 'navLinkSeparator', label: '经典布局分隔符', group: 1 },
    { key: 'summaryData', label: '显示页面统计', group: 1 },
    { key: 'lastModified', label: '显示编辑时间', group: 1 },
    { key: 'previews', label: '启用预览', group: 2 },
    { key: 'simplePopups', label: '简单弹窗', group: 2 },
    { key: 'maxPreviewSentences', label: '最多句数', group: 2, min: 1 },
    { key: 'maxPreviewCharacters', label: '最多字符数', group: 2, min: 1 },
    { key: 'previewFirstParOnly', label: '仅首段', group: 2 },
    { key: 'previewCutHeadings', label: '遇到标题时截断', group: 2 },
    { key: 'previewKillTemplates', label: '隐藏模板', group: 2 },
    { key: 'previewRawTemplates', label: '原始模板文本', group: 2 },
    { key: 'previewButton', label: '手动加载预览', group: 2 },
    { key: 'previewButtonEvent', label: '加载方式', group: 2, choices: ['click', 'mouseover'] },
    { key: 'images', label: '显示图片', group: 2 },
    { key: 'imagePopupsForImages', label: '预览文件链接', group: 2 },
    { key: 'neverGetThumbs', label: '禁用缩略图', group: 2 },
    {
        key: 'imageLayout',
        label: '预览图位置',
        group: 2,
        choices: ['side', 'inline'],
        hint: '右侧大图会在弹窗右侧独立分栏显示；行内缩略图嵌在正文右上角',
    },
    {
        key: 'thumbAction',
        label: '缩略图操作',
        group: 2,
        choices: ['imagepage', 'fullsize', 'toggle'],
    },
    {
        key: 'imageSize',
        label: '缩略图宽度',
        group: 2,
        min: 16,
        hint: '行内缩略图模式下的图片宽度（像素）',
    },
    {
        key: 'imageSizeLarge',
        label: '大图宽度',
        group: 2,
        min: 16,
        hint: '右侧大图栏宽度，或行内缩略图放大后的宽度（像素）',
    },
    { key: 'imageLinks', label: '文件使用情况', group: 2 },
    { key: 'categoryMembers', label: '分类成员', group: 2 },
    { key: 'userInfo', label: '用户信息', group: 2 },
    { key: 'showGender', label: '显示性别', group: 2 },
    { key: 'previewHistory', label: '历史记录预览', group: 3 },
    { key: 'historyPreviewLimit', label: '历史显示条数', group: 3, min: 1 },
    { key: 'contribsPreviewLimit', label: '贡献显示条数', group: 3, min: 1 },
    { key: 'historyLimit', label: '历史查询条数', group: 3, min: 1 },
    { key: 'historicalLinks', label: '历史版本导航', group: 3 },
    { key: 'previewDiffs', label: '差异预览', group: 3 },
    { key: 'diffMaxLines', label: '差异最大行数', group: 3, min: 1 },
    { key: 'diffContextLines', label: '上下文行数', group: 3, min: 0 },
    { key: 'diffContextCharacters', label: '上下文字符数', group: 3, min: 0 },
    { key: 'diffDates', label: '显示版本日期', group: 3 },
    { key: 'lastEditLink', label: '最近编辑链接', group: 3 },
    { key: 'adminLinks', label: '管理操作', group: 4 },
    { key: 'appendRedirNavLinks', label: '重定向目标操作', group: 4 },
    {
        key: 'editCounterTool',
        label: '编辑统计工具',
        group: 4,
        choices: ['supercount', 'xtools', 'custom'],
    },
    {
        key: 'editCounterUrl',
        label: '统计地址',
        group: 4,
        hint: '需以 https:// 开头，$1 会替换为用户名',
        placeholder: 'https://example.org/user/$1',
        codeInput: true,
    },
    { key: 'minorReverts', label: '回退标为小编辑', group: 4 },
    { key: 'revertSummaryPrompt', label: '回退前编辑摘要', group: 4 },
    { key: 'revertSummary', label: '回退摘要', group: 4, hint: '占位符：%s 为目标版本编号' },
    {
        key: 'revertToPreviousSummary',
        label: '回退到上一版摘要',
        group: 4,
        hint: '占位符：%s 为目标版本编号',
    },
    {
        key: 'extendedRevertSummary',
        label: '详细回退摘要',
        group: 4,
        hint: '占位符：$1 时间，$2 用户，$3 版本编号',
    },
    {
        key: 'queriedRevertSummary',
        label: '指定版本回退摘要',
        group: 4,
        hint: '占位符：$1 版本编号，$2 时间，$3 用户',
    },
    {
        key: 'queriedRevertToPreviousSummary',
        label: '指定上一版摘要',
        group: 4,
        hint: '占位符：$1 版本编号',
    },
    { key: 'lazyPreviews', label: '延迟渲染', group: 5 },
    {
        key: 'lazyDownloads',
        label: '延迟下载',
        group: 5,
        hint: '关闭时悬停链接会提前预取预览，打开更快；开启则仅在弹窗显示后才发请求',
    },
    { key: 'allDabsStubs', label: '检测消歧义和小作品', group: 5 },
    {
        key: 'stubRegexp',
        label: '小作品匹配式',
        group: 5,
        hint: '正则表达式，不区分大小写',
        codeInput: true,
    },
    {
        key: 'imageVarsRegexp',
        label: '图片参数匹配式',
        group: 5,
        hint: '用于从模板参数提取图片，正则不区分大小写',
        codeInput: true,
    },
    {
        key: 'locale',
        label: '日期语言',
        group: 5,
        hint: '影响下方时间与日期格式的显示语言和示例',
    },
    { key: 'dateTimeFormatterOptions', label: '完整时间格式', group: 5 },
    { key: 'dateFormatterOptions', label: '日期格式', group: 5 },
    { key: 'timeFormatterOptions', label: '时间格式', group: 5 },
    { key: 'debugging', label: '调试信息', group: 5 },
];
