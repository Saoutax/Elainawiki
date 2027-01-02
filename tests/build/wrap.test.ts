import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { wrapCode } from '../../scripts/bundler/wrap';

const extractBody = (wrapped: Buffer): string => {
    const text = wrapped.toString('utf8');
    const start = text.indexOf('/* <nowiki> */');
    const end = text.lastIndexOf('/* </nowiki> */');
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    return text.slice(start + '/* <nowiki> */'.length, end);
};

describe('bundler/wrap', () => {
    it('escapes </nowiki> inside JS string literals, template literals, and comments without altering runtime values', () => {
        const js = [
            'const a = "<nowiki>x</nowiki>";',
            "const b = '</NOWIKI>';",
            'const c = (n) => `<nowiki>${n}</nowiki></nowiki>`;',
            '/* comment </nowiki> end */',
            '// line </nowiki>',
            'return [a, b, c(1)];',
        ].join('\n');

        const wrapped = wrapCode(js, 'js');
        const body = extractBody(wrapped);
        expect(body).not.toMatch(/<\/nowiki/iu);

        const result: unknown = runInNewContext(`(() => {\n${body}\n})()`);
        expect(result).toEqual(['<nowiki>x</nowiki>', '</NOWIKI>', '<nowiki>1</nowiki></nowiki>']);
    });

    it('rejects unescaped </nowiki> inside CSS output', () => {
        expect(() => wrapCode('.a::after{content:"</nowiki>"}', 'css')).toThrow(/<\/nowiki/u);
    });

    it('wraps clean CSS and JS with banner and nowiki envelope', () => {
        const css = wrapCode('body{color:red}', 'css').toString('utf8');
        expect(css).toContain('/* <nowiki> */');
        expect(css).toContain('body{color:red}');
        expect(css).toContain('/* </nowiki> */');
    });
});
