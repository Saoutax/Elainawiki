export const log = (msg: unknown): void => {
    if (window.popupDebug) {
        console.log(msg);
    }
};

export const errlog = (msg: unknown): void => {
    if (window.popupDebug) {
        console.error(msg);
    }
};

export const setupDebugging = (): void => {
    if (window.popupDebug) {
        log('Initializing logger');
    }
};
