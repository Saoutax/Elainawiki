import { errlog, log } from './debug';
import { checkPopupPosition } from './mouseout';
import type { Navpopup } from './navpopup';
import { getValueOf } from './options';
import { pg } from './state';
import { parseParams, Title } from './titles';
import { parenSplit, simplePrintf } from './tools';
import type { StructureContext } from './types';

export type { PopupStructure, StructureContext, StructureEntryFn } from './types';

export type SetupTooltipsFn = (
    container: HTMLElement | Document | null,
    remove?: boolean,
    force?: boolean,
    popData?: { owner?: Navpopup },
) => void;

let setupTooltipsHandler: SetupTooltipsFn | null = null;
let currentLayout: unknown[] = [];
let currentRedirSpans: string[] = [];

export const registerSetupTooltips = (fn: SetupTooltipsFn): void => {
    setupTooltipsHandler = fn;
};

const classAliases: Record<string, string> = {
    popupSecondPreview: 'popupPreview',
};

export const setPopupHTML = (
    str: string | HTMLElement,
    elementId: string,
    popupId?: number,
    onSuccess?: (() => void) | null,
    append = false,
): boolean | null => {
    const targetId = typeof popupId === 'undefined' ? pg.idNumber : popupId;
    const popupElement = document.getElementById(`${elementId}${targetId}`);
    if (popupElement) {
        if (!append) {
            popupElement.innerHTML = '';
        }
        if (typeof str === 'string') {
            popupElement.innerHTML += str;
        } else {
            popupElement.append(str);
        }
        onSuccess?.();
        setTimeout(checkPopupPosition, 100);
        return true;
    }

    setTimeout(() => {
        setPopupHTML(str, elementId, targetId, onSuccess, append);
    }, 600);
    return null;
};

export const setPopupTrailer = (str: string, id: number): boolean | null =>
    setPopupHTML(str, 'popupData', id);

export const popTipsSoonFn =
    (id: string, when = 250, popData?: { owner?: Navpopup }): (() => void) =>
    () => {
        setTimeout(() => {
            setupTooltipsHandler?.(document.getElementById(id), false, true, popData);
        }, when);
    };

export const setPopupTipsAndHTML = (
    html: string,
    divname: string,
    idnumber: number,
    popData?: { owner?: Navpopup },
): void => {
    setPopupHTML(
        html,
        divname,
        idnumber,
        getValueOf<boolean>('popupSubpopups')
            ? popTipsSoonFn(`${divname}${idnumber}`, 250, popData)
            : null,
    );
};

const flatten = (list: unknown[], start = 0): unknown[] => {
    const ret: unknown[] = [];
    for (let i = start; i < list.length; ++i) {
        const item = list[i];
        if (Array.isArray(item)) {
            return ret.concat(flatten(item)).concat(flatten(list, i + 1));
        }
        ret.push(item);
    }
    return ret;
};

export const emptySpanHTML = (
    name: string,
    id: number,
    tag = 'span',
    classname?: string,
): string => {
    let cls = classname ?? classAliases[name] ?? name;
    if (name === getValueOf<string | false>('popupDragHandle')) {
        cls += ' popupDragHandle';
    }
    return simplePrintf('<%s id="%s" class="%s"></%s>', [tag, `${name}${id}`, cls, tag]);
};

const makeEmptySpans = (list: unknown[], navpop: Navpopup): string => {
    let ret = '';
    for (const item of list) {
        if (typeof item === 'string') {
            ret += emptySpanHTML(item, navpop.idNumber, 'div');
        } else if (Array.isArray(item) && item.length > 0) {
            ret = parenSplit(ret, /(<\/[^>]*?>$)/).join(makeEmptySpans(item, navpop));
        } else if (item && typeof item === 'object' && 'nodeType' in item && 'name' in item) {
            const { name, nodeType } = item;
            if (typeof name === 'string' && typeof nodeType === 'string') {
                ret += emptySpanHTML(name, navpop.idNumber, nodeType);
            }
        }
    }
    return ret;
};

export const popupHTML = (a: { navpopup: Navpopup }): string => {
    const structureName = getValueOf<string>('popupStructure');
    const structure = pg.structures[structureName];
    if (!structure || typeof structure !== 'object') {
        pg.option.popupStructure = pg.optionDefault.popupStructure;
        return popupHTML(a);
    }
    if (typeof structure.popupLayout !== 'function') {
        return 'Bad layout';
    }
    const layout = structure.popupLayout();
    currentLayout = layout;
    currentRedirSpans =
        typeof structure.popupRedirSpans === 'function' ? structure.popupRedirSpans() : [];
    return makeEmptySpans(layout, a.navpopup);
};

export const fillEmptySpans = (args: {
    navpopup: Navpopup;
    redir?: boolean;
    redirTarget?: Title;
}): void => {
    const redir = Boolean(args.redir);
    const a = args.navpopup.parentAnchor;
    let article: Title;
    let hint: string | null = null;
    let oldid: string | null = null;
    let rcid: string | null = null;
    let params: Record<string, string | null> = {};

    if (redir && args.redirTarget) {
        article = args.redirTarget;
    } else if (a) {
        article = new Title().fromAnchor(a);
        hint =
            a.originalTitle && a.originalTitle.length > 0 ? a.originalTitle : article.hintValue();
        params = parseParams(a.href);
        oldid = getValueOf<boolean>('popupHistoricalLinks') ? (params.oldid ?? null) : null;
        rcid = params.rcid ?? null;
    } else {
        return;
    }

    const ctx: StructureContext = {
        article,
        hint,
        oldid,
        rcid,
        navpop: args.navpopup,
        params,
    };

    const structureName = getValueOf<string>('popupStructure');
    const structure = pg.structures[structureName];
    if (!structure || typeof structure !== 'object') {
        setPopupHTML(`Unknown structure: ${structureName}`, 'popupError', args.navpopup.idNumber);
        return;
    }

    const spans = flatten(currentLayout);
    const redirs = currentRedirSpans;

    for (const span of spans) {
        if (typeof span !== 'string') {
            continue;
        }
        const found = redirs.includes(span);
        if ((found && !redir) || (!found && redir)) {
            continue;
        }
        const structurefn = structure[span];
        if (typeof structurefn === 'undefined') {
            continue;
        }
        const isActiveNav =
            getValueOf<boolean>('popupActiveNavlinks') &&
            (span.startsWith('popupTopLinks') || span.startsWith('popupRedirTopLinks'));

        const setFn = isActiveNav ? setPopupTipsAndHTML : setPopupHTML;
        if (typeof structurefn === 'function') {
            log(`running ${span}(${ctx.article.toString()})`);
            const out = structurefn(ctx);
            if (typeof out === 'string') {
                setFn(out, span, args.navpopup.idNumber);
            }
        } else if (typeof structurefn === 'string') {
            setFn(structurefn, span, args.navpopup.idNumber);
        } else {
            errlog(`unknown structure entry for ${span}`);
        }
    }
};

export const imageHTML = (_article: Title, idNumber: number): string =>
    simplePrintf(
        '<a id="popupImageLink$1"><img align="right" valign="top" id="popupImg$1" style="display: none;"></img></a>',
        [String(idNumber)],
    );
