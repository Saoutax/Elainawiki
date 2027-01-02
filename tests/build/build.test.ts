import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stringify } from 'smol-toml';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildAll, planBuild } from '../../scripts/bundler';
import { publishBuild } from '../../scripts/bundler/publish';
import { PATHS } from '../../scripts/config/constants';
import { resolveGadgetBuildPlan } from '../../scripts/gadgets/loader';
import { diffDeploy, hashPages, loadDistArtifacts } from '../../scripts/wiki/diff';

vi.mock('../../scripts/config/constants', async importOriginal => {
    const actual = await importOriginal<{ PATHS: typeof PATHS }>();
    return { ...actual, PATHS: { ...actual.PATHS } };
});

let root: string;

beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'elainawiki-build-'));
});

afterEach(async () => {
    await rm(root, { recursive: true, force: true });
});

describe('build publication', () => {
    it('replaces the complete previous output and removes obsolete files', async () => {
        const dist = join(root, 'dist');
        const stage = join(root, 'stage');
        await mkdir(dist);
        await mkdir(stage);
        await writeFile(join(dist, 'obsolete.js'), 'old');
        await writeFile(join(stage, 'manifest.json'), '{}');

        await publishBuild(stage, dist);

        expect(await readFile(join(dist, 'manifest.json'), 'utf8')).toBe('{}');
        await expect(readFile(join(dist, 'obsolete.js'))).rejects.toMatchObject({ code: 'ENOENT' });
    });

    it('restores the last complete output when promotion fails', async () => {
        const dist = join(root, 'dist');
        await mkdir(dist);
        await writeFile(join(dist, 'manifest.json'), 'previous');

        await expect(publishBuild(join(root, 'missing-stage'), dist)).rejects.toMatchObject({
            code: 'ENOENT',
        });

        expect(await readFile(join(dist, 'manifest.json'), 'utf8')).toBe('previous');
        await expect(
            readFile(join(root, 'dist.lock', 'previous', 'manifest.json')),
        ).rejects.toMatchObject({
            code: 'ENOENT',
        });
    });

    it('refuses to mutate dist while another publication holds the lock', async () => {
        const dist = join(root, 'dist');
        const stage = join(root, 'stage');
        await mkdir(dist);
        await mkdir(stage);
        await mkdir(`${dist}.lock`);
        await writeFile(join(dist, 'manifest.json'), 'previous');

        await expect(publishBuild(stage, dist)).rejects.toThrow('Build publication is locked');
        expect(await readFile(join(dist, 'manifest.json'), 'utf8')).toBe('previous');
    });
});

describe('gadget discovery', () => {
    it('rejects enabled unlisted gadgets but allows disabled unlisted gadgets', async () => {
        const gadgets = join(root, 'gadgets');
        const unlisted = join(gadgets, 'Unlisted');
        const definition = join(unlisted, 'definition.toml');
        Object.assign(PATHS, { gadgets });
        await mkdir(unlisted, { recursive: true });
        await writeFile(join(gadgets, 'Gadgets-definition-list.toml'), 'sections = []');
        await writeFile(join(unlisted, 'Gadget-Unlisted.js'), '/* fixture */');
        const options = { files: ['Unlisted.js'] };
        await writeFile(definition, stringify(options));
        await expect(resolveGadgetBuildPlan()).rejects.toThrow(
            'Enabled gadget "Unlisted" is not listed',
        );
        await writeFile(definition, stringify({ ...options, enable: false }));
        await expect(resolveGadgetBuildPlan()).resolves.toMatchObject({
            enabledGadgets: [],
            totalCount: 1,
        });
    });

    it('rejects invalid gadget directory IDs, duplicate sections, and unsupported file extensions', async () => {
        const gadgets = join(root, 'gadgets');
        Object.assign(PATHS, { gadgets });
        await mkdir(join(gadgets, 'section-Bad'), { recursive: true });
        await writeFile(join(gadgets, 'Gadgets-definition-list.toml'), 'sections = []');
        await writeFile(join(gadgets, 'section-Bad', 'definition.toml'), 'enable = false');
        await expect(resolveGadgetBuildPlan()).rejects.toThrow('Invalid gadget ID');

        await rm(join(gadgets, 'section-Bad'), { recursive: true, force: true });
        await mkdir(join(gadgets, 'GoodA'), { recursive: true });
        await writeFile(join(gadgets, 'GoodA', 'definition.toml'), 'files = ["GoodA.txt"]');
        await writeFile(join(gadgets, 'GoodA', 'Gadget-GoodA.txt'), 'text');
        await writeFile(
            join(gadgets, 'Gadgets-definition-list.toml'),
            stringify({
                sections: [{ section: 'User', title: '用户', gadgets: ['GoodA'] }],
            }),
        );
        await expect(resolveGadgetBuildPlan()).rejects.toThrow('Unsupported file extension');

        await writeFile(join(gadgets, 'GoodA', 'definition.toml'), 'enable = false');
        await writeFile(
            join(gadgets, 'Gadgets-definition-list.toml'),
            stringify({
                sections: [
                    { section: 'Dup', title: '一', gadgets: ['GoodA'] },
                    { section: 'Dup', title: '二', gadgets: ['GoodA'] },
                ],
            }),
        );
        await expect(resolveGadgetBuildPlan()).rejects.toThrow('Duplicate section "Dup"');
    });
});

