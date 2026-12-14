import { completedNavpopTask, insertPreview, pendingNavpopTask, setupTooltips } from './actions';
import { log, setupDebugging } from './debug';
import { registerDiffPreviewDeps } from './diffpreview';
import { registerLinkHelpers } from './links';
import { posCheckerHook } from './mouseout';
import { nsRe, nsReImage, setInterwiki, setNamespaces, setRedirs } from './namespaces';
import { Navpopup } from './navpopup';
import { getValueOf, setOptions } from './options';
import { defaultPopupFilters, getPageInfo } from './pageinfo';
import { registerQueryPreviewDeps } from './querypreview';
import { pg } from './state';
import { initStrings } from './strings';
import { initStructures } from './structures';
import { literalizeRegex } from './tools';
import type { PopupContainerElement, SpecialPageAlias } from './types';

export const getMwApi = (): mw.Api => {
    if (!pg.api.client) {
        pg.api.userAgent = `Navigation popups/1.0 (${mw.config.get('wgServerName')})`;
        pg.api.client = new mw.Api({
            ajax: {
                headers: {
                    'Api-User-Agent': pg.api.userAgent,
                },
            },
        });
    }
    return pg.api.client;
};

const setSiteInfo = (): void => {
    pg.wiki.hostname = window.popupLocalDebug ? 'en.wikipedia.org' : location.hostname;
    pg.wiki.wikimedia =
        /(wiki([pm]edia|source|books|news|quote|versity|species|voyage|data)|metawiki|wiktionary|mediawiki)[.]org/.test(
            pg.wiki.hostname,
        );
    pg.wiki.wikia = /[.]wikia[.]com$/i.test(pg.wiki.hostname);
    pg.wiki.isLocal = /^localhost/.test(pg.wiki.hostname);
    pg.wiki.commons =
        pg.wiki.wikimedia && pg.wiki.hostname !== 'commons.wikimedia.org'
            ? 'commons.wikimedia.org'
            : null;
    pg.wiki.lang = mw.config.get('wgContentLanguage');
    const port = location.port ? `:${location.port}` : '';
    pg.wiki.sitebase = `${pg.wiki.hostname}${port}`;
};

const setTitleBase = (): void => {
    const protocol = window.popupLocalDebug ? 'http:' : location.protocol;
    pg.wiki.articlePath = mw.config.get('wgArticlePath').replace(/\/\$1/, '');
    pg.wiki.botInterfacePath = mw.config.get('wgScript');
    pg.wiki.APIPath = `${mw.config.get('wgScriptPath')}/api.php`;

    const titletail = `${pg.wiki.botInterfacePath}?title=`;
    pg.wiki.titlebase = `${protocol}//${pg.wiki.sitebase}${titletail}`;
    pg.wiki.wikibase = `${protocol}//${pg.wiki.sitebase}${pg.wiki.botInterfacePath}`;
    pg.wiki.apiwikibase = `${protocol}//${pg.wiki.sitebase}${pg.wiki.APIPath}`;
    pg.wiki.articlebase = `${protocol}//${pg.wiki.sitebase}${pg.wiki.articlePath}`;
    pg.wiki.commonsbase = pg.wiki.commons
        ? `${protocol}//${pg.wiki.commons}${pg.wiki.botInterfacePath}`
        : '';
    pg.wiki.apicommonsbase = pg.wiki.commons
        ? `${protocol}//${pg.wiki.commons}${pg.wiki.APIPath}`
        : '';
    pg.re.basenames = new RegExp(
        `^(${[pg.wiki.titlebase, pg.wiki.articlebase].map(literalizeRegex).join('|')})`,
    );
};

const fetchSpecialPageNames = (): JQuery.Promise<unknown> =>
    getMwApi()
        .get({
            action: 'query',
            meta: 'siteinfo',
            siprop: 'specialpagealiases',
            formatversion: 2,
            uselang: 'content',
            maxage: 3600,
        })
        .then((data: { query?: { specialpagealiases?: Array<SpecialPageAlias> } }) => {
            pg.wiki.specialpagealiases = data.query?.specialpagealiases ?? [];
        });

const buildSpecialPageGroup = (specialPageObj: SpecialPageAlias): string => {
    const variants: Array<string> = [
        mw.util.escapeRegExp(specialPageObj.realname),
        mw.util.escapeRegExp(encodeURI(specialPageObj.realname)),
    ];
    for (const alias of specialPageObj.aliases) {
        variants.push(mw.util.escapeRegExp(alias));
        variants.push(mw.util.escapeRegExp(encodeURI(alias)));
    }
    return variants.join('|');
};

