import { describe, expect, it } from 'vitest';
import { GadgetMessageSchema } from '../../scripts/config/schemas';
import { renderDescription, renderMessage } from '../../scripts/gadgets/messages';

describe('gadget messages', () => {
    it('preserves Gadget documentation targets while converting labels and reminders', () => {
        const result = renderDescription(
            {
                name: '导航',
                doc: 'w:zh:WP:导航/工具',
                desc: '编辑',
                remind: '关闭[[页面|预览]]',
                external: true,
            },
            true,
        );
        expect(result['zh-tw']).toBe(
            '{{Gadget|name=導航|default=1|external=1|doc=w:zh:WP:导航/工具|desc=編輯|remind=關閉[[页面|預覽]]}}',
        );
    });
    it('inherits translated fields independently of explicit overrides', () => {
        const result = renderDescription(
            { name: '编辑', warn: '关闭', 'zh-tw': { warn: '自訂' } },
            false,
        );
        expect(result.main).toBe('{{Gadget|name=编辑|warn=关闭}}');
        expect(result['zh-hant']).toBe('{{Gadget|name=編輯|warn=自訂}}');
    });
    it('converts visible text and preserves Wiki syntax and project terminology', () => {
        const source =
            '鼠标 [[页面#链接|编辑]] [[页面]] {{模板|参数=编辑}} [https://example.org/页面 编辑] <small title="编辑">编辑</small> <nowiki>编辑</nowiki> -{编辑}-';
        const result = renderMessage({ 'zh-cn': source });
        expect(result.main).toBe(source);
        expect(result['zh-hans']).toBe(source);
        expect(result['zh-tw']).toBe(
            '滑鼠 [[页面#链接|編輯]] [[页面]] {{模板|参数=編輯}} [https://example.org/页面 編輯] <small title="编辑">編輯</small> <nowiki>编辑</nowiki> -{编辑}-',
        );
        expect(result['zh-hant']).toBe(result['zh-tw']);
        expect(result['zh-hk']).toContain('鼠標');
        expect(renderMessage({ 'zh-cn': '名稱空間' })['zh-tw']).toBe('命名空間');
    });
    it('converts wikilink labels containing "=" and prose containing "<" and ">"', () => {
        const source =
            '[[Help:Gadgets|?withgadget=1 启用]] 且 a < b 编辑 c > d，以及 [[页面|{{模板|参数=编辑}}]]';
        expect(renderMessage({ 'zh-cn': source })['zh-tw']).toBe(
            '[[Help:Gadgets|?withgadget=1 啟用]] 且 a < b 編輯 c > d，以及 [[页面|{{模板|参数=編輯}}]]',
        );
    });
    it('rejects unescaped "|" or "}}" that would break {{Gadget|...}}', () => {
        expect(() => renderDescription({ name: '工具|破坏' }, false)).toThrow('unescaped "|"');
        expect(() => renderDescription({ name: '工具', desc: '文本}}尾' }, false)).toThrow(
            'unescaped "}}"',
        );
        expect(() => renderDescription({ name: '工具', doc: 'Page|bad' }, false)).toThrow(
            'unescaped "|"',
        );
        expect(() =>
            renderDescription(
                {
                    name: '工具',
                    desc: '允许 [[页面|显示]] 与 {{模板|k=v}} 和 <nowiki>a|b</nowiki>',
                },
                false,
            ),
        ).not.toThrow();
    });
    it('inherits the final Taiwan override unless overridden locally', () => {
        const message = { 'zh-cn': '编辑', main: '主页', 'zh-tw': '自訂' };
        expect(renderMessage(message)).toEqual({
            main: '主页',
            'zh-cn': '编辑',
            'zh-hans': '编辑',
            'zh-hk': '編輯',
            'zh-tw': '自訂',
            'zh-hant': '自訂',
        });
        expect(renderMessage({ ...message, 'zh-hant': '獨立' })['zh-hant']).toBe('獨立');
    });
    it.each([
        {},
        { 'zh-cn': '  ' },
        { 'zh-cn': '说明', 'zh-hk': '' },
        { 'zh-cn': '说明', 'zh-typo': '文字' },
    ])('rejects invalid message %j', message => {
        expect(GadgetMessageSchema.safeParse(message).success).toBe(false);
    });
});