const writeIndexFixture = async (
    options: Parameters<typeof stringify>[0] = {},
): Promise<string> => {
    const gadgets = join(root, 'gadgets');
    const dir = join(gadgets, 'sample-gadget');
    Object.assign(PATHS, { gadgets });
    await mkdir(dir, { recursive: true });
    await writeFile(
        join(gadgets, 'Gadgets-definition-list.toml'),
        stringify({
            sections: [{ section: 'Test', gadgets: ['sample-gadget'], title: '测试' }],
        }),
    );
    await writeFile(join(dir, 'definition.toml'), stringify(options));
    return dir;
};

describe('conventional gadget entry points', () => {
    it('applies defaults to a sparse definition and keeps explicit rights', async () => {
        const dir = await writeIndexFixture({ rights: ['rollback'] });
        await writeFile(join(dir, 'index.ts'), '');
        const plan = await resolveGadgetBuildPlan();
        expect(plan.definitionText).toContain(
            '* sample-gadget[ResourceLoader|type=general|rights=rollback]|sample-gadget.js',
        );
    });

    it.each([{ enabled: true }, { enable: 'true' }])(
        'rejects invalid TOML options %j',
        async options => {
            await writeIndexFixture(options);
            await expect(resolveGadgetBuildPlan()).rejects.toThrow(
                '[Gadget:sample-gadget] Invalid definition',
            );
        },
    );

    it('rejects malformed TOML', async () => {
        const dir = await writeIndexFixture();
        await writeFile(join(dir, 'definition.toml'), 'rights = [');
        await expect(resolveGadgetBuildPlan()).rejects.toThrow(
            '[Gadget:sample-gadget] Invalid definition',
        );
    });

    it('derives the published names from the directory, with script first', async () => {
        const dir = await writeIndexFixture();
        await writeFile(join(dir, 'index.ts'), '');
        await writeFile(join(dir, 'index.css'), '');
        await writeFile(join(dir, 'helper.ts'), '');
        const plan = await resolveGadgetBuildPlan();
        expect(plan.enabledGadgets[0]?.resolvedFiles).toEqual([
            { srcFile: join(dir, 'index.ts'), outName: 'Gadget-sample-gadget.js' },
            { srcFile: join(dir, 'index.css'), outName: 'Gadget-sample-gadget.css' },
        ]);
        expect(plan.definitionText).toContain('|sample-gadget.js|sample-gadget.css');
    });

    it('supports plain JavaScript with the same script-first order', async () => {
        const dir = await writeIndexFixture();
        await writeFile(join(dir, 'index.js'), '');
        await writeFile(join(dir, 'index.css'), '');
        const plan = await resolveGadgetBuildPlan();
        expect(plan.definitionText).toContain('|sample-gadget.js|sample-gadget.css');
    });

    it('rejects missing and competing default scripts', async () => {
        const dir = await writeIndexFixture();
        await expect(resolveGadgetBuildPlan()).rejects.toThrow('when files is not set');
        await writeFile(join(dir, 'index.ts'), '');
        await writeFile(join(dir, 'index.js'), '');
        await expect(resolveGadgetBuildPlan()).rejects.toThrow('Use either index.ts or index.js');
    });

    it('preserves the explicit list for legacy gadgets', async () => {
        const dir = await writeIndexFixture({ files: ['legacy.js'] });
        await writeFile(join(dir, 'Gadget-legacy.ts'), '');
        await writeFile(join(dir, 'index.js'), '');
        const plan = await resolveGadgetBuildPlan();
        expect(plan.enabledGadgets[0]?.resolvedFiles).toEqual([
            { srcFile: join(dir, 'Gadget-legacy.ts'), outName: 'Gadget-legacy.js' },
        ]);
    });
});

