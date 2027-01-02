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
        ['[[软件#章节|软件]]', '[[软件#章节|軟體]]'],
        ['[[软件#]]', '[[軟體#]]'],
        ['-{zh-cn:软件;zh-tw:軟體;}-软件', '-{zh-cn:软件;zh-tw:軟體;}-軟體'],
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

    it('round-trips <nowiki> losslessly without doubling tags or corrupting -{0}- inside <nowiki>', () => {
        const original =
            '测试<nowiki>软件-{0}-</nowiki>与<NOWIKI>[[软件|软件]]</NOWIKI>以及<nowiki />软件';
        const { replaced, mappings } = escapeWikitext(original);
        expect(replaced).not.toContain('<nowiki>');
        expect(replaced).not.toContain('</nowiki>');
        expect(restoreWikitext(replaced.replaceAll('软件', '軟體'), mappings)).toBe(
            '测试<nowiki>软件-{0}-</nowiki>与<NOWIKI>[[软件|软件]]</NOWIKI>以及<nowiki />軟體',
        );
    });

    it('protects </pre> tags so <pre id="converted"> wrappers never truncate', () => {
        const original = '开头<pre>软件</pre>结尾</PRE >软件';
        const { replaced, mappings } = escapeWikitext(original);
        expect(replaced).not.toMatch(/<\/pre/i);
        expect(restoreWikitext(replaced.replaceAll('软件', '軟體'), mappings)).toBe(
            '开头<pre>軟體</pre>结尾</PRE >軟體',
        );
    });

    it('handles literal sentinel characters without placeholder collision', () => {
        const original = '含\uE001N0;与\uE001<nowiki>软件</nowiki>软件';
        const { replaced, mappings } = escapeWikitext(original);
        expect(restoreWikitext(replaced.replaceAll('软件', '軟體'), mappings)).toBe(
            '含\uE001N0;与\uE001<nowiki>软件</nowiki>軟體',
        );
    });

    it('refuses unsupported dynamic names and template parameter syntax', () => {
        expect(() => escapeWikitext('{{{{Name}}|x=软件}}')).toThrow('Template parameter syntax');
        expect(() => escapeWikitext('{{T|x={{{p}}}}}')).toThrow('Template parameter syntax');
    });
});
