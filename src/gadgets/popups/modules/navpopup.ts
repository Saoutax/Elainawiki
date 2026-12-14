import { log } from './debug';
import { Drag } from './domdrag';
import type { Downloader } from './downloader';
import { dispatchPopupAction } from './links';
import type { DiffData, NavpopupLike, PopupAnchorElement, PopupTitle } from './types';

export type TrackerHook = (x: number, y: number) => boolean;

export class Mousetracker {
    loopDelay = 400;
    timer: ReturnType<typeof setInterval> | null = null;
    active = false;
    dirty = true;
    x = 0;
    y = 0;
    private lastHookX = -100;
    private lastHookY = -100;
    private hooks: TrackerHook[] = [];

    addHook(fn: TrackerHook): void {
        this.hooks.push(fn);
    }

    runHooks(): void {
        if (!this.hooks.length) {
            return;
        }
        const remaining: TrackerHook[] = [];
        for (const hook of this.hooks) {
            if (!hook(this.x, this.y)) {
                remaining.push(hook);
            }
        }
        this.hooks = remaining;
    }

    track(e?: MouseEvent): void {
        if (!e) {
            return;
        }
        let x: number;
        let y: number;
        if (e.pageX) {
            x = e.pageX;
            y = e.pageY;
        } else if (typeof e.clientX === 'number') {
            const docElt = document.documentElement;
            const left = docElt?.scrollLeft || document.body.scrollLeft || 0;
            const top = docElt?.scrollTop || document.body.scrollTop || 0;
            x = e.clientX + left;
            y = e.clientY + top;
        } else {
            return;
        }
        this.setPosition(x, y);
    }

    setPosition(x: number, y: number): void {
        this.x = x;
        this.y = y;
        if (this.dirty || this.hooks.length === 0) {
            this.dirty = false;
            return;
        }
        const diff = Math.abs((this.lastHookX - x) * (this.lastHookY - y));
        if (diff > 1) {
            this.lastHookX = x;
            this.lastHookY = y;
            if (this.dirty) {
                this.dirty = false;
            } else {
                this.runHooks();
            }
        }
    }

    private readonly onMouseMove = (e: MouseEvent): void => {
        this.track(e);
    };

    enable(): void {
        if (this.active) {
            return;
        }
        this.active = true;
        document.addEventListener('mousemove', this.onMouseMove);
        if (this.loopDelay) {
            this.timer = setInterval(() => {
                this.runHooks();
            }, this.loopDelay);
        }
    }

    disable(): void {
        if (!this.active) {
            return;
        }
        document.removeEventListener('mousemove', this.onMouseMove);
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
        this.active = false;
    }
}

interface NavpopupHookEntry {
    hook: () => boolean | void;
    when: string;
    hookId: string | null;
}

export class Navpopup implements NavpopupLike {
    static uid = 0;
    static highest = 1000;
    static tracker = new Mousetracker();

    uid: number;
    idNumber = 0;
    visible = false;
    noshow = false;
    fuzz = 5;
    constrained = true;
    tooWide = false;
    width = 0;
    height = 0;
    left = 0;
    top = 0;
    maxWidth?: number;
    pending = 0;
    parentAnchor?: PopupAnchorElement;
    article?: PopupTitle;
    delay?: number;
    redir?: number;
    originalArticle?: PopupTitle;
    redirTarget?: PopupTitle;
    hasPopupMenu?: boolean;
    diffData?: DiffData;
    stopPopupTimer: ReturnType<typeof setInterval> | null = null;
    mouseLeavingTime: number | null = null;
    mainDiv!: HTMLDivElement;

    private readonly hooks: Record<'create' | 'unhide' | 'hide', Array<NavpopupHookEntry | null>> =
        {
            create: [],
            unhide: [],
            hide: [],
        };
    private hookIds: Record<string, boolean> = {};
    private downloads: Downloader[] = [];
    private showSoonStableTimer: ReturnType<typeof setInterval> | null = null;
    private stableX = -10000;
    private stableY = -10000;

    constructor() {
        this.uid = Navpopup.uid++;
        this.createMainDiv();
    }

    isVisible(): boolean {
        return this.visible;
    }

    reposition(x?: number | null, y?: number | null, noLimitHor?: boolean): void {
        if (typeof x === 'number') {
            this.left = x;
        }
        if (typeof y === 'number') {
            this.top = y;
        }
        this.mainDiv.style.left = `${this.left}px`;
        this.mainDiv.style.top = `${this.top}px`;
        if (!noLimitHor) {
            this.limitHorizontalPosition();
        }
    }

    limitHorizontalPosition(): void {
        if (!this.constrained || this.tooWide) {
            return;
        }
        this.updateDimensions();
        const x = this.left;
        const w = this.width;
        const cWidth = document.body.clientWidth;

        if (
            x + w >= cWidth ||
            (x > 0 &&
                this.maxWidth &&
                this.width < this.maxWidth &&
                this.height > this.width &&
                x > cWidth - this.maxWidth)
        ) {
            this.mainDiv.style.left = '-10000px';
            this.mainDiv.style.width = `${this.maxWidth}px`;
            const naturalWidth = this.mainDiv.offsetWidth;
            let newLeft = cWidth - naturalWidth - 1;
            if (newLeft < 0) {
                newLeft = 0;
                this.tooWide = true;
            }
            this.reposition(newLeft, null, true);
        }
    }

