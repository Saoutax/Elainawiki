import { describe, expect, it } from 'vitest';
import { MEDIAWIKI } from '../scripts/config/constants';
import { diffDeploy, hashPages, sha256 } from '../scripts/wiki/diff';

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
});
