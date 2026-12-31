import type { PortletLinkOptions } from 'types-mediawiki/mw/util';

// Older user scripts still call the global alias with positional arguments.
const addPortletLink = (
    portletId: string,
    ...args:
        | [options: PortletLinkOptions]
        | [
              href: string,
              text: string,
              id?: string,
              tooltip?: string,
              accesskey?: string,
              nextnode?: PortletLinkOptions['nextnode'],
          ]
): HTMLLIElement | null => {
    if (args.length === 1) {
        return mw.util.addPortletLink(portletId, args[0]);
    }
    const [href, text, id, tooltip, accesskey, nextnode] = args;
    return mw.util.addPortletLink(portletId, { href, text, id, tooltip, accesskey, nextnode });
};

declare global {
    interface Window {
        wgUXS: typeof wgUXS;
        wgULS: typeof wgULS;
        wgUVS: typeof wgUVS;
        libPrefixNumber: typeof libPrefixNumber;
        libGetPageNames: typeof libGetPageNames;
        wgGetEditRequestPreload: typeof wgGetEditRequestPreload;
        addPortletLink?: typeof addPortletLink;
        getURLParamValue?: typeof mw.util.getParamValue;
        hasClass?: (element: JQuery.Selector | HTMLElement | JQuery, className: string) => boolean;
        importScriptCallback?: (page: string, ready?: () => void) => Promise<void>;
        importScriptURICallback?: (page: string, ready?: () => void) => Promise<void>;
    }
}

window.wgUXS = <T = string>(
    wg: string,
    hans: T,
    hant?: T,
    cn?: T,
    tw?: T,
    hk?: T,
    sg?: T,
    zh?: T,
    mo?: T,
    my?: T,
): T => {
    const ret: Record<string, T | undefined> = {
        zh: zh ?? hans ?? hant ?? cn ?? tw ?? hk ?? sg ?? mo ?? my,
        'zh-hans': hans ?? cn ?? sg ?? my,
        'zh-hant': hant ?? tw ?? hk ?? mo,
        'zh-cn': cn ?? hans ?? sg ?? my,
        'zh-sg': sg ?? hans ?? cn ?? my,
        'zh-my': my ?? hans ?? sg ?? cn,
        'zh-tw': tw ?? hant ?? hk ?? mo,
        'zh-hk': hk ?? hant ?? mo ?? tw,
        'zh-mo': mo ?? hant ?? hk ?? tw,
    };
    return ret[wg] ?? zh ?? hans ?? hant ?? cn ?? tw ?? hk ?? sg ?? mo ?? my ?? hans; // 保證每一語言有值
};

window.wgULS = <T = string>(
    hans: T,
    hant?: T,
    cn?: T,
    tw?: T,
    hk?: T,
    sg?: T,
    zh?: T,
    mo?: T,
    my?: T,
): T => window.wgUXS(mw.config.get('wgUserLanguage'), hans, hant, cn, tw, hk, sg, zh, mo, my);

window.wgUVS = <T = string>(
    hans: T,
    hant?: T,
    cn?: T,
    tw?: T,
    hk?: T,
    sg?: T,
    zh?: T,
    mo?: T,
    my?: T,
): T => window.wgUXS(mw.config.get('wgUserVariant') ?? '', hans, hant, cn, tw, hk, sg, zh, mo, my);

/**
 * Map addPortletLink to mw.util
 *
 * @deprecated Use mw.util.addPortletLink instead.
 */
mw.log.deprecate(window, 'addPortletLink', addPortletLink, 'Use mw.util.addPortletLink() instead');

/**
 * Extract a URL parameter from the current URL
 *
 * @deprecated Use mw.util.getParamValue with proper escaping
 */
mw.log.deprecate(
    window,
    'getURLParamValue',
    (...args: Parameters<typeof mw.util.getParamValue>) => mw.util.getParamValue(...args),
    'Use mw.util.getParamValue() instead',
);

/**
 * Test if an element has a certain class
 *
 * @deprecated Use $(element).hasClass() instead.
 */
mw.log.deprecate(
    window,
    'hasClass',
    (element: JQuery.Selector | HTMLElement | JQuery, className: string) =>
        (typeof element === 'string'
            ? $(element)
            : element instanceof HTMLElement
              ? $(element)
              : element
        ).hasClass(className),
    'Use jQuery#hasClass instead',
);

mw.log.deprecate(
    window,
    'importScriptCallback',
    (page: string, ready?: () => void) =>
        libCachedCode
            .injectCachedCode(
                `${mw.config.get('wgServer')}${mw.config.get('wgScript')}?title=${mw.util.wikiUrlencode(page)}&action=raw&ctype=text/javascript`,
                'script',
            )
            .then(ready),
    'Use `await libCachedCode.injectCachedCode(page, "script")` instead',
);

mw.log.deprecate(
    window,
    'importScriptURICallback',
    (page: string, ready?: () => void) =>
        libCachedCode.injectCachedCode(page, 'script').then(ready),
    'Use `await libCachedCode.injectCachedCode(page, "script")` instead',
);

window.libPrefixNumber = (num: number | string, length = 2): string =>
    `${num}`.padStart(length, '0');

const { wgNamespaceNumber, wgNamespaceIds } = mw.config.get([
    'wgNamespaceNumber',
    'wgNamespaceIds',
]);

window.libGetPageNames = (): LibPageNames => {
    const result: LibPageNames = {
        talkPage: false,
        basePageName: false,
    };
    const ns: string[] = [];
    const talkNamespaceNumber =
        wgNamespaceNumber < 0 || wgNamespaceNumber % 2 === 1 ? Number.NaN : wgNamespaceNumber + 1;
    let talkns = '';
    for (const [k, v] of Object.entries(wgNamespaceIds)) {
        if (v === wgNamespaceNumber) {
            ns.push(k);
        }
        if (!talkns && v === talkNamespaceNumber) {
            talkns = k;
        }
    }
    if (ns.length === 0) {
        return result;
    }
    let page = mw.config.get('wgPageName');
    const pageToLowerCase = page.toLowerCase();
    for (const n of ns) {
        const nsPrefix = `${n.toLowerCase()}:`;
        if (pageToLowerCase.startsWith(nsPrefix)) {
            const escapedNs = mw.util.escapeRegExp(n);
            page = page.replace(new RegExp(`^${escapedNs}:`, 'i'), '');
            break;
        }
    }
    result.basePageName = page;
    if (talkns) {
        result.talkPage = `${talkns}:${page}`;
    }
    return result;
};

window.wgGetEditRequestPreload = (
    pageName = mw.config.get('wgPageName'),
    basePageName = window.libGetPageNames().basePageName,
): string =>
    basePageName !== false && /^MediaWiki:Conversiontable\/zh-[a-z]+$/.test(pageName)
        ? `Template:编辑请求/${basePageName}`
        : 'Template:编辑请求/comment';
