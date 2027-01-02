import type { ApiPage } from 'mwn';
import { describe, expect, it, vi } from 'vitest';
import { canonicalTitleKey, createReader } from '../../scripts/wiki/reader';

describe('wiki/reader', () => {
    it('normalizes underscores, spaces, and casing consistently with MediaWiki', () => {
        expect(canonicalTitleKey('Html:Main_page')).toBe('html:Main page');
        expect(canonicalTitleKey('MediaWiki:gadget-My__Tool.js')).toBe(
            'mediawiki:Gadget-My Tool.js',
        );
    });

    it('matches normalized API titles and batches reads in chunks of 40', async () => {
        const titles = [
            'Html:Main_page',
            'MediaWiki:Gadget-section-User_tools',
            ...Array.from({ length: 45 }, (_, index) => `MediaWiki:Gadget-Item_${index}.js`),
        ];
        const calls: string[][] = [];
        const read = vi.fn<(batch: string | string[]) => Promise<ApiPage | ApiPage[]>>(
            async batch => {
                const list = Array.isArray(batch) ? batch : [batch];
                calls.push(list);
                const pages: ApiPage[] = list.map((title, index) => ({
                    pageid: index + 1,
                    ns: 0,
                    title: title.replaceAll('_', ' '),
                    revisions: [
                        { revid: index + 1, content: `body-${index}`, contentmodel: 'wikitext' },
                    ],
                }));
                return pages.length === 1 ? pages[0]! : pages;
            },
        );

        const reader = createReader({ read });
        const result = await reader.readPages(titles);

        expect(calls).toHaveLength(2);
        expect(calls[0]).toHaveLength(40);
        expect(calls[1]).toHaveLength(7);
        expect(result.get('Html:Main_page')?.content).toBe('body-0');
        expect(result.get('MediaWiki:Gadget-section-User_tools')?.content).toBe('body-1');
        expect(result.get('MediaWiki:Gadget-Item_44.js')?.content).toBe('body-6');
    });

    it('handles single-page unwrapped responses with underscore normalization', async () => {
        const read = vi.fn<() => Promise<ApiPage>>(async () => ({
            pageid: 1,
            ns: 8,
            title: 'MediaWiki:Gadget-My tool.js',
            revisions: [{ revid: 9, content: 'code', contentmodel: 'javascript' }],
        }));

        const reader = createReader({ read });
        const result = await reader.readPages(['MediaWiki:Gadget-My_tool.js']);
        expect(result.get('MediaWiki:Gadget-My_tool.js')).toEqual({
            content: 'code',
            revision: 9,
            contentModel: 'javascript',
        });
    });
});
