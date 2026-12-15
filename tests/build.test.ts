import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { publishBuild } from '../scripts/bundler/publish';
import { PATHS } from '../scripts/config/constants';
import { resolveGadgetBuildPlan } from '../scripts/gadgets/loader';

vi.mock('../scripts/config/constants', async importOriginal => {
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
        const definition = join(unlisted, 'definition.yaml');
        Object.assign(PATHS, { gadgets });
        await mkdir(unlisted, { recursive: true });
        await writeFile(join(gadgets, 'Gadgets-definition-list.yaml'), '[]');
        await writeFile(join(unlisted, 'Gadget-Unlisted.js'), '/* fixture */');
        const options = [
            'ResourceLoader: true',
            'hidden: false',
            'default: false',
            'type: general',
            'rights: []',
            'dependencies: []',
            'files: [Unlisted.js]',
        ].join('\n');

        await writeFile(definition, `${options}\nenable: true\n`);
        await expect(resolveGadgetBuildPlan()).rejects.toThrow(
            'Enabled gadget "Unlisted" is not listed',
        );
        await writeFile(definition, `${options}\nenable: false\n`);
        await expect(resolveGadgetBuildPlan()).resolves.toMatchObject({
            enabledGadgets: [],
            totalCount: 1,
        });
    });
});
