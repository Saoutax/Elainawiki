import { errlog } from './debug';
import {
    arinLink,
    editCounterLink,
    editorListLink,
    globalSearchLink,
    googleLink,
    magicHistoryLink,
    magicWatchLink,
    type NavlinkTagData,
    popupMenuLink,
    specialLink,
    titledDiffLink,
    wikiLink,
} from './links';
import { getValueOf } from './options';
import { pg } from './state';
import { popupString, tprintf } from './strings';
import { isInMainNamespace, isInStrippableNamespace, safeDecodeURI, Title } from './titles';
import { entify, parenSplit } from './tools';

export const defaultNavlinkSpec = (): string => {
    let str = '<b><<mainlink|shortcut= >></b>';
    if (getValueOf<boolean>('popupLastEditLink')) {
        str +=
            '*<<lastEdit|shortcut=/>>|<<lastContrib>>|<<sinceMe>>if(oldid){|<<oldEdit>>|<<diffCur>>}';
    }

    str += 'if(user){<br><<contribs|shortcut=c>>*<<userlog|shortcut=L|log>>';
    str += 'if(ipuser){*<<arin>>}if(wikimedia){*<<count|shortcut=#>>}';
    str +=
        'if(ipuser){}else{*<<email|shortcut=E>>}if(admin){*<<block|shortcut=b>>|<<blocklog|log>>}}';

    const editOldidStr =
        'if(oldid){<<editOld|shortcut=e>>|<<revert|shortcut=v|rv>>|<<edit|cur>>}else{<<edit|shortcut=e>>}';
    const historystr = '<<history|shortcut=h>>|<<editors|shortcut=E|>>';
    const watchstr = '<<unwatch|unwatchShort>>|<<watch|shortcut=w|watchThingy>>';

    str +=
        `<br>if(talk){${editOldidStr}|<<new|shortcut=+>>*${historystr}*${watchstr}*` +
        '<b><<article|shortcut=a>></b>|<<editArticle|edit>>' +
        `}else{${editOldidStr}*${historystr}*${watchstr}*` +
        '<b><<talk|shortcut=t>></b>|<<editTalk|edit>>|<<newTalk|shortcut=+|new>>}';

    str += '<br><<whatLinksHere|shortcut=l>>*<<relatedChanges|shortcut=r>>*<<move|shortcut=m>>';
    str +=
        'if(admin){<br><<unprotect|unprotectShort>>|<<protect|shortcut=p>>|<<protectlog|log>>*' +
        '<<undelete|undeleteShort>>|<<delete|shortcut=d>>|<<deletelog|log>>}';
    return str;
};

const expandConditionalNavlinkString = (
    s: string,
    article: Title,
    params: Record<string, string | null>,
    recursionCount = 0,
): string => {
    const { oldid, rcid, diff } = params;
    const conditionalSplitRegex =
        /(;?\s*if\s*\(\s*([\w]*)\s*\)\s*\{([^{}]*)\}(\s*else\s*\{([^{}]*?)\}|))/i;
    const splitted = parenSplit(s, conditionalSplitRegex);
    const numParens = 5;
    let ret = splitted[0] ?? '';

    for (let i = 1; i < splitted.length; i += numParens + 1) {
        const testString = splitted[i + 1] ?? '';
        const trueString = splitted[i + 2] ?? '';
        const falseString = splitted[i + 4] ?? '';
        let testResult: boolean | null = null;

        switch (testString) {
            case 'user':
                testResult = Boolean(article.userName());
                break;
            case 'talk':
                testResult = !article.talkPage();
                break;
            case 'admin':
                testResult = getValueOf<boolean>('popupAdminLinks');
                break;
            case 'oldid':
                testResult = Boolean(oldid);
                break;
            case 'rcid':
                testResult = Boolean(rcid);
                break;
            case 'ipuser':
                testResult = article.isIpUser();
                break;
            case 'mainspace_en':
                testResult = isInMainNamespace(article) && pg.wiki.hostname === 'en.wikipedia.org';
                break;
            case 'wikimedia':
                testResult = Boolean(pg.wiki.wikimedia);
                break;
            case 'diff':
                testResult = Boolean(diff);
                break;
        }

        if (testResult === null) {
            ret += splitted[i] ?? '';
        } else {
            ret += testResult ? trueString : falseString;
        }
        ret += splitted[i + numParens] ?? '';
    }

    if (conditionalSplitRegex.test(ret) && recursionCount < 10) {
        return expandConditionalNavlinkString(ret, article, params, recursionCount + 1);
    }
    return ret;
};

