import { Navpopup } from './navpopup';
import { getValueOf } from './options';
import { pg } from './state';
import type { PopupAnchorElement } from './types';

export const fuzzyCursorOffMenus = (parent: HTMLElement | null): boolean => {
    if (!parent) {
        return true;
    }
    for (const ul of Array.from(parent.getElementsByTagName('ul'))) {
        if (ul.className === 'popup_menu' && ul.offsetWidth > 0) {
            return false;
        }
    }
    return true;
};

export const checkPopupPosition = (): void => {
    const navpop = pg.current.link?.navpopup as Navpopup | undefined;
    navpop?.limitHorizontalPosition();
};

export const restoreTitle = (a: PopupAnchorElement): void => {
    if (typeof a.originalTitle === 'string') {
        a.title = a.originalTitle;
    }
};

export const posCheckerHook =
    (navpop: Navpopup): (() => boolean) =>
    () => {
        if (!navpop.isVisible()) {
            return true;
        }
        if (Navpopup.tracker.dirty) {
            return false;
        }
        const { x, y } = Navpopup.tracker;
        const mouseOverNavpop = navpop.isWithin(x, y) || !fuzzyCursorOffMenus(navpop.mainDiv);

        const hideDelaySec = getValueOf<number>('popupHideDelay');
        const t = hideDelaySec ? hideDelaySec * 1000 : 0;

        if (!t) {
            if (!mouseOverNavpop) {
                if (navpop.parentAnchor) {
                    restoreTitle(navpop.parentAnchor);
                }
                navpop.banish();
                return true;
            }
            return false;
        }

        const now = Date.now();
        if (!navpop.mouseLeavingTime) {
            navpop.mouseLeavingTime = now;
            return false;
        }
        if (mouseOverNavpop) {
            navpop.mouseLeavingTime = null;
            return false;
        }
        if (now - navpop.mouseLeavingTime > t) {
            navpop.mouseLeavingTime = null;
            navpop.banish();
            return true;
        }
        return false;
    };

export const runStopPopupTimer = (navpop: Navpopup): void => {
    if (!navpop.stopPopupTimer) {
        navpop.stopPopupTimer = setInterval(posCheckerHook(navpop), 500);
        navpop.addHook(
            () => {
                if (navpop.stopPopupTimer) {
                    clearInterval(navpop.stopPopupTimer);
                    navpop.stopPopupTimer = null;
                }
            },
            'hide',
            'before',
        );
    }
};
