import { reactive, ref } from 'vue';
import { type Target, targetFor } from '../mediawiki/target';
import { load, type Preview } from '../previews/load';
import { prefs } from '../settings/sync';

export interface Panel {
    id: number;
    parent: number;
    target: Target;
    anchor: HTMLAnchorElement;
    x: number;
    y: number;
    z: number;
    pinned: boolean;
    dragging: boolean;
    menu: boolean;
    loading: boolean;
    failed: boolean;
    preview?: Preview;
}
export const panels = reactive<Panel[]>([]);
export const dialog = ref(false);
export const rights = ref<string[]>([]);
export const previews = ref(true);
const controllers = new Map<number, AbortController>();
const timers = new Map<number, number>();
interface PendingLoad {
    anchor: HTMLAnchorElement;
    controller: AbortController;
    promise: Promise<Preview | undefined>;
    preview?: Preview;
    failed: boolean;
    done: boolean;
    onUpdate?: (view: Preview) => void;
}
let disabled = false;
let listenerController: AbortController | undefined;
let serial = 0;
let layer = 0;
let pending: HTMLAnchorElement | undefined;
let original: string | null = null;
let opening = 0;
let prefetchTimer = 0;
let warming: PendingLoad | undefined;
let hover = 0;
let focus = 0;
const restore = () => {
    window.clearTimeout(opening);
    window.clearTimeout(prefetchTimer);
    warming?.controller.abort();
    warming = undefined;
    if (pending && original !== null) {
        pending.title = original;
    }
    pending = undefined;
    original = null;
};
export const raise = (p: Panel): void => {
    p.z = ++layer;
};
const byId = (id: number) => panels.find(item => item.id === id);
const cancel = (id: number) => {
    window.clearTimeout(timers.get(id));
    timers.delete(id);
};
export const close = (p: Panel): void => {
    cancel(p.id);
    controllers.get(p.id)?.abort();
    controllers.delete(p.id);
    const idx = panels.indexOf(p);
    if (idx >= 0) {
        panels.splice(idx, 1);
    }
    for (const child of panels.filter(item => item.parent === p.id && !item.pinned)) {
        close(child);
    }
};
export const disable = (): void => {
    disabled = true;
    listenerController?.abort();
    listenerController = undefined;
    restore();
    for (const p of panels.slice()) {
        close(p);
    }
};
export const chain = (id: number): Set<number> => {
    const ids = new Set<number>();
    let p = byId(id);
    while (p) {
        ids.add(p.id);
        p = byId(p.parent);
    }
    return ids;
};
export const schedule = (): void => {
    const keep = new Set([...chain(hover), ...chain(focus)]);
    for (const p of panels) {
        if (p.dragging || p.menu) {
            for (const id of chain(p.id)) {
                keep.add(id);
            }
        }
    }
    for (const p of panels) {
        if (keep.has(p.id) || p.pinned || dialog.value) {
            cancel(p.id);
            continue;
        }
        if (!timers.has(p.id)) {
            timers.set(
                p.id,
                window.setTimeout(() => close(p), prefs.hideDelay),
            );
        }
    }
};
export const pin = (p: Panel): void => {
    p.pinned = !p.pinned;
    if (p.pinned) {
        p.parent = 0;
    }
    schedule();
};
const attachLoad = (p: Panel, task: PendingLoad) => {
    controllers.get(p.id)?.abort();
    controllers.set(p.id, task.controller);
    task.onUpdate = updated => {
        if (!task.controller.signal.aborted && panels.includes(p)) {
            p.preview = updated;
        }
    };
    if (task.done) {
        p.loading = false;
        p.failed = task.failed;
        if (task.preview) {
            p.preview = task.preview;
        }
        return;
    }
    p.loading = true;
    p.failed = false;
    void task.promise.then(async data => {
        if (prefs.lazyPreviews) {
            await new Promise<void>(resolve => {
                requestAnimationFrame(() => resolve());
            });
        }
        if (!task.controller.signal.aborted && panels.includes(p)) {
            if (task.failed) {
                p.failed = true;
            } else if (task.preview ?? data) {
                p.preview = task.preview ?? data;
            }
            p.loading = false;
        }
    });
};
const startLoad = (anchor: HTMLAnchorElement, target: Target): PendingLoad => {
    const controller = new AbortController();
    const task: PendingLoad = {
        anchor,
        controller,
        failed: false,
        done: false,
        promise: Promise.resolve(undefined),
    };
    task.promise = load(target, { ...prefs }, controller.signal, updated => {
        task.preview = updated;
        task.onUpdate?.(updated);
    })
        .then(data => {
            task.preview ??= data;
            task.done = true;
            return data;
        })
        .catch((error: unknown) => {
            if (!controller.signal.aborted) {
                task.failed = true;
                task.done = true;
                if (prefs.debugging) {
                    console.warn(error);
                }
            }
            return undefined;
        });
    return task;
};
export const refresh = async (p: Panel): Promise<void> => {
    const task = startLoad(p.anchor, p.target);
    attachLoad(p, task);
    await task.promise;
};
export const canLoad = (t: Target): boolean =>
    previews.value &&
    prefs.previews &&
    !prefs.simplePopups &&
    (t.ns !== 6 || prefs.imagePopupsForImages);
