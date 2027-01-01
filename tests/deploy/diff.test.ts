import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { buildAll } from '../../scripts/bundler';
import { MEDIAWIKI, PATHS } from '../../scripts/config/constants';
import { diffDeploy, hashPages, loadDistArtifacts, sha256 } from '../../scripts/wiki/diff';

vi.mock('../../scripts/config/constants', async importOriginal => {
    const actual = await importOriginal<{ PATHS: typeof PATHS }>();
    return { ...actual, PATHS: { ...actual.PATHS } };
});

describe('wiki/diff', () => {
    it('detects created, updated, unchanged, and deleted pages', () => {
        const oldState: Record<string, string> = {
            'MediaWiki:Same.js': sha256('same'),
            'MediaWiki:Changed.js': sha256('old'),
            'MediaWiki:Removed.js': sha256('gone'),
            [MEDIAWIKI.gadgetsDefinition]: sha256('old-def'),
        };

        const newHashes = hashPages({
            'MediaWiki:Same.js': 'same',
            'MediaWiki:Changed.js': 'new',
            'MediaWiki:Added.js': 'fresh',
        });

        const { toUpdate, toDelete } = diffDeploy(oldState, newHashes);

        expect(toUpdate).toEqual([
            { title: 'MediaWiki:Changed.js', content: 'new', action: 'update' },
            { title: 'MediaWiki:Added.js', content: 'fresh', action: 'create' },
        ]);
        expect(toDelete).toEqual(['MediaWiki:Removed.js']);
    });

    it('never deletes pages on initial empty state or when allowDelete is false', () => {
        const newHashes = hashPages({ 'MediaWiki:A.js': 'a' });

        expect(diffDeploy({}, newHashes).toDelete).toEqual([]);
        expect(
            diffDeploy({ 'MediaWiki:Old.js': sha256('old') }, newHashes, false).toDelete,
        ).toEqual([]);
    });

    it('updates HTML pages incrementally and keeps removed HTML pages online', () => {
        const oldHash = { 'Html:Mainpage': sha256('old'), 'Html:Previous': sha256('previous') };
        const changed = diffDeploy(oldHash, hashPages({ 'Html:Mainpage': 'new' }));
        expect(changed.toUpdate).toEqual([
            { title: 'Html:Mainpage', content: 'new', action: 'update' },
        ]);
        expect(changed.toDelete).toEqual([]);
        expect(diffDeploy(oldHash, hashPages({ 'Html:Mainpage': 'old' }))).toEqual({
            toUpdate: [],
            toDelete: [],
        });
    });

    it('loads the same homepage fragment and target model from memory and dist', async () => {
        const root = await mkdtemp(join(tmpdir(), 'elainawiki-html-'));
        const dist = join(root, 'dist');
        const originalPaths = { ...PATHS };
        Object.assign(PATHS, {
            dist,
            distGadgets: join(dist, 'gadgets'),
            manifest: join(dist, 'manifest.json'),
        });
        try {
            const built = await buildAll();
            const loaded = await loadDistArtifacts();
            const fragment = built.pages['Html:Mainpage'];
            expect(fragment).toContain('<div id="home" class="elaina-home">');
            expect(fragment).toContain('炭之魔女');
            expect(fragment).not.toMatch(/<!doctype|<main/i);
            expect(fragment).toContain('<style>');
            expect(fragment).toContain('<script>');
            expect(fragment).toContain('family=Cinzel');
            expect(loaded.pages).toEqual(built.pages);
            const definition = built.pages[MEDIAWIKI.gadgetsDefinition] ?? '';
            expect(definition).not.toContain('Homepage');
            expect(built.pages['MediaWiki:Gadget-Homepage.js']).toBeUndefined();
            expect(built.pages['MediaWiki:Gadget-HomepageStyles.css']).toBeUndefined();
            expect(definition).not.toContain('libOOUIDialog');
            expect(definition).not.toContain('oojs-ui');
            expect(built.pages['MediaWiki:Gadget-libOOUIDialog.js']).toBeUndefined();
            for (const gadget of ['InterfaceVariantConverter', 'RollbackSummary']) {
                const line = definition.split('\n').find(item => item.startsWith(`* ${gadget}[`));
                expect(line).toContain('package');
                expect(line).toContain('vue');
                expect(line).toContain('@wikimedia/codex');
                const script = built.pages[`MediaWiki:Gadget-${gadget}.js`];
                expect(script).toContain('require("vue")');
                expect(script).toContain('require("@wikimedia/codex")');
                expect(script).not.toContain('OO.ui');
            }

            const siteStyle = built.pages['MediaWiki:Gadget-SiteStyles.css'];
            expect(siteStyle).toContain('https://fonts.googleapis.com/css2?family=Noto+Serif+SC');
            expect(siteStyle).not.toContain('family=Cinzel');
            expect(loaded.contentModelsByTitle).toEqual({ 'Html:Mainpage': 'html' });
            expect(loaded.contentModelsByTitle).toEqual(built.contentModelsByTitle);

            await writeFile(join(dist, 'html', 'Unlisted.html'), '<p>Unlisted</p>');
            await expect(loadDistArtifacts()).rejects.toThrow('deployment manifest');
        } finally {
            Object.assign(PATHS, originalPaths);
            await rm(root, { recursive: true, force: true });
        }
    });
});
