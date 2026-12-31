import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { parse } from 'smol-toml';
import { expect, it } from 'vitest';
import { renderPreview } from '../dev/preview';

it('loads homepage styles under the same category and action conditions as its script', async () => {
    const [script, style] = await Promise.all(
        ['Homepage', 'HomepageStyles'].map(async name =>
            parse(await readFile(`src/gadgets/${name}/definition.toml`, 'utf8')),
        ),
    );

    expect(style).toMatchObject({
        categories: script?.categories,
        actions: script?.actions,
        default: true,
        hidden: true,
        type: 'styles',
    });
    expect(style?.categories).toEqual(['旅行日记首页']);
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
