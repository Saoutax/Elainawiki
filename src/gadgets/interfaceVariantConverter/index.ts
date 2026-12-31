import { prepareVariantSave } from './variant-save.js';

declare global {
    interface Window {
        lr_aivc?: Partial<AivcConfig>;
        InPageEdit?: {
            quickDiff?: (options: {
                fromtitle: string;
                totext: string;
                pageName: string;
                isPreview: boolean;
            }) => void;
        };
        OpenCC?: OpenCCNamespace;
    }
}

interface OpenCCNamespace {
    Converter: (options: { from: string; to: string }) => (text: string) => string;
}

declare const OpenCC: OpenCCNamespace;

interface AivcConfig {
    main: string[];
    dependent: Record<string, string>;
    noteTA: Record<string, string>;
    autoPopulate: boolean;
    useOpenCC: boolean;
    manualAction: Record<string, ((text: string) => string) | undefined>;
    watchlist: string;
    noteTAStr?: string;
    dependentInv?: Record<string, string[]>;
}

interface AivcDialogData {
    config: AivcConfig;
    prepopContent: string;
}

interface AivcDialogConfig extends OO.ui.ProcessDialog.ConfigOptions {
    data: AivcDialogData;
}

const toParams = (obj: Record<string, string>): string =>
    Object.entries(obj)
        .map(([k, v]) => `${k}=${v}`)
        .join('|');

const extractParsedStar = (result: unknown, key: 'wikitext' | 'text'): string => {
    if (typeof result !== 'object' || result === null || !('parse' in result)) {
        return '';
    }
    const { parse } = result;
    if (typeof parse !== 'object' || parse === null || !(key in parse)) {
        return '';
    }
    const field = Reflect.get(parse, key);
    if (typeof field !== 'object' || field === null || !('*' in field)) {
        return '';
    }
    const star = Reflect.get(field, '*');
    return typeof star === 'string' ? star : '';
};