class NavlinkTag implements NavlinkTagData {
    id = '';
    article: Title;
    text?: string;
    title?: string;
    oldid?: string | null;
    rcid?: string | null;
    diff?: string | null;
    newWin?: boolean | null;
    noPopup?: number | null;
    className?: string | null;
    onclick?: string | null;
    action?: string;
    actionName?: string;
    specialpage?: string;
    sep?: string;
    from?: string;
    to?: string;
    shortcut?: string;
    private printFn: ((tag: NavlinkTagData) => string | null) | null = null;

    constructor(article: Title) {
        this.article = article;
    }

    setAttr(key: string, val: string): void {
        if (key === 'text') {
            this.text = val;
        } else if (key === 'shortcut') {
            this.shortcut = val;
        } else if (key === 'title') {
            this.title = val;
        }
    }

    html(): string {
        this.getNewWin();
        this.resolvePrintFunction();
        const opening = `<span class="popup_${this.id}">`;
        const closing = '</span>';

        if (!this.printFn) {
            errlog(`Invalid print function for navlinkTag, id=${this.id}`);
            return `${opening}${closing}`;
        }
        const rendered = this.printFn(this) ?? '';
        return `${opening}${rendered}${closing}`;
    }

    private getNewWin(): void {
        const map = getValueOf<Record<string, boolean>>('popupLinksNewWindow') ?? {};
        this.newWin = map[this.id] ?? null;
    }

