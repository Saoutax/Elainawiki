import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { expect, it } from 'vitest';
import { renderPreview } from '../../dev/preview';
import { PATHS } from '../../scripts/config/constants';
import { renderHtmlPage } from '../../scripts/html/render';

it('styles the homepage and switches character tabs without ResourceLoader', async () => {
    const fragment = await renderHtmlPage(join(PATHS.html, 'Mainpage', 'index.tsx'));
    const { window } = new JSDOM(fragment, { runScripts: 'dangerously' });
    try {
        const { document } = window;
        const styleText = document.querySelector('style')?.textContent ?? '';
        expect(styleText).toContain('.journal-masthead');
        expect(styleText).not.toContain('@layer');
        expect(styleText).not.toContain('@property');
        expect(document.querySelector('script[src],link[rel="stylesheet"]')).toBeNull();
        const tabs = document.querySelectorAll<HTMLButtonElement>('[role="tab"]');
        const panels = document.querySelectorAll<HTMLElement>('[role="tabpanel"]');
        expect(tabs.length).toBeGreaterThan(1);
        expect(panels[0]?.hidden).toBe(false);
        tabs[1]?.click();
        expect(tabs[1]?.getAttribute('aria-selected')).toBe('true');
        expect(panels[0]?.hidden).toBe(true);
        expect(panels[1]?.hidden).toBe(false);
    } finally {
        window.close();
    }
});

it('renders a Citizen preview with the wiki article containers and preserves page markup', () => {
    const { window } = new JSDOM(
        renderPreview('Mainpage', '1', '<div class="elaina-home">Hello</div>', [], []),
    );
    expect(
        window.document.querySelector(
            'body.skin-citizen.action-view .mw-body-content #mw-content-text .mw-parser-output > .elaina-home',
        )?.textContent,
    ).toBe('Hello');
    window.close();
});
