import { errlog } from './debug';
import { diffString, shortenDiffString } from './diff';
import { getPageWithCaching } from './getpage';
import { setPopupTipsAndHTML } from './htmloutput';
import { generalLink } from './links';
import type { Navpopup } from './navpopup';
import { getValueOf } from './options';
import { formattedDateTime } from './querypreview';
import { pg } from './state';
import { popupString, tprintf } from './strings';
import type { Title } from './titles';
import { getJsObj, simplePrintf } from './tools';
import type { PopupDownload } from './types';

interface DiffRevision {
    revid: number;
    timestamp: string;
    slots?: {
        main?: {
            content?: string;
        };
    };
}

interface NavpopWithDiff extends Navpopup {
    diffData?: {
        oldRev: { revid?: number | undefined; revision?: DiffRevision | undefined };
        newRev: { revid?: number | undefined; revision?: DiffRevision | undefined };
    };
}

let pendingTaskFn: ((navpop: Navpopup) => void) | null = null;
let completedTaskFn: ((navpop: Navpopup) => void) | null = null;
let getApiFn: (() => mw.Api) | null = null;

export const registerDiffPreviewDeps = (deps: {
    pendingTask: (navpop: Navpopup) => void;
    completedTask: (navpop: Navpopup) => void;
    getApi: () => mw.Api;
}): void => {
    pendingTaskFn = deps.pendingTask;
    completedTaskFn = deps.completedTask;
    getApiFn = deps.getApi;
};

const stripOuterCommonLines = (
    a: Array<string>,
    b: Array<string>,
    context: number,
): { a: Array<string>; b: Array<string> } => {
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) {
        ++i;
    }
    let j = a.length - 1;
    let k = b.length - 1;
    while (j >= 0 && k >= 0 && a[j] === b[k]) {
        --j;
        --k;
    }
    return {
        a: a.slice(Math.max(0, i - 1 - context), Math.min(a.length + 1, j + context + 1)),
        b: b.slice(Math.max(0, i - 1 - context), Math.min(b.length + 1, k + context + 1)),
    };
};

const diffDatesTableRow = (revision: DiffRevision | undefined, label: string): string => {
    if (!revision) {
        return '';
    }
    const txt = formattedDateTime(new Date(revision.timestamp));
    const revlink =
        generalLink({
            url: `${mw.config.get('wgScript')}?oldid=${revision.revid}`,
            text: label,
            title: label,
        }) ?? label;
    return simplePrintf('<tr><td>%s</td><td>%s</td></tr>', [revlink, txt]);
};

const diffDatesTable = (navpop: NavpopWithDiff): string =>
    '<table class="popup_diff_dates">' +
    diffDatesTableRow(navpop.diffData?.newRev.revision, tprintf('New revision', [])) +
    diffDatesTableRow(navpop.diffData?.oldRev.revision, tprintf('Old revision', [])) +
    '</table>';

const insertDiff = (navpop: NavpopWithDiff): void => {
    const oldContent = navpop.diffData?.oldRev.revision?.slots?.main?.content ?? '';
    const newContent = navpop.diffData?.newRev.revision?.slots?.main?.content ?? '';
    const contextLines = getValueOf<number>('popupDiffContextLines') || 2;
    const maxLines = getValueOf<number>('popupDiffMaxLines') || 100;

    let inner = stripOuterCommonLines(oldContent.split('\n'), newContent.split('\n'), contextLines);
    let truncated = false;
    if (inner.a.length > maxLines || inner.b.length > maxLines) {
        truncated = true;
        inner = stripOuterCommonLines(
            inner.a.slice(0, maxLines),
            inner.b.slice(0, maxLines),
            contextLines,
        );
    }

    let html = '<hr />';
    if (getValueOf<boolean>('popupDiffDates')) {
        html += `${diffDatesTable(navpop)}<hr />`;
    }
    html += shortenDiffString(
        diffString(inner.a.join('\n'), inner.b.join('\n')),
        getValueOf<number>('popupDiffContextCharacters') || 40,
    ).join('<hr />');

    setPopupTipsAndHTML(
        html.split('\n').join('<br>') +
            (truncated
                ? `<hr /><b>${popupString('Diff truncated for performance reasons')}</b>`
                : ''),
        'popupPreview',
        navpop.idNumber,
    );
};

const doneDiff = (download: PopupDownload): void => {
    const navpop = download.owner as NavpopWithDiff | undefined;
    if (!navpop || !navpop.diffData) {
        return;
    }
    completedTaskFn?.(navpop);

    try {
        const jsObj = getJsObj(download.data) as {
            query?: { pages?: Array<{ revisions?: Array<DiffRevision> }> };
        } | null;
        const pages = jsObj?.query?.pages ?? [];
        const revisions = pages.flatMap(p => p.revisions ?? []);
        for (const rev of revisions) {
            if (rev.revid === navpop.diffData.oldRev.revid) {
                navpop.diffData.oldRev.revision = rev;
            } else if (rev.revid === navpop.diffData.newRev.revid) {
                navpop.diffData.newRev.revision = rev;
            }
        }
    } catch {
        errlog('Could not get diff');
    }

    insertDiff(navpop);
};

export const loadDiff = (
    article: Title,
    oldid: string | null,
    diff: string,
    navpop: Navpopup,
): void => {
    const diffNavpop = navpop as NavpopWithDiff;
    diffNavpop.diffData = { oldRev: {}, newRev: {} };

    void mw.loader.using('mediawiki.api').then(() => {
        const api = getApiFn?.();
        if (!api) {
            return;
        }
        const params: Record<string, string | number> = {
            action: 'compare',
            prop: 'ids|title',
            fromtitle: article.toString(),
        };

        switch (diff) {
            case 'cur':
                if (!oldid || oldid === 'prev') {
                    params['torelative'] = 'prev';
                } else {
                    params['fromrev'] = oldid;
                    params['torelative'] = 'cur';
                }
                break;
            case 'prev':
                if (oldid && oldid !== 'cur') {
                    params['fromrev'] = oldid;
                }
                params['torelative'] = 'prev';
                break;
            case 'next':
                params['fromrev'] = oldid || 0;
                params['torelative'] = 'next';
                break;
            default:
                params['fromrev'] = oldid || 0;
                params['torev'] = diff || 0;
                break;
        }

        void api.get(params).then((data: unknown) => {
            const res = data as { compare?: { fromrevid?: number; torevid?: number } };
            if (!diffNavpop.diffData || !res.compare) {
                return;
            }
            diffNavpop.diffData.oldRev.revid = res.compare.fromrevid;
            diffNavpop.diffData.newRev.revid = res.compare.torevid;

            const go = (): boolean => {
                pendingTaskFn?.(navpop);
                const url =
                    `${pg.wiki.apiwikibase ?? ''}?format=json&formatversion=2&action=query&` +
                    `revids=${diffNavpop.diffData?.oldRev.revid ?? 0}|${diffNavpop.diffData?.newRev.revid ?? 0}` +
                    '&prop=revisions&rvslots=main&rvprop=ids|timestamp|content';
                getPageWithCaching(url, doneDiff, navpop);
                return true;
            };

            if (navpop.visible || !getValueOf<boolean>('popupLazyDownloads')) {
                go();
            } else {
                navpop.addHook(go, 'unhide', 'before', 'DOWNLOAD_DIFFS');
            }
        });
    });
};