    private resolvePrintFunction(): void {
        this.noPopup = 1;
        switch (this.id) {
            case 'contribs':
            case 'history':
            case 'whatLinksHere':
            case 'userPage':
            case 'userTalk':
            case 'talk':
            case 'article':
            case 'lastEdit':
                this.noPopup = null;
        }

        switch (this.id) {
            case 'email':
            case 'contribs':
            case 'block':
            case 'unblock':
            case 'userlog':
            case 'userSpace':
            case 'deletedContribs':
                this.article = this.article.userName() ?? this.article;
                break;
        }

        switch (this.id) {
            case 'userTalk':
            case 'newUserTalk':
            case 'editUserTalk':
            case 'userPage':
            case 'blocklog':
                this.article = this.article.userName(true) ?? this.article;
                delete this.oldid;
                break;
            case 'pagelog':
            case 'deletelog':
            case 'protectlog':
                delete this.oldid;
                break;
        }

        if (this.id !== 'mainlink') {
            this.article = this.article.removeAnchor();
        }

        switch (this.id) {
            case 'undelete':
                this.printFn = specialLink;
                this.specialpage = 'Undelete';
                this.sep = '/';
                break;
            case 'whatLinksHere':
                this.printFn = specialLink;
                this.specialpage = 'Whatlinkshere';
                break;
            case 'relatedChanges':
                this.printFn = specialLink;
                this.specialpage = 'Recentchangeslinked';
                break;
            case 'move':
                this.printFn = specialLink;
                this.specialpage = 'Movepage';
                break;
            case 'contribs':
                this.printFn = specialLink;
                this.specialpage = 'Contributions';
                break;
            case 'deletedContribs':
                this.printFn = specialLink;
                this.specialpage = 'Deletedcontributions';
                break;
            case 'email':
                this.printFn = specialLink;
                this.specialpage = 'EmailUser';
                this.sep = '/';
                break;
            case 'block':
                this.printFn = specialLink;
                this.specialpage = 'Blockip';
                this.sep = '&ip=';
                break;
            case 'unblock':
                this.printFn = specialLink;
                this.specialpage = 'Ipblocklist';
                this.sep = '&action=unblock&ip=';
                break;
            case 'userlog':
                this.printFn = specialLink;
                this.specialpage = 'Log';
                this.sep = '&user=';
                break;
            case 'blocklog':
                this.printFn = specialLink;
                this.specialpage = 'Log';
                this.sep = '&type=block&page=';
                break;
            case 'pagelog':
                this.printFn = specialLink;
                this.specialpage = 'Log';
                this.sep = '&page=';
                break;
            case 'protectlog':
                this.printFn = specialLink;
                this.specialpage = 'Log';
                this.sep = '&type=protect&page=';
                break;
            case 'deletelog':
                this.printFn = specialLink;
                this.specialpage = 'Log';
                this.sep = '&type=delete&page=';
                break;
            case 'userSpace':
                this.printFn = specialLink;
                this.specialpage = 'PrefixIndex';
                this.sep = '&namespace=2&prefix=';
                break;
            case 'search':
                this.printFn = specialLink;
                this.specialpage = 'Search';
                this.sep = '&fulltext=Search&search=';
                break;
            case 'thank':
                this.printFn = specialLink;
                this.specialpage = 'Thanks';
                this.sep = '/';
                this.article = new Title((this.diff !== 'prev' ? this.diff : this.oldid) ?? '');
                break;
            case 'unwatch':
            case 'watch':
                this.printFn = magicWatchLink;
                this.action = this.id;
                break;
            case 'history':
            case 'historyfeed':
            case 'unprotect':
            case 'protect':
                this.printFn = wikiLink;
                this.action = this.id;
                break;
            case 'delete':
                this.printFn = wikiLink;
                this.action =
                    this.article.namespaceId() === pg.nsImageId
                        ? `delete&image=${this.article.stripNamespace()}`
                        : 'delete';
                break;
            case 'markpatrolled':
            case 'edit':
                delete this.oldid;
                this.printFn = wikiLink;
                this.action = this.id;
                break;
            case 'view':
            case 'purge':
            case 'render':
                this.printFn = wikiLink;
                this.action = this.id;
                break;
            case 'raw':
                this.printFn = wikiLink;
                this.action = 'raw';
                break;
            case 'new':
                this.printFn = wikiLink;
                this.action = 'edit&section=new';
                break;
            case 'mainlink':
                if (typeof this.text === 'undefined') {
                    this.text = entify(this.article.toString());
                }
                if (
                    getValueOf<boolean>('popupSimplifyMainLink') &&
                    isInStrippableNamespace(this.article)
                ) {
                    const s = this.text.split('/');
                    let last = s[s.length - 1] ?? '';
                    if (last === '' && s.length > 1) {
                        last = s[s.length - 2] ?? '';
                    }
                    this.text = last;
                }
                this.printFn = wikiLink;
                if (typeof this.title === 'undefined' && pg.current.link) {
                    const origTitle = pg.current.link.originalTitle;
                    this.title = safeDecodeURI(
                        origTitle && origTitle.length > 0 ? origTitle : this.article.toString(),
                    );
                    if (this.oldid) {
                        this.title = tprintf('Revision %s of %s', [this.oldid, this.title]);
                    }
                }
                this.action = 'view';
                break;
            case 'userPage':
            case 'article':
            case 'editArticle':
                delete this.oldid;
                this.article = this.article.articleFromTalkOrArticle();
                this.printFn = wikiLink;
                this.action = this.id.startsWith('edit') ? 'edit' : 'view';
                break;
            case 'userTalk':
            case 'talk':
                this.article = this.article.talkPage() ?? this.article;
                delete this.oldid;
                this.printFn = wikiLink;
                this.action = 'view';
                break;
            case 'arin':
                this.printFn = arinLink;
                break;
            case 'count':
                this.printFn = editCounterLink;
                break;
            case 'google':
                this.printFn = googleLink;
                break;
            case 'editors':
                this.printFn = editorListLink;
                break;
            case 'globalsearch':
                this.printFn = globalSearchLink;
                break;
            case 'lastEdit':
                this.printFn = titledDiffLink;
                this.title = popupString('Show the last edit');
                this.from = 'prev';
                this.to = 'cur';
                break;
            case 'oldEdit':
                this.printFn = titledDiffLink;
                this.title = `${popupString('Show the edit made to get revision')} ${this.oldid ?? ''}`;
                this.from = 'prev';
                this.to = this.oldid ?? '';
                break;
            case 'editOld':
                this.printFn = wikiLink;
                this.action = 'edit';
                break;
            case 'undo':
                this.printFn = wikiLink;
                this.action = 'edit&undo=';
                break;
            case 'revert':
                this.printFn = wikiLink;
                this.action = 'revert';
                break;
            case 'nullEdit':
                this.printFn = wikiLink;
                this.action = 'nullEdit';
                break;
            case 'diffCur':
                this.printFn = titledDiffLink;
                this.title = tprintf('Show changes since revision %s', [this.oldid ?? '']);
                this.from = this.oldid ?? '';
                this.to = 'cur';
                break;
            case 'editUserTalk':
            case 'editTalk':
                delete this.oldid;
                this.article = this.article.talkPage() ?? this.article;
                this.action = 'edit';
                this.printFn = wikiLink;
                break;
            case 'newUserTalk':
            case 'newTalk':
                this.article = this.article.talkPage() ?? this.article;
                this.action = 'edit&section=new';
                this.printFn = wikiLink;
                break;
            case 'lastContrib':
            case 'sinceMe':
                this.printFn = magicHistoryLink;
                break;
            case 'togglePreviews':
                this.text = popupString(
                    pg.option.simplePopups ? 'enable previews' : 'disable previews',
                );
                this.printFn = popupMenuLink;
                break;
            case 'disablePopups':
            case 'purgePopups':
                this.printFn = popupMenuLink;
                break;
            default:
                this.printFn = () => `Unknown navlink type: ${this.id}`;
        }
    }
}