// WARNING: This script would break if source wikitext contains <pre> tags, won't fix.
$(() =>
    (async () => {
        const { wgPageName, wgUserName, wgArticleId } = mw.config.get([
            'wgPageName',
            'wgUserName',
            'wgArticleId',
        ]);

        const basepage = wgPageName.replace(/\/.*?$/, '');
        const api = new mw.Api();

        const lrAivc: AivcConfig = {
            main: ['zh-cn', 'zh-tw', 'zh-hk'],
            dependent: {
                '(main)': 'zh-cn',
                'zh-hans': 'zh-cn',
                'zh-hant': 'zh-tw',
            },
            noteTA: { G1: 'MediaWiki' },
            autoPopulate: true,
            useOpenCC: true,
            manualAction: {
                'zh-hk': t => t.replace(/户/g, '戶'),
                'zh-tw': t => t.replace(/名稱空間/g, '命名空間').replace(/記憶體/g, '內存'),
            },
            watchlist: 'nochange',
            ...window.lr_aivc,
        };

        let prepopContent = '';
        if (lrAivc.autoPopulate) {
            try {
                const result: unknown = await api.get({
                    action: 'parse',
                    assertuser: wgUserName ?? undefined,
                    pageid: wgArticleId,
                    prop: 'wikitext',
                });
                prepopContent = extractParsedStar(result, 'wikitext');
            } catch {
                /* silent */
            }
        }

        const variantPage = (variant: string): string =>
            variant === '(main)' ? basepage : `${basepage}/${variant}`;

        const REGEXP = {
            lcMarker: /-{([\s\S]*?)}-/g,
            lcMarkerEsc: /-\\{([\s\S]*?)}\\-/g,
            nowiki: /<nowiki>([\s\S]*?)<\/nowiki>/g,
            link: /\[\[([\s\S]*?)(?:#([\s\S]*?))?(\|[\s\S]*?)?\]\]/g,
            extLink: /([^[])\[([^[]+?)( [\s\S]+?)?\]([^\]])/g,
            template: /\{\{([\s\S]*?)\}\}/g,
            htmlEntity: /&([a-zA-Z0-9#]+);/g,
            noOCC: /<!--noOCC-->([\s\S]*?)<!--\/noOCC-->/gi,
        };

        const escapeWikitext = (original: string): { replaced: string; mappings: string[] } => {
            const nowikis: string[] = [];
            const mappings: string[] = [];
            const push = (val: string): number => mappings.push(val) - 1;

            let t = original;

            // Preserve LC markers (including those within nowiki)
            t = t.replace(REGEXP.lcMarker, (_, c: string) => `-\\{${c}}\\-`);

            // Strip nowiki temporarily
            t = t.replace(
                REGEXP.nowiki,
                (_, c: string) => `<nowiki>${nowikis.push(c) - 1}</nowiki>`,
            );

            // Replace link targets / anchors with IDs
            t = t.replace(
                REGEXP.link,
                (match, target: string, anchor: string | undefined, text: string | undefined) =>
                    anchor || text
                        ? `[[${text ? push(target) : target}${anchor ? `#${push(anchor)}` : ''}${text ?? ''}]]`
                        : match,
            );

            // Replace external link targets with IDs
            t = t.replace(
                REGEXP.extLink,
                (_, before: string, target: string, text: string | undefined, after: string) =>
                    `${before}[${push(target)}${text ?? ''}]${after}`,
            );

            // Replace template names and named-parameter keys with IDs
            t = t.replace(REGEXP.template, (_, params: string) => {
                const [name = '', ...parts] = params.split('|');
                push(name);
                const restored = parts.reduce(
                    (acc, param) => {
                        const eqIdx = param.indexOf('=');
                        return eqIdx === -1
                            ? `${acc}|${param}`
                            : `${acc}|${push(param.slice(0, eqIdx))}=${param.slice(eqIdx + 1)}`;
                    },
                    `{{${mappings.length - 1}`,
                );
                return `${restored}}}`;
            });

            // Replace LC markers with IDs
            t = t.replace(
                REGEXP.lcMarkerEsc,
                (_, c: string | undefined) => `-\\{${push(c ?? '')}}\\-`,
            );

            // Replace HTML entities with IDs
            t = t.replace(REGEXP.htmlEntity, (_, e: string) => `&${push(e)};`);

            // Restore nowiki
            t = t.replace(
                REGEXP.nowiki,
                (_, i: string) => `<nowiki><nowiki>${nowikis[Number(i)] ?? ''}</nowiki></nowiki>`,
            );

            return { replaced: t, mappings };
        };

        const restoreWikitext = (original: string, mappings: string[]): string => {
            const nowikis: string[] = [];
            let t = original;

            // Strip nowiki temporarily
            t = t.replace(
                REGEXP.nowiki,
                (_, c: string) => `<nowiki>${nowikis.push(c) - 1}</nowiki>`,
            );

            // Restore HTML entities
            t = t.replace(REGEXP.htmlEntity, (_, i: string) => `&${mappings[Number(i)] ?? i};`);

            // Restore template names and named-parameter keys
            t = t.replace(REGEXP.template, (_, params: string) => {
                const [nameIdx = '', ...parts] = params.split('|');
                const restored = parts.reduce(
                    (acc, param) => {
                        const eqIdx = param.indexOf('=');
                        return eqIdx === -1
                            ? `${acc}|${param}`
                            : `${acc}|${mappings[Number(param.slice(0, eqIdx))] ?? ''}=${param.slice(eqIdx + 1)}`;
                    },
                    `{{${mappings[Number(nameIdx)] ?? ''}`,
                );
                return `${restored}}}`;
            });

            // Restore external link targets
            t = t.replace(
                REGEXP.extLink,
                (_, before: string, target: string, text: string | undefined, after: string) =>
                    `${before}[${mappings[Number(target)] ?? target}${text ?? ''}]${after}`,
            );

            // Restore link targets
            t = t.replace(
                REGEXP.link,
                (match, target: string, anchor: string | undefined, text: string | undefined) =>
                    anchor || text
                        ? `[[${text ? (mappings[Number(target)] ?? target) : target}${anchor && mappings[Number(anchor)] ? `#${mappings[Number(anchor)]}` : ''}${text ?? ''}]]`
                        : match,
            );

            // Restore nowiki
            t = t.replace(
                REGEXP.nowiki,
                (_, i: string) => `<nowiki>${nowikis[Number(i)] ?? ''}</nowiki>`,
            );

            // Restore LC markers
            t = t.replace(REGEXP.lcMarkerEsc, (_, i: string) => `-{${mappings[Number(i)] ?? i}}-`);

            return t;
        };

        class AIVCWindow extends OO.ui.ProcessDialog {
            static override static = {
                ...OO.ui.ProcessDialog.static,
                tagName: 'div',
                name: 'lr-aivc',
                title: wgULS('自动繁简转换工具', '自動繁簡轉換工具'),
                actions: [
                    {
                        action: 'cancel',
                        label: '取消',
                        flags: ['safe', 'close', 'destructive'],
                        modes: ['config'],
                    },
                    {
                        action: 'continue',
                        label: wgULS('继续', '繼續'),
                        flags: ['primary', 'progressive'],
                        modes: ['config'],
                    },
                    {
                        action: 'back',
                        label: '返回',
                        flags: ['safe', 'back'],
                        modes: ['confirm'],
                    },
                    {
                        action: 'submit',
                        label: wgULS('确认', '確認'),
                        flags: ['primary', 'progressive'],
                        modes: ['confirm'],
                    },
                ],
            };

            declare $body: JQuery;
            declare actions: OO.ui.ActionSet;
            private readonly config: AivcConfig;
            private readonly prepopContent: string;
            private configPanel!: OO.ui.PanelLayout;
            private confirmPanel!: OO.ui.PanelLayout;
            private ogText!: OO.ui.MultilineTextInputWidget;
            private mainVariants!: OO.ui.TextInputWidget;
            private depVariants!: OO.ui.TextInputWidget;
            private noteTAParams!: OO.ui.TextInputWidget;
            private occCheckbox!: OO.ui.CheckboxInputWidget;
            private stackLayout!: OO.ui.StackLayout;
            private savePreview?: Awaited<ReturnType<typeof prepareVariantSave>>;
            private textInputs: Record<string, OO.ui.MultilineTextInputWidget> = {};

            constructor({ data, ...config }: AivcDialogConfig) {
                super({ data, ...config });
                this.config = data.config;
                this.prepopContent = data.prepopContent;
            }

            override initialize(): this {
                super.initialize();

                this.configPanel = this.#makePanel();
                this.confirmPanel = this.#makePanel();

                this.ogText = new OO.ui.MultilineTextInputWidget({
                    value: this.prepopContent,
                    autosize: true,
                });
                this.mainVariants = new OO.ui.TextInputWidget({
                    value: this.config.main.join(';'),
                });
                this.depVariants = new OO.ui.TextInputWidget({
                    value: Object.entries(this.config.dependent)
                        .map(([k, v]) => `${k}:${v}`)
                        .join(';'),
                });
                this.noteTAParams = new OO.ui.TextInputWidget({
                    value: toParams(this.config.noteTA),
                });
                this.occCheckbox = new OO.ui.CheckboxInputWidget({
                    selected: this.config.useOpenCC,
                });

                this.configPanel.$element.append(
                    this.#field(this.ogText, wgULS('原始内容', '原始內容'), 'top'),
                    this.#field(this.mainVariants, wgULS('主要变体', '主要變体'), 'top'),
                    this.#field(this.depVariants, wgULS('依赖变体', '依賴變体'), 'top'),
                    this.#field(this.noteTAParams, wgULS('NoteTA参数', 'NoteTA參數'), 'top'),
                    this.#field(this.occCheckbox, '使用OpenCC', 'inline'),
                );

                this.stackLayout = new OO.ui.StackLayout({
                    items: [this.configPanel, this.confirmPanel],
                });

                this.ogText.connect(this, { resize: () => this.updateSize() });
                this.$body.append(this.stackLayout.$element);
                return this;
            }

            #makePanel(): OO.ui.PanelLayout {
                return new OO.ui.PanelLayout({ scrollable: false, expanded: false, padded: true });
            }

            #field(
                widget: OO.ui.Widget,
                label: string,
                align: 'left' | 'right' | 'top' | 'inline',
            ): JQuery {
                return new OO.ui.FieldLayout(widget, { label, align }).$element;
            }

            #switchTo(mode: string, panel: OO.ui.PanelLayout): void {
                this.actions.setMode(mode);
                this.stackLayout.setItem(panel);
                this.updateSize();
            }

            override getBodyHeight(): number {
                return this.stackLayout.getCurrentItem()?.$element.outerHeight(true) ?? 0;
            }

            override getSetupProcess(data?: unknown): OO.ui.Process {
                return super.getSetupProcess(data).next(() => {
                    this.#switchTo('config', this.configPanel);
                }, this);
            }

            override getReadyProcess(data?: unknown): OO.ui.Process {
                return super.getReadyProcess(data).next(() => {
                    this.ogText.focus();
                }, this);
            }

            override getActionProcess(action: string): OO.ui.Process {
                const handlers: Record<string, (() => Promise<void> | void) | undefined> = {
                    cancel: () => {
                        this.close({ action });
                    },

                    continue: async () => {
                        this.#applyConfigFromUI();

                        if (this.config.main.includes('(main)')) {
                            throw new OO.ui.Error(
                                wgULS('主页面不得作为主要变体', '主頁面不得作為主要變体'),
                            );
                        }
                        this.#buildDependentInv();

                        this.textInputs = {};
                        this.confirmPanel.$element.empty();
                        const targets = [
                            ...this.config.main.map(variant => ({
                                title: variantPage(variant),
                                source: variant,
                                summary: `自动转换自[[${wgPageName}]]`,
                            })),
                            ...Object.entries(this.config.dependent).map(([variant, parent]) => ({
                                title: variantPage(variant),
                                source: parent,
                                summary: `自动转换自[[${wgPageName}]]（同步${parent}）`,
                            })),
                        ];
                        try {
                            this.savePreview = await prepareVariantSave(
                                api,
                                targets,
                                wgUserName ?? undefined,
                                this.config.watchlist,
                            );
                        } catch (error) {
                            console.error('[VariantConverter] Cannot read target revisions', error);
                            throw new OO.ui.Error(
                                wgULS(
                                    '无法读取目标页面版本，未生成预览。',
                                    '無法讀取目標頁面版本，未產生預覽。',
                                ),
                            );
                        }
                        await this.#getVariants(this.ogText.getValue());
                        this.#switchTo('confirm', this.confirmPanel);
                    },

                    back: () => {
                        this.#switchTo('config', this.configPanel);
                    },

                    submit: async () => {
                        if (!this.savePreview) {
                            throw new OO.ui.Error(wgULS('请先生成预览。', '請先產生預覽。'));
                        }
                        const failures = await this.savePreview(source =>
                            this.textInputs[source]?.getValue(),
                        );
                        if (failures.length) {
                            console.warn('[VariantConverter] Failed edits', failures);
                            throw new OO.ui.Error(
                                `${wgULS('未保存的页面（已成功的页面不会重复提交）：', '未儲存的頁面（已成功的頁面不會重複送出）：')}${failures.map(({ title }) => title).join('、')}`,
                            );
                        }
                        this.close({ action });
                        mw.notify('保存成功！', {
                            title: wgULS('自动繁简转换工具', '自動繁簡轉換工具'),
                            type: 'success',
                            tag: 'lr-aivc',
                        });
                        setTimeout(() => location.reload(), 730);
                    },
                };

                const handler = handlers[action];
                if (!handler) {
                    return super.getActionProcess(action);
                }

                return new OO.ui.Process(() => {
                    const deferred = $.Deferred<void>();
                    void (async () => {
                        try {
                            await handler();
                            deferred.resolve();
                        } catch (error) {
                            if (error instanceof OO.ui.Error) {
                                deferred.reject(error);
                                return;
                            }
                            console.error('[VariantConverter] Error:', error);
                            deferred.reject(new OO.ui.Error(String(error)));
                        }
                    })();
                    return deferred.promise();
                }, this);
            }

            #applyConfigFromUI(): void {
                const dependent: Record<string, string> = {};
                for (const entry of this.depVariants.getValue().split(';')) {
                    const [key, value] = entry.split(':');
                    if (key !== undefined && value !== undefined) {
                        dependent[key] = value;
                    }
                }
                Object.assign(this.config, {
                    main: this.mainVariants.getValue().split(';'),
                    dependent,
                    noteTAStr: this.noteTAParams.getValue(),
                    useOpenCC: this.occCheckbox.isSelected(),
                    dependentInv: {},
                });
            }

            #buildDependentInv(): void {
                const dependentInv: Record<string, string[]> = {};
                this.config.dependentInv = dependentInv;

                for (const v of this.config.main) {
                    dependentInv[v] = [v];
                }
                try {
                    for (const [k, v] of Object.entries(this.config.dependent)) {
                        const target = dependentInv[v];
                        if (!target) {
                            throw new Error(`Unknown dependent target: ${v}`);
                        }
                        target.push(k);
                    }
                } catch {
                    console.error(
                        '[VariantConverter] Error: Key not found in dependentInv. Config dump:',
                        this.config,
                    );
                    throw new OO.ui.Error(
                        wgULS('依赖变体格式错误，请检查控制台', '依賴變体格式錯誤，請檢查控制臺'),
                    );
                }
            }

            #addVariant(variant: string, text: string): void {
                const input = new OO.ui.MultilineTextInputWidget({ value: text, autosize: true });
                this.textInputs[variant] = input;
                input.connect(this, { resize: () => this.updateSize() });
                this.confirmPanel.$element.append(this.#field(input, variant, 'top'));

                const quickDiff = window.InPageEdit?.quickDiff;
                if (quickDiff) {
                    const invList = this.config.dependentInv?.[variant] ?? [];
                    const buttons = invList.map(v =>
                        new OO.ui.ButtonWidget({
                            label: `${wgULS('对比', '對比')}${v === '(main)' ? wgULS('主页面', '主頁面') : v}`,
                        }).on('click', () =>
                            quickDiff({
                                fromtitle: variantPage(v),
                                totext: input.getValue(),
                                pageName: variantPage(v),
                                isPreview: true,
                            }),
                        ),
                    );
                    this.confirmPanel.$element.append(
                        new OO.ui.FieldLayout(
                            new OO.ui.Widget({
                                content: [new OO.ui.HorizontalLayout({ items: buttons })],
                            }),
                        ).$element,
                    );
                }
            }

            async #getVariants(original: string): Promise<void> {
                this.confirmPanel.$element.append(
                    `<p>${wgULS('请确认以下转换是否正确', '請確認以下轉換是否正確')}：</p>`,
                );

                if (this.config.useOpenCC && !window.OpenCC) {
                    await libCachedCode.injectCachedCode(
                        'https://fastly.jsdelivr.net/npm/opencc-js@latest',
                        'script',
                    );
                }

                const { replaced, mappings } = escapeWikitext(original);

                await Promise.all(
                    this.config.main
                        .filter(v => v !== '(main)')
                        .map(async variant => {
                            const wikitext = `{{NoteTA|${this.config.noteTAStr ?? ''}}}<pre id="converted">-{}-${replaced}</pre>`;
                            const result: unknown = await api.post({
                                action: 'parse',
                                assertuser: wgUserName ?? undefined,
                                text: wikitext,
                                contentmodel: 'wikitext',
                                prop: 'text',
                                uselang: variant,
                                disablelimitreport: true,
                                pst: true,
                            });

                            const parsed = $($.parseHTML(extractParsedStar(result, 'text')));
                            let converted = parsed.find('#converted').text();

                            if (this.config.useOpenCC) {
                                converted = this.#applyOpenCC(converted, variant);
                            }

                            const final =
                                this.config.manualAction[variant]?.(converted) ?? converted;
                            this.#addVariant(variant, restoreWikitext(final, mappings));
                        }),
                );
            }

            #applyOpenCC(text: string, variant: string): string {
                const occMappings: string[] = [];
                let t = text.replace(
                    REGEXP.noOCC,
                    (_, c: string) => `<!--noOCC-->${occMappings.push(c) - 1}<!--/noOCC-->`,
                );

                const occVariant = variant
                    .replace('hans', 'cn')
                    .replace(/zh-(?:han)?/, '')
                    .replace('tw', 'twp');

                t = OpenCC.Converter({ from: occVariant, to: occVariant })(t);

                return t.replace(
                    REGEXP.noOCC,
                    (_, i: string) => `<!--noOCC-->${occMappings[Number(i)] ?? ''}<!--/noOCC-->`,
                );
            }
        }

        const windowManager = new OO.ui.WindowManager();
        $(document.body).append(windowManager.$element);

        const aivcDialog = new AIVCWindow({
            size: 'large',
            data: { config: lrAivc, prepopContent },
        });
        windowManager.addWindows([aivcDialog]);

        const portletLink = mw.util.addPortletLink('p-cactions', {
            href: '#',
            text: wgULS('自动繁简转换', '自動繁簡轉換'),
            id: 'ca-VariantConverter',
            tooltip: wgULS('自动同步界面消息的繁简版本', '自動同步介面消息的繁簡版本'),
        });
        if (portletLink) {
            $(portletLink).on('click', (e: JQuery.ClickEvent) => {
                e.preventDefault();
                $('#mw-notification-area').appendTo(document.body);
                windowManager.openWindow(aivcDialog);
            });
        }
    })(),
);
