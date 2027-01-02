import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderHtmlPage, renderHtmlPageWithSources } from '../../scripts/html/render';

let root: string;

beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'elainawiki-render-'));
});

afterEach(async () => {
    await rm(root, { recursive: true, force: true });
});

describe('html/render', () => {
    it('rejects rendered JSX markup containing raw Mustache delimiters', async () => {
        const pageDir = join(root, 'Mustache');
        await mkdir(pageDir, { recursive: true });
        const entry = join(pageDir, 'index.tsx');
        await writeFile(entry, 'export default () => <div>{"{{unsafe}}"}</div>;');

        await expect(renderHtmlPage(entry)).rejects.toThrow('Mustache delimiter');
    });

    it('tracks cross-directory CSS and JS assets in extraSources', async () => {
        const sharedDir = join(root, 'shared');
        const pageDir = join(root, 'Page');
        await mkdir(sharedDir, { recursive: true });
        await mkdir(pageDir, { recursive: true });
        await writeFile(join(sharedDir, 'base.css'), '.shared { color: red; }');
        await writeFile(
            join(sharedDir, 'helper.ts'),
            'export const formatLabel = (value: string): string => value.toUpperCase();',
        );
        await writeFile(join(pageDir, 'index.css'), '@import "../shared/base.css";');
        await writeFile(
            join(pageDir, 'client.ts'),
            'import { formatLabel } from "../shared/helper"; console.log(formatLabel(document.title));',
        );
        const entry = join(pageDir, 'index.tsx');
        await writeFile(entry, 'export default () => <section className="shared">Hello</section>;');

        const { html, extraSources } = await renderHtmlPageWithSources(entry);
        expect(html).toContain('.shared{color:red}');
        expect(html).toContain('<section class="shared">Hello</section>');
        expect(extraSources.some(file => file.endsWith('base.css'))).toBe(true);
        expect(extraSources.some(file => file.endsWith('helper.ts'))).toBe(true);
    });
});