const locate = (node: EventTarget | null) =>
    node instanceof Element
        ? Number(node.closest<HTMLElement>('[data-ep-id]')?.dataset.epId) || 0
        : 0;
const open = (anchor: HTMLAnchorElement, target: Target, parent: number, keyboard: boolean) => {
    if (!anchor.isConnected || disabled || dialog.value || (parent && !byId(parent))) {
        return;
    }
    let panel = panels.find(p => p.anchor === anchor && !p.pinned);
    if (!panel) {
        const rect = anchor.getBoundingClientRect();
        const id = ++serial;
        panels.push({
            id,
            parent,
            anchor,
            target,
            x: rect.left,
            y: rect.bottom + 5,
            z: ++layer,
            pinned: false,
            dragging: false,
            menu: false,
            loading: false,
            failed: false,
        });
        panel = byId(id);
        if (!panel) {
            return;
        }
        if (canLoad(target) && !prefs.previewButton) {
            if (warming?.anchor === anchor) {
                const handoff = warming;
                warming = undefined;
                attachLoad(panel, handoff);
            } else {
                void refresh(panel);
            }
        }
    }
    if (keyboard) {
        focus = panel.id;
    } else {
        hover = panel.id;
    }
    schedule();
};
let modifierEvent: KeyboardEvent | PointerEvent | undefined;
const rememberModifier = (event: KeyboardEvent | PointerEvent) => {
    modifierEvent = event;
};
const enter = (event: PointerEvent | FocusEvent) => {
    if (disabled || dialog.value || !(event.target instanceof Element)) {
        return;
    }
    const keyboard = event.type === 'focusin';
    if (!keyboard && 'pointerType' in event && event.pointerType === 'touch') {
        return;
    }
    const anchor = event.target.closest('a');
    const parent = locate(event.target);
    const id = panels.find(p => p.anchor === anchor && !p.pinned)?.id ?? parent;
    if (keyboard) {
        focus = id;
    } else {
        hover = id;
    }
    schedule();
    if (anchor === pending) {
        return;
    }
    restore();
    if (
        !(anchor instanceof HTMLAnchorElement) ||
        panels.some(p => p.anchor === anchor && !p.pinned) ||
        anchor.matches('.new.external,.nopopups,[download]') ||
        anchor.closest(
            '.ep-head,.ep-actions,.ep-classic,.ep-settings,.nopopups,[data-nopopups],#mw-navigation .vector-search-box,.citizen-search__card,#citizen-search,.cdx-typeahead-search',
        )
    ) {
        return;
    }
    if (parent && !prefs.subpopups) {
        return;
    }
    if (
        !parent &&
        prefs.onlyArticleLinks &&
        !anchor.closest(
            '#content,#mw_content,#article,.vector-body,.mw-echo-ui-overlay,.mw-echo-ui-notificationItemWidget,.mw-parser-output',
        )
    ) {
        return;
    }
    if (!prefs.tocLinks && anchor.closest('.toc,#toc,.vector-toc,.citizen-toc,#citizen-toc')) {
        return;
    }
    if (
        prefs.modifier !== 'none' &&
        (('getModifierState' in event ? event : modifierEvent)?.getModifierState(prefs.modifier) ??
            false) !==
            (prefs.modifierAction === 'enable')
    ) {
        return;
    }
    const t = targetFor(anchor.href);
    if (!t) {
        return;
    }
    pending = anchor;
    if (prefs.removeTitles) {
        original = anchor.getAttribute('title');
        anchor.removeAttribute('title');
    }
    if (!prefs.lazyDownloads && canLoad(t) && !prefs.previewButton && prefs.delay > 0) {
        const prefetchDelay = Math.min(120, Math.floor(prefs.delay / 2));
        prefetchTimer = window.setTimeout(() => {
            if (pending === anchor && !disabled && !dialog.value) {
                warming = startLoad(anchor, t);
            }
        }, prefetchDelay);
    }
    opening = window.setTimeout(() => {
        window.clearTimeout(prefetchTimer);
        open(anchor, t, parent, keyboard);
        if (warming) {
            warming.controller.abort();
            warming = undefined;
        }
    }, prefs.delay);
};
const exit = (event: PointerEvent | FocusEvent) => {
    if (event.type === 'focusout') {
        focus = locate(event.relatedTarget);
    } else {
        hover = locate(event.relatedTarget);
    }
    if (
        pending &&
        (!(event.relatedTarget instanceof Node) || !pending.contains(event.relatedTarget))
    ) {
        restore();
    }
    schedule();
};
const keydown = (e: KeyboardEvent) => {
    if (dialog.value || e.defaultPrevented) {
        return;
    }
    const active = byId(focus) ?? byId(hover) ?? [...panels].sort((a, b) => b.z - a.z)[0];
    if (!active) {
        return;
    }
    if (e.key === 'Escape') {
        e.preventDefault();
        if (active.menu) {
            active.menu = false;
            schedule();
        } else {
            if (focus === active.id) {
                active.anchor.focus();
            }
            restore();
            close(active);
        }
    } else if (
        prefs.activeNavlinks &&
        (hover || focus) &&
        (active.menu || prefs.structure === 'original') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !(
            e.target instanceof Element &&
            e.target.closest('input,textarea,select,[contenteditable]')
        )
    ) {
        document
            .querySelectorAll<HTMLElement>(`[data-ep-id="${String(active.id)}"] [data-shortcut]`)
            .forEach(el => {
                if (!e.defaultPrevented && el.dataset.shortcut === e.key) {
                    e.preventDefault();
                    el.click();
                }
            });
    }
};
export const listen = (): void => {
    if (listenerController) {
        return;
    }
    disabled = false;
    listenerController = new AbortController();
    const { signal } = listenerController;
    void mw.user
        .getRights()
        .then(value => {
            rights.value = value;
        })
        .catch(() => undefined);
    document.addEventListener('pointerover', enter, { signal });
    document.addEventListener('pointerout', exit, { signal });
    document.addEventListener('focusin', enter, { signal });
    document.addEventListener('focusout', exit, { signal });
    document.addEventListener('keydown', rememberModifier, { capture: true, signal });
    document.addEventListener('keyup', rememberModifier, { capture: true, signal });
    document.addEventListener('keydown', keydown, { signal });
    window.addEventListener(
        'blur',
        () => {
            modifierEvent = undefined;
        },
        { signal },
    );
    document.addEventListener(
        'pointerdown',
        e => {
            rememberModifier(e);
            for (const p of panels) {
                if (p.id !== locate(e.target)) {
                    p.menu = false;
                }
            }
            schedule();
        },
        { signal },
    );
};
