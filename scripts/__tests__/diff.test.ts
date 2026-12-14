import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MEDIAWIKI } from '../config/constants';
import { diffDeploy, hashPages, sha256 } from '../wiki/diff';

void describe('wiki/diff', () => {
    void it('detects created, updated, unchanged, and deleted pages', () => {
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

        assert.deepEqual(toUpdate, [
            { title: 'MediaWiki:Changed.js', content: 'new', action: 'update' },
            { title: 'MediaWiki:Added.js', content: 'fresh', action: 'create' },
        ]);
        assert.deepEqual(toDelete, ['MediaWiki:Removed.js']);
    });

    void it('never deletes pages on initial empty state or when allowDelete is false', () => {
        const newHashes = hashPages({ 'MediaWiki:A.js': 'a' });

        assert.deepEqual(diffDeploy({}, newHashes).toDelete, []);
        assert.deepEqual(
            diffDeploy({ 'MediaWiki:Old.js': sha256('old') }, newHashes, false).toDelete,
            [],
        );
    });
});
