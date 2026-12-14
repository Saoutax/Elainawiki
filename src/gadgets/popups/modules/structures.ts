import { imageHTML } from './htmloutput';
import type { PopupStructure, StructureContext } from './htmloutput';
import { navLinksHTML, navlinkStringToHTML } from './navlinks';
import { getValueOf } from './options';
import { pg } from './state';
import { popupString } from './strings';

const menuTitle = (dropclass: string, key: string): string => {
    const text = popupString(key);
    return `<div class="${dropclass}" style="--navpop-m-len:${text.length}ch"><a href="#" noPopup=1>${text}</a>`;
};

const copyStructure = (oldName: string, newName: string): void => {
    const src = pg.structures[oldName] as PopupStructure | undefined;
    if (!src) {
        return;
    }
    pg.structures[newName] = { ...src };
};

export const initStructures = (): void => {
    const original: PopupStructure = {
        popupLayout: () => [
            'popupError',
            'popupImage',
            'popupTopLinks',
            'popupTitle',
            'popupUserData',
            'popupData',
            'popupOtherLinks',
            'popupRedir',
            [
                'popupWarnRedir',
                'popupRedirTopLinks',
                'popupRedirTitle',
                'popupRedirData',
                'popupRedirOtherLinks',
            ],
            'popupMiscTools',
            'popupPrePreviewSep',
            'popupPreview',
            'popupSecondPreview',
            'popupPreviewMore',
            'popupPostPreview',
        ],
        popupRedirSpans: () => [
            'popupRedir',
            'popupWarnRedir',
            'popupRedirTopLinks',
            'popupRedirTitle',
            'popupRedirData',
            'popupRedirOtherLinks',
        ],
        popupTitle: (x: StructureContext) =>
            !getValueOf<boolean>('popupNavLinks')
                ? navlinkStringToHTML('<b><<mainlink>></b>', x.article, x.params)
                : '',
        popupTopLinks: (x: StructureContext) =>
            getValueOf<boolean>('popupNavLinks') ? navLinksHTML(x.article, x.hint, x.params) : '',
        popupImage: (x: StructureContext) => imageHTML(x.article, x.navpop.idNumber),
    };
    original['popupRedirTitle'] = original['popupTitle'];
    original['popupRedirTopLinks'] = original['popupTopLinks'];
    pg.structures['original'] = original;

    copyStructure('original', 'menus');
    const menus = pg.structures['menus'] as PopupStructure;
    menus.popupLayout = () => [
        'popupError',
        'popupImage',
        'popupTopLinks',
        'popupTitle',
        'popupOtherLinks',
        'popupRedir',
        [
            'popupWarnRedir',
            'popupRedirTopLinks',
            'popupRedirTitle',
            'popupRedirData',
            'popupRedirOtherLinks',
        ],
        'popupUserData',
        'popupData',
        'popupMiscTools',
        'popupPrePreviewSep',
        'popupPreview',
        'popupSecondPreview',
        'popupPreviewMore',
        'popupPostPreview',
    ];

    const buildMenusTopLinks = (x: StructureContext, shorter = false): string => {
        const s: Array<string> = [];
        const dropclass = 'popup_drop';
        const enddiv = '</div>';
        const hist = shorter
            ? '<<history|shortcut=h>>'
            : '<menurow><<history|shortcut=h>>|<<historyfeed|rss>>|<<editors|shortcut=E>></menurow>';
        const lastedit = '<<lastEdit|shortcut=/|show last edit>>';
        const thank = 'if(diff){<<thank|send thanks>>}';
        const jsHistory = '<<lastContrib|last set of edits>><<sinceMe|changes since mine>>';
        const linkshere = '<<whatLinksHere|shortcut=l|what links here>>';
        const related = '<<relatedChanges|shortcut=r|related changes>>';
        const search =
            '<menurow><<search|shortcut=s>>if(wikimedia){|<<globalsearch|shortcut=g|global>>}|<<google|shortcut=G|web>></menurow>';
        const watch =
            '<menurow><<unwatch|unwatchShort>>|<<watch|shortcut=w|watchThingy>></menurow>';
        const protect =
            '<menurow><<unprotect|unprotectShort>>|<<protect|shortcut=p>>|<<protectlog|log>></menurow>';
        const del =
            '<menurow><<undelete|undeleteShort>>|<<delete|shortcut=d>>|<<deletelog|log>></menurow>';
        const move = '<<move|shortcut=m|move page>>';
        const nullPurge =
            '<menurow><<nullEdit|shortcut=n|null edit>>|<<purge|shortcut=P>></menurow>';
        const viewOptions = '<menurow><<view|shortcut=v>>|<<render|shortcut=S>>|<<raw>></menurow>';
        const editRow =
            'if(oldid){<menurow><<edit|shortcut=e>>|<<editOld|shortcut=e|this&nbsp;revision>></menurow>' +
            '<menurow><<revert|shortcut=v>>|<<undo>></menurow>}else{<<edit|shortcut=e>>}';
        const markPatrolled = 'if(rcid){<<markpatrolled|mark patrolled>>}';
        const newTopic = 'if(talk){<<new|shortcut=+|new topic>>}';
        const protectDelete = `if(admin){${protect}${del}}`;

        if (getValueOf<boolean>('popupActionsMenu')) {
            s.push(`<<mainlink>>*${menuTitle(dropclass, 'actions')}`);
        } else {
            s.push(`<div class="${dropclass}"><<mainlink>>`);
        }
        s.push('<menu>');
        s.push(editRow + markPatrolled + newTopic + hist + lastedit + thank);
        if (!shorter) {
            s.push(jsHistory);
        }
        s.push(move + linkshere + related);
        if (!shorter) {
            s.push(nullPurge + search + viewOptions);
        }
        s.push(`<hr />${watch}${protectDelete}`);
        s.push(
            '<hr />if(talk){<<article|shortcut=a|view article>><<editArticle|edit article>>}' +
                `else{<<talk|shortcut=t|talk page>><<editTalk|edit talk>><<newTalk|shortcut=+|new topic>>}</menu>${enddiv}`,
        );

        const email = '<<email|shortcut=E|email user>>';
        const contribs =
            'if(wikimedia){<menurow>}<<contribs|shortcut=c|contributions>>if(wikimedia){</menurow>}' +
            'if(admin){<menurow><<deletedContribs>></menurow>}';

        s.push(`if(user){*${menuTitle(dropclass, 'user')}<menu>`);
        s.push('<menurow><<userPage|shortcut=u|user&nbsp;page>>|<<userSpace|space>></menurow>');
        s.push(
            '<<userTalk|shortcut=t|user talk>><<editUserTalk|edit user talk>><<newUserTalk|shortcut=+|leave comment>>',
        );
        s.push(shorter ? `if(ipuser){}else{${email}}` : `if(ipuser){<<arin>>}else{${email}}`);
        s.push(`<hr />${contribs}<<userlog|shortcut=L|user log>>`);
        s.push('if(wikimedia){<<count|shortcut=#|edit counter>>}');
        s.push(
            'if(admin){<menurow><<unblock|unblockShort>>|<<block|shortcut=b|block user>></menurow>}',
        );
        s.push(`<<blocklog|shortcut=B|block log>></menu>${enddiv}}`);

        const navpopAny = x.navpop as unknown as { hasPopupMenu?: boolean };
        if (getValueOf<boolean>('popupSetupMenu') && !navpopAny.hasPopupMenu) {
            navpopAny.hasPopupMenu = true;
            s.push(`*${menuTitle(dropclass, 'popupsMenu')}<menu>`);
            s.push(
                '<<togglePreviews|toggle previews>><<purgePopups|reset>><<disablePopups|disable>>',
            );
            s.push(`</menu>${enddiv}`);
        }
        return navlinkStringToHTML(s.join(''), x.article, x.params);
    };

    menus['popupTopLinks'] = (x: StructureContext) => buildMenusTopLinks(x, false);
    menus['popupRedirTitle'] = menus['popupTitle'];
    menus['popupRedirTopLinks'] = menus['popupTopLinks'];

    copyStructure('menus', 'shortmenus');
    const shortmenus = pg.structures['shortmenus'] as PopupStructure;
    shortmenus['popupTopLinks'] = (x: StructureContext) => buildMenusTopLinks(x, true);
    shortmenus['popupRedirTopLinks'] = shortmenus['popupTopLinks'];

    pg.structures['lite'] = {
        popupLayout: () => ['popupTitle', 'popupPreview'],
        popupTitle: (x: StructureContext) =>
            `<div><span class="popup_mainlink"><b>${x.article.toString()}</b></span></div>`,
    };
};
