import type { PopupGlobals } from './types';

export const pg: PopupGlobals = {
    api: {},
    re: {},
    ns: {},
    nsSpecialId: -1,
    nsMainspaceId: 0,
    nsImageId: 6,
    nsUserId: 2,
    nsUsertalkId: 3,
    nsCategoryId: 14,
    nsTemplateId: 10,
    string: {},
    wiki: {},
    user: {},
    misc: {},
    option: {},
    optionDefault: {},
    flag: {},
    cache: {
        pages: [],
    },
    structures: {},
    timer: {
        checkPopupPosition: null,
    },
    counter: {
        loop: 0,
    },
    current: {
        link: null,
        links: [],
        linksHash: {},
    },
    idNumber: 0,
    escapeQuotesHTML: (text: string): string =>
        text
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;'),
    unescapeQuotesHTML: (html: string): string => {
        const txt = document.createElement('textarea');
        txt.innerHTML = html;
        return txt.value;
    },
};

let popupsLoaded = false;

export const shouldBailDuplicateLoad = (): boolean => {
    if (popupsLoaded || document.documentElement?.dataset['popupsLoaded']) {
        return true;
    }
    popupsLoaded = true;
    if (document.documentElement) {
        document.documentElement.dataset['popupsLoaded'] = '1';
    }
    return false;
};
