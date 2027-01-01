import { describe, expect, it } from 'vitest';
import { getVariantBasePage } from '../../src/gadgets/InterfaceVariantConverter/variant-save.js';
import {
    escapeWikitext,
    restoreWikitext,
} from '../../src/gadgets/InterfaceVariantConverter/wikitext.js';

describe('interface variant conversion', () => {
    it.each([
        ['MediaWiki:Foo/Bar', 'MediaWiki:Foo/Bar'],
        ['MediaWiki:Foo/Bar/zh-tw', 'MediaWiki:Foo/Bar'],
        ['MediaWiki:Foo/Bar/zh-sg', 'MediaWiki:Foo/Bar'],
    ])('preserves the message path in %s', (title, expected) => {
        expect(getVariantBasePage(title, ['zh-cn', 'zh-tw'])).toBe(expected);
    });

    it.each([
        ['[https://example.org/软件 软件]', '[https://example.org/软件 軟體]'],
        [
            '[https://example.org/软件 软件][https://example.org/软件 软件]',
            '[https://example.org/软件 軟體][https://example.org/软件 軟體]',
        ],
        ['{{软件|软件=软件}}', '{{软件|软件=軟體}}'],
    ])('protects syntax while converting text: %s', (original, expected) => {
        const { replaced, mappings } = escapeWikitext(original);
        expect(restoreWikitext(replaced.replaceAll('软件', '軟體'), mappings)).toBe(expected);
    });

    it('converts nested template values while preserving their names and keys', () => {
        const original = '{{Outer|x={{软件|x=软件}}|软件=软件}}';
        const { replaced, mappings } = escapeWikitext(original);
        expect(restoreWikitext(replaced.replaceAll('软件', '軟體'), mappings)).toBe(
            '{{Outer|x={{软件|x=軟體}}|软件=軟體}}',
        );
    });

    it('refuses unsupported dynamic names and template parameter syntax', () => {
        expect(() => escapeWikitext('{{{{Name}}|x=软件}}')).toThrow('Template parameter syntax');
        expect(() => escapeWikitext('{{T|x={{{p}}}}}')).toThrow('Template parameter syntax');
    });
});