const setRegexps = (): void => {
    const reStart = '[^:]*://';
    const preTitles =
        `(?:${literalizeRegex(mw.config.get('wgScript'))}|${literalizeRegex(mw.config.get('wgScriptPath'))}/(?:index[.]php|wiki[.]phtml))` +
        `[?]title=|${literalizeRegex(`${pg.wiki.articlePath ?? ''}/`)}`;
    const reEnd = `(${preTitles})([^&?#]*)[^#]*(?:#(.+))?`;
    pg.re.main = new RegExp(`${reStart}${literalizeRegex(pg.wiki.sitebase ?? '')}${reEnd}`);

    const sp = nsRe(pg.nsSpecialId);
    pg.re.urlNoPopup = new RegExp(`((title=|/)${sp}(?:%3A|:)|section=[0-9]|^#$)`);

    for (const specialpage of pg.wiki.specialpagealiases ?? []) {
        const group = buildSpecialPageGroup(specialpage);
        if (specialpage.realname === 'Contributions') {
            pg.re.contribs = new RegExp(
                `(title=|/)${sp}(?:%3A|:)(?:${group})(&target=|/|/${nsRe(pg.nsUserId)}:)(.*)`,
                'i',
            );
        } else if (specialpage.realname === 'Diff') {
            pg.re.specialdiff = new RegExp(`/${sp}(?:%3A|:)(?:${group})/([^?#]*)`, 'i');
        } else if (specialpage.realname === 'Emailuser') {
            pg.re.email = new RegExp(
                `(title=|/)${sp}(?:%3A|:)(?:${group})(&target=|/|/(?:${nsRe(pg.nsUserId)}:)?)(.*)`,
                'i',
            );
        } else if (specialpage.realname === 'Whatlinkshere') {
            pg.re.backlinks = new RegExp(
                `(title=|/)${sp}(?:%3A|:)(?:${group})(&target=|/)([^&]*)`,
                'i',
            );
        }
    }

    const im = nsReImage();
    pg.re.image = new RegExp(
        `(^|\\[\\[)${im}: *([^|\\]]*[^|\\] ])([^0-9\\]]*([0-9]+) *px)?|(?:\\n *[|]?|[|]) *(${getValueOf<string>('popupImageVarsRegexp')}) *= *(?:\\[\\[ *)?(?:${im}:)?([^|]*?)(?:\\]\\])? *[|]? *\\n`,
        'img',
    );
    pg.re.imageBracketCount = 6;
    pg.re.category = new RegExp(`\\[\\[${nsRe(pg.nsCategoryId)}: *([^|\\]]*[^|\\] ]) *`, 'i');
    pg.re.categoryBracketCount = 1;
    pg.re.ipUser =
        /^(?::(?::|(?::[0-9A-Fa-f]{1,4}){1,7})|[0-9A-Fa-f]{1,4}(?::[0-9A-Fa-f]{1,4}){0,6}::|[0-9A-Fa-f]{1,4}(?::[0-9A-Fa-f]{1,4}){7})|(((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9]))$/;
    pg.re.stub = new RegExp(getValueOf<string>('popupStubRegexp'), 'im');
    pg.re.oldid = /[?&]oldid=([^&]*)/;
    pg.re.diff = /[?&]diff=([^&]*)/;
};

const setMisc = (): void => {
    pg.current.link = null;
    pg.current.links = [];
    pg.current.linksHash = {};
    pg.cache.pages = [];
    pg.timer.checkPopupPosition = null;
    pg.counter.loop = 0;
    pg.idNumber = 0;
    pg.misc.decodeExtras = [
        { from: '%2C', to: ',' },
        { from: '_', to: ' ' },
        { from: '%24', to: '$' },
        { from: '%26', to: '&' },
    ];
};

let setupCompleted = false;

export const setupPopups = (callback?: () => void): void => {
    if (setupCompleted) {
        callback?.();
        return;
    }

    void mw.loader
        .using([
            'mediawiki.util',
            'mediawiki.api',
            'mediawiki.user',
            'user.options',
            'mediawiki.jqueryMsg',
        ])
        .then(fetchSpecialPageNames)
        .then(() => {
            setupDebugging();
            initStrings();
            setSiteInfo();
            setTitleBase();
            setOptions(defaultPopupFilters);
            initStructures();
            setNamespaces();
            setInterwiki();
            setRegexps();
            setRedirs();
            setMisc();

            registerLinkHelpers(getMwApi, () => {
                setupTooltips(null, true);
            });
            registerQueryPreviewDeps({
                pendingTask: pendingNavpopTask,
                completedTask: completedNavpopTask,
                insertPreview,
                getApi: getMwApi,
                getPageInfo,
            });
            registerDiffPreviewDeps({
                pendingTask: pendingNavpopTask,
                completedTask: completedNavpopTask,
                getApi: getMwApi,
            });

            setupTooltips(null);
            log('In setupPopups(), just called setupTooltips()');
            Navpopup.tracker.enable();

            setupCompleted = true;
            callback?.();
        });
};

export const runPopups = (): void => {
    if (document.readyState === 'complete') {
        setupPopups();
    } else {
        $(window).on('load', () => {
            setupPopups();
        });
    }

    let once = true;
    const dynamicContentHandler = ($content: JQuery): void => {
        if ($content.attr('id') === 'mw-content-text' && once) {
            once = false;
            return;
        }

        const doIt = (): void => {
            for (const link of pg.current.links) {
                const navpop = link.navpopup as Navpopup | undefined;
                if (navpop?.isVisible()) {
                    Navpopup.tracker.addHook(posCheckerHook(navpop));
                }
            }
            $content.each((_, el) => {
                (el as PopupContainerElement).ranSetupTooltipsAlready = false;
                setupTooltips(el);
            });
        };

        setupPopups(doIt);
    };

    mw.hook('wikipage.content').add(dynamicContentHandler);
    mw.hook('ext.echo.overlay.beforeShowingOverlay').add(($overlay: JQuery) => {
        dynamicContentHandler($overlay.find('.mw-echo-state'));
    });
};
