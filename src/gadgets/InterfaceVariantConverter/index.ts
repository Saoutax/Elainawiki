import { createApp, h, ref } from 'vue';
import { getVariantBasePage } from './variant-save.js';
import VariantDialog from './VariantDialog.vue';
import { extractParsedStar } from './wikitext.js';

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

export interface AivcConfig {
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

// WARNING: This script would break if source wikitext contains <pre> tags, won't fix.
$(() =>
    (async () => {
        const { wgPageName, wgUserName, wgRevisionId } = mw.config.get([
            'wgPageName',
            'wgUserName',
            'wgRevisionId',
        ]);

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

        const basepage = getVariantBasePage(wgPageName, [
            ...lrAivc.main,
            ...Object.keys(lrAivc.dependent),
        ]);

        let prepopContent = '';
        let sourceRevision: number | undefined;
        if (lrAivc.autoPopulate) {
            try {
                const result: unknown = await api.get({
                    action: 'parse',
                    assertuser: wgUserName ?? undefined,
                    oldid: wgRevisionId,
                    prop: 'wikitext',
                });
                prepopContent = extractParsedStar(result, 'wikitext');
                sourceRevision = wgRevisionId;
            } catch {
                /* silent */
            }
        }

        const root = document.createElement('div');
        document.body.append(root);
        const open = ref(false);
        createApp({
            setup: () => () =>
                h(VariantDialog, {
                    open: open.value,
                    config: lrAivc,
                    prepopContent,
                    basepage,
                    pageName: wgPageName,
                    user: wgUserName ?? undefined,
                    sourceRevision,
                    onClose: () => {
                        open.value = false;
                    },
                }),
        }).mount(root);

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
                open.value = true;
            });
        }
    })(),
);
