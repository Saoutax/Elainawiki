import { pg } from './state';
import { popupString } from './strings';

export const newOption = (name: string, def: unknown): void => {
    pg.optionDefault[name] = def;
};

// oxlint-disable-next-line typescript/no-unnecessary-type-parameters
export const getValueOf = <T = unknown>(varName: string): T => {
    if (pg.option[varName] === null || typeof pg.option[varName] === 'undefined') {
        const winVal: unknown = Reflect.get(window, varName);
        pg.option[varName] = typeof winVal !== 'undefined' ? winVal : pg.optionDefault[varName];
    }
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return pg.option[varName] as T;
};

export const setOptions = (defaultFilters: unknown[]): void => {
    const userGroups = mw.config.get('wgUserGroups') ?? [];
    const userIsSysop = userGroups.includes('sysop');

    newOption('popupDelay', 0.5);
    newOption('popupHideDelay', 0.5);
    newOption('simplePopups', false);
    newOption('popupStructure', 'shortmenus');
    newOption('popupActionsMenu', true);
    newOption('popupSetupMenu', true);
    newOption('popupAdminLinks', userIsSysop);
    newOption('popupHistoricalLinks', true);
    newOption('popupOnlyArticleLinks', true);
    newOption('removeTitles', true);
    newOption('popupMaxWidth', 350);
    newOption('popupSimplifyMainLink', true);
    newOption('popupAppendRedirNavLinks', true);
    newOption('popupTocLinks', false);
    newOption('popupSubpopups', true);
    newOption('popupDragHandle', false);
    newOption('popupLazyPreviews', true);
    newOption('popupLazyDownloads', true);
    newOption('popupAllDabsStubs', false);
    newOption('popupDebugging', false);
    newOption('popupActiveNavlinks', true);
    newOption('popupModifier', false);
    newOption('popupModifierAction', 'enable');
    newOption('popupDraggable', true);
    newOption('popupLocale', false);
    newOption('popupDateTimeFormatterOptions', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    });
    newOption('popupDateFormatterOptions', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
    });
    newOption('popupTimeFormatterOptions', {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    });

    newOption('popupImages', true);
    newOption('imagePopupsForImages', true);
    newOption('popupNeverGetThumbs', false);
    newOption('popupThumbAction', 'imagepage');
    newOption('popupImageSize', 60);
    newOption('popupImageSizeLarge', 200);

    newOption('popupRevertSummaryPrompt', false);
    newOption('popupMinorReverts', false);

    newOption('popupNavLinks', true);
    newOption('popupNavLinkSeparator', ' &sdot; ');
    newOption('popupLastEditLink', true);
    newOption('popupEditCounterTool', 'supercount');
    newOption('popupEditCounterUrl', '');

    newOption('popupPreviews', true);
    newOption('popupSummaryData', true);
    newOption('popupMaxPreviewSentences', 5);
    newOption('popupMaxPreviewCharacters', 600);
    newOption('popupLastModified', true);
    newOption('popupPreviewKillTemplates', true);
    newOption('popupPreviewRawTemplates', true);
    newOption('popupPreviewFirstParOnly', true);
    newOption('popupPreviewCutHeadings', true);
    newOption('popupPreviewButton', false);
    newOption('popupPreviewButtonEvent', 'click');

    newOption('popupPreviewDiffs', true);
    newOption('popupDiffMaxLines', 100);
    newOption('popupDiffContextLines', 2);
    newOption('popupDiffContextCharacters', 40);
    newOption('popupDiffDates', true);

    newOption('popupExtendedRevertSummary', popupString('defaultpopupExtendedRevertSummary'));
    newOption('popupRevertSummary', popupString('defaultpopupRevertSummary'));
    newOption('popupRevertToPreviousSummary', popupString('defaultpopupRevertToPreviousSummary'));
    newOption('popupQueriedRevertSummary', popupString('defaultpopupQueriedRevertSummary'));
    newOption(
        'popupQueriedRevertToPreviousSummary',
        popupString('defaultpopupQueriedRevertToPreviousSummary'),
    );

    newOption('popupHistoryLimit', 50);
    newOption('popupFilters', defaultFilters);
    newOption('extraPopupFilters', []);
    newOption('popupPreviewHistory', true);
    newOption('popupImageLinks', true);
    newOption('popupCategoryMembers', true);
    newOption('popupUserInfo', true);
    newOption('popupHistoryPreviewLimit', 25);
    newOption('popupContribsPreviewLimit', 25);
    newOption('popupShowGender', true);

    newOption('popupNewWindows', false);
    newOption('popupLinksNewWindow', { lastContrib: true, sinceMe: true });

    newOption('popupStubRegexp', '(sect)?stub[}][}]|This .*-related article is a .*stub');
    newOption(
        'popupImageVarsRegexp',
        'image|image_(?:file|skyline|name|flag|seal)|cover|badge|logo',
    );
};
