// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.resetModules();
});

describe('PrettyDefinition', () => {
    it('tokenizes gadget definitions safely without swallowing first options or corrupting non-gadget list items', async () => {
        document.body.innerHTML = `
            <div class="mw-parser-output">
                <div id="toc"><ul><li><a href="#User">User</a></li></ul></div>
                <div class="notice"><ul><li>Note: do not touch <code>Foo.js</code></li></ul></div>
                <ul>
                    <li>Foo[dependencies=mediawiki.util,ext.gadget.Bar|namespaces=0,8|rights=edit|skins=citizen|peers=Baz|categories=Test]|Foo.js|Foo.css</li>
                </ul>
                <pre>Bar[ResourceLoader|default]|Bar.js
Not a definition line</pre>
            </div>
        `;
        vi.stubGlobal('$', (fn: () => void) => fn());
        vi.stubGlobal('mw', {
            config: {
                get: () => ({
                    wgPageName: 'MediaWiki:Gadgets-definition',
                    wgFormattedNamespaces: { 0: '', 8: 'MediaWiki' },
                }),
            },
            util: {
                getUrl: (page: string) => `/wiki/${encodeURIComponent(page)}`,
            },
        });

        await import('../../src/gadgets/PrettyDefinition/index');

        const gadgetLi = document.getElementById('Gadget-Foo');
        expect(gadgetLi).not.toBeNull();
        const links = Array.from(gadgetLi!.querySelectorAll('a')).map(a => [
            a.textContent,
            a.getAttribute('href'),
        ]);
        expect(links).toEqual([
            ['Foo', '/wiki/MediaWiki%3AGadget-Foo'],
            ['mediawiki.util', '/wiki/mw%3AResourceLoader%2FCore%20modules%23mediawiki.util'],
            ['ext.gadget.Bar', '#Gadget-Bar'],
            ['rights', '/wiki/mw%3AManual%3AUser_rights%23List_of_permissions'],
            ['skins', '/wiki/mw%3AManual%3ASkins'],
            ['citizen', '/wiki/mw%3ASkin%3Acitizen'],
            ['Baz', '#Gadget-Baz'],
            ['Test', '/wiki/Category%3ATest'],
            ['Foo.js', '/wiki/MediaWiki%3AGadget-Foo.js'],
            ['Foo.css', '/wiki/MediaWiki%3AGadget-Foo.css'],
        ]);

        const abbrs = Array.from(gadgetLi!.querySelectorAll('abbr')).map(el => [
            el.textContent,
            el.title,
        ]);
        expect(abbrs).toEqual([
            ['0', '(main)'],
            ['8', 'MediaWiki'],
        ]);

        // TOC and notice list items must remain untouched.
        expect(document.querySelector('#toc li')?.id).toBe('');
        expect(document.querySelector('.notice li')?.innerHTML).toBe(
            'Note: do not touch <code>Foo.js</code>',
        );

        // Pre block formats definition lines while preserving non-definition lines.
        const pre = document.querySelector('pre')!;
        expect(Array.from(pre.querySelectorAll('a')).map(a => a.textContent)).toEqual([
            'Bar',
            'Bar.js',
        ]);
        expect(pre.textContent).toContain('Not a definition line');
    });
});
