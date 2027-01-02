import { describe, expect, it } from 'vitest';
import {
    formatRollbackError,
    getRollbackOptions,
    getRollbackPageTitle,
    isOverRollbackLimit,
} from '../../src/gadgets/RollbackSummary/options.js';

describe('RollbackSummary options & helpers', () => {
    it('preserves the default summary and bot rollback option', () => {
        expect(getRollbackOptions(new URL('https://example.org/wiki/Page?bot=1'), '')).toEqual({
            summary: '',
            markbot: true,
        });
        expect(getRollbackOptions(new URL('https://example.org/wiki/Page'), 'reason')).toEqual({
            summary: 'reason // Rollback',
            markbot: undefined,
        });
    });

    it.each([
        ['https://example.org/w/index.php?title=Foo_Bar&action=rollback', '/wiki/$1', 'Foo_Bar'],
        ['https://example.org/wiki/Test_Page', '/wiki/$1', 'Test_Page'],
        ['https://example.org/zh-cn/%E6%B5%8B%E8%AF%95', '/wiki/$1', '测试'],
        ['https://example.org/zh-tw/Main_Page', '/wiki/$1', 'Main_Page'],
        ['https://example.org/wiki/%E0%A4%A', '/wiki/$1', null],
    ])('extracts page title from %s', (href, articlePath, expected) => {
        expect(getRollbackPageTitle(new URL(href), articlePath)).toBe(expected);
    });

    it.each([
        ['回退1次编辑', false],
        ['回退10次编辑', false],
        ['回退11次编辑', true],
        ['回退25次编辑', true],
        ['回退100次编辑', true],
        ['回退', false],
    ])('evaluates >10-edit guard accurately for %s', (label, expected) => {
        expect(isOverRollbackLimit(label)).toBe(expected);
    });

    it('formats API error codes, plain objects, and Error instances safely as plain strings', () => {
        expect(formatRollbackError('alreadyrolled', { alreadyrolled: '已被回退' })).toBe(
            '已被回退',
        );
        expect(formatRollbackError({ code: '<img src=x onerror=alert(1)>' }, {})).toBe(
            '{"code":"<img src=x onerror=alert(1)>"}',
        );
        expect(formatRollbackError(new Error('<script>xss</script>'), {})).toContain(
            '<script>xss</script>',
        );
    });
});