    raise(): void {
        this.mainDiv.style.zIndex = String(Navpopup.highest + 1);
        ++Navpopup.highest;
    }

    show(): void {
        if (this.noshow) {
            return;
        }
        this.reposition();
        this.raise();
        this.unhide();
    }

    showSoonIfStable(time: number): void {
        log(`showSoonIfStable, time=${time}`);
        if (this.visible) {
            return;
        }
        this.noshow = false;
        this.stableX = -10000;
        this.stableY = -10000;

        this.showSoonStableTimer = setInterval(() => {
            const newX = Navpopup.tracker.x;
            const newY = Navpopup.tracker.y;
            const dx = this.stableX - newX;
            const dy = this.stableY - newY;
            if (dx * dx <= 0 && dy * dy <= 0) {
                if (this.showSoonStableTimer) {
                    clearInterval(this.showSoonStableTimer);
                    this.showSoonStableTimer = null;
                }
                this.reposition(newX + 2, newY + 2);
                this.show();
                this.limitHorizontalPosition();
                return;
            }
            this.stableX = newX;
            this.stableY = newY;
        }, time / 2);
    }

    banish(): void {
        log('banish called');
        this.noshow = true;
        if (this.showSoonStableTimer) {
            clearInterval(this.showSoonStableTimer);
            this.showSoonStableTimer = null;
        }
        this.hide();
    }

    runHooks(key: string, when = 'after'): void {
        if (key !== 'create' && key !== 'unhide' && key !== 'hide') {
            return;
        }
        const keyHooks = this.hooks[key];
        for (let i = 0; i < keyHooks.length; ++i) {
            const entry = keyHooks[i];
            if (entry?.when === when) {
                if (entry.hook.call(this) === true) {
                    if (entry.hookId) {
                        delete this.hookIds[entry.hookId];
                    }
                    keyHooks[i] = null;
                }
            }
        }
    }

    addHook(hook: () => boolean | void, key: string, when = 'after', uid?: string): void {
        if (key !== 'create' && key !== 'unhide' && key !== 'hide') {
            return;
        }
        const keyHooks = this.hooks[key];
        let hookId: string | null = null;
        if (uid) {
            hookId = [key, when, uid].join('|');
            if (this.hookIds[hookId]) {
                return;
            }
            this.hookIds[hookId] = true;
        }
        keyHooks.push({ hook, when, hookId });
    }

    createMainDiv(): void {
        if (this.mainDiv) {
            return;
        }
        this.runHooks('create', 'before');
        const mainDiv = document.createElement('div');
        mainDiv.addEventListener('click', (e: MouseEvent) => {
            const target =
                e.target instanceof Element ? e.target.closest('[data-popup-action]') : null;
            if (target instanceof HTMLElement && dispatchPopupAction(target)) {
                e.preventDefault();
            }
            this.raise();
        });
        mainDiv.id = `navpopup_maindiv${this.uid}`;
        mainDiv.style.position = 'absolute';
        mainDiv.style.minWidth = '350px';
        mainDiv.style.display = 'none';
        mainDiv.className = 'navpopup';

        this.mainDiv = mainDiv;
        document.body.append(mainDiv);
        this.runHooks('create', 'after');
    }

    makeDraggable(handleName?: string | false): void {
        if (!this.mainDiv) {
            this.createMainDiv();
        }
        const drag = new Drag();
        if (!handleName) {
            drag.startCondition = (e: MouseEvent): boolean => e.shiftKey;
        }
        const dragHandle =
            (handleName ? document.getElementById(handleName) : null) ?? this.mainDiv;
        drag.endHook = (x: number, y: number) => {
            Navpopup.tracker.dirty = true;
            this.reposition(x, y);
        };
        drag.init(dragHandle, this.mainDiv);
    }

    hide(): void {
        this.runHooks('hide', 'before');
        this.abortDownloads();
        if (this.visible) {
            this.mainDiv.style.display = 'none';
            this.visible = false;
        }
        this.runHooks('hide', 'after');
    }

    kill(): void {
        this.banish();
    }

    unhide(): void {
        this.runHooks('unhide', 'before');
        if (!this.visible) {
            this.mainDiv.style.display = 'inline';
            this.visible = true;
        }
        this.runHooks('unhide', 'after');
    }

    setInnerHTML(html: string): void {
        this.mainDiv.innerHTML = html;
    }

    appendInnerHTML(html: string): void {
        this.mainDiv.innerHTML += html;
    }

    updateDimensions(): void {
        this.width = this.mainDiv.offsetWidth;
        this.height = this.mainDiv.offsetHeight;
    }

    isWithin(x: number, y: number): boolean {
        if (!this.visible) {
            return false;
        }
        this.updateDimensions();
        const fuzz = this.fuzz || 0;
        return (
            x + fuzz >= this.left &&
            x - fuzz <= this.left + this.width &&
            y + fuzz >= this.top &&
            y - fuzz <= this.top + this.height
        );
    }

    addDownload(download: Downloader | null): void {
        if (download) {
            this.downloads.push(download);
        }
    }

    abortDownloads(): void {
        for (const d of this.downloads) {
            d.abort();
        }
        this.downloads = [];
    }
}
