const initializeCharacterTabs = (showcase: HTMLElement): void => {
    const navigation = showcase.querySelector<HTMLElement>('.journal-char-nav[hidden]');
    if (!navigation) {
        return;
    }

    const tabs = [...navigation.querySelectorAll<HTMLButtonElement>('[data-journal-tab]')];
    const panels = [...showcase.querySelectorAll<HTMLElement>('[data-journal-panel]')];
    if (!tabs.length || tabs.length !== panels.length) {
        return;
    }

    tabs.forEach((tab, index) => {
        const panel = panels[index];
        if (panel) {
            tab.setAttribute('role', 'tab');
            tab.setAttribute('aria-controls', panel.id);
            panel.setAttribute('role', 'tabpanel');
            panel.setAttribute('aria-labelledby', tab.id);
        }
    });

    const select = (activeIndex: number, focus = false): void => {
        tabs.forEach((tab, index) => {
            const active = activeIndex === index;
            tab.setAttribute('aria-selected', String(active));
            tab.tabIndex = active ? 0 : -1;
        });
        panels.forEach((panel, index) => {
            const active = activeIndex === index;
            panel.hidden = !active;
            panel.tabIndex = active ? 0 : -1;
        });
        if (focus) {
            tabs[activeIndex]?.focus();
        }
    };

    const selectFragment = (): void => {
        const activeIndex = panels.findIndex(panel => `#${panel.id}` === location.hash);
        if (activeIndex >= 0) {
            select(activeIndex);
            requestAnimationFrame(() => panels[activeIndex]?.scrollIntoView());
        }
    };

    tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => select(index));
        tab.addEventListener('keydown', event => {
            const destinations = new Map([
                ['ArrowRight', (index + 1) % tabs.length],
                ['ArrowLeft', (index - 1 + tabs.length) % tabs.length],
                ['Home', 0],
                ['End', tabs.length - 1],
            ]);
            const destination = destinations.get(event.key);
            if (destination !== undefined) {
                event.preventDefault();
                select(destination, true);
            }
        });
    });

    navigation.setAttribute('role', 'tablist');
    select(0);
    selectFragment();
    for (const [index, panel] of panels.entries()) {
        showcase
            .closest('.elaina-home')
            ?.querySelectorAll<HTMLAnchorElement>(`a[href="#${panel.id}"]`)
            .forEach(link => link.addEventListener('click', () => select(index)));
    }
    window.addEventListener('hashchange', selectFragment);
    navigation.hidden = false;
};

const initializeHomepage = (): void => {
    document
        .querySelectorAll<HTMLElement>('[data-journal-characters]')
        .forEach(initializeCharacterTabs);
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeHomepage, { once: true });
} else {
    initializeHomepage();
}