const navlinkSubstituteHTML = (s: string): string =>
    s
        .split('*')
        .join(getValueOf<string>('popupNavLinkSeparator'))
        .split('<menurow>')
        .join('<li class="popup_menu_row">')
        .split('</menurow>')
        .join('</li>')
        .split('<menu>')
        .join('<ul class="popup_menu">')
        .split('</menu>')
        .join('</ul>');

const navlinkDepth = (magic: string, s: string): number =>
    s.split(`<${magic}>`).length - s.split(`</${magic}>`).length;

export const navlinkStringToHTML = (
    s: string,
    article: Title,
    params: Record<string, string | null>,
): string => {
    const expanded = expandConditionalNavlinkString(s, article, params);
    const splitted = parenSplit(expanded, /<<(.*?)>>/);
    let html = '';
    let menudepth = 0;
    let menurowdepth = 0;

    for (let i = 0; i < splitted.length; ++i) {
        const part = splitted[i] ?? '';
        if (i % 2 === 1) {
            const tag = new NavlinkTag(article);
            const ss = part.split('|');
            tag.id = ss[0] ?? '';
            for (let j = 1; j < ss.length; ++j) {
                const seg = ss[j] ?? '';
                const eqIdx = seg.indexOf('=');
                if (eqIdx > -1) {
                    tag.setAttr(seg.slice(0, eqIdx), seg.slice(eqIdx + 1));
                } else {
                    tag.text = popupString(seg);
                }
            }
            if (params.oldid) {
                tag.oldid = params.oldid;
            }
            if (params.rcid) {
                tag.rcid = params.rcid;
            }
            if (params.diff) {
                tag.diff = params.diff;
            }
            if (!tag.text && tag.id !== 'mainlink') {
                tag.text = popupString(tag.id);
            }
            html +=
                menudepth > 0 && menurowdepth === 0
                    ? `<li class="popup_menu_item">${tag.html()}</li>`
                    : tag.html();
        } else {
            html += navlinkSubstituteHTML(part);
            menudepth += navlinkDepth('menu', part);
            menurowdepth += navlinkDepth('menurow', part);
        }
    }
    return html;
};

export const navLinksHTML = (
    article: Title,
    _hint: string | null,
    params: Record<string, string | null>,
): string =>
    navlinkStringToHTML(
        `<span class="popupNavLinks">${defaultNavlinkSpec()}</span>`,
        article,
        params,
    );