describe('shared build planning', () => {
    it('rejects a duplicate output before writing dist', async () => {
        await writeIndexFixture();
        const global = join(root, 'global');
        const dist = join(root, 'dist');
        Object.assign(PATHS, { global, html: join(root, 'html'), dist });
        await mkdir(global);
        await writeFile(join(global, 'Common.js'), '');
        await writeFile(join(global, 'Common.ts'), '');
        await writeFile(join(root, 'gadgets', 'sample-gadget', 'index.ts'), '');
        await expect(planBuild()).rejects.toThrow('Duplicate build output path');
        await expect(readFile(join(dist, 'manifest.json'))).rejects.toMatchObject({
            code: 'ENOENT',
        });
    });

    it('rejects a shared Wiki target even when output paths are distinct', async () => {
        const gadget = await writeIndexFixture();
        const global = join(root, 'global');
        Object.assign(PATHS, { global, html: join(root, 'html') });
        await mkdir(global);
        await writeFile(join(global, 'Gadget-sample-gadget.js'), '');
        await writeFile(join(gadget, 'index.ts'), '');
        await expect(planBuild()).rejects.toThrow('Duplicate target wiki page title');
    });
});

describe('message deployment', () => {
    it('round-trips messages and retires each group with its owner', async () => {
        const description = { name: '说明', 'zh-tw': { name: '覆寫' } };
        const dir = await writeIndexFixture({ description });
        await writeFile(join(dir, 'index.css'), 'body {color: red}');
        const dist = join(root, 'dist');
        Object.assign(PATHS, {
            global: join(root, 'global'),
            html: join(root, 'html'),
            dist,
            distGadgets: join(dist, 'gadgets'),
            manifest: join(dist, 'manifest.json'),
        });
        const built = await buildAll();
        expect((await loadDistArtifacts()).pages).toEqual(built.pages);
        expect(built.pages['MediaWiki:Gadget-section-Test']).toBe('测试');
        expect(built.pages['MediaWiki:Gadget-section-Test/zh-tw']).toBe('測試');
        expect(built.pages['MediaWiki:Gadget-sample-gadget/zh-hant']).toBe('{{Gadget|name=覆寫}}');
        expect(built.pages['MediaWiki:Gadgets-definition']).not.toContain('description');
        const oldState = Object.fromEntries(
            Object.entries(hashPages(built.pages)).map(([title, entry]) => [title, entry.hash]),
        );
        await writeFile(join(dir, 'definition.toml'), stringify({ enable: false, description }));
        const disabled = hashPages((await buildAll()).pages);
        const removed = diffDeploy(oldState, disabled).toDelete;
        expect(removed).toHaveLength(7);
        expect(removed.every(title => title.startsWith('MediaWiki:Gadget-sample-gadget'))).toBe(
            true,
        );
        expect(diffDeploy(oldState, disabled, false).toDelete).toEqual([]);
        await writeFile(join(PATHS.gadgets, 'Gadgets-definition-list.toml'), 'sections = []');
        const empty = hashPages((await buildAll()).pages);
        expect(
            diffDeploy(oldState, empty).toDelete.filter(title =>
                title.startsWith('MediaWiki:Gadget-section-Test'),
            ),
        ).toHaveLength(6);
    });
});
