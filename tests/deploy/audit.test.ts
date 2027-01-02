import { expect, it, vi } from 'vitest';
import { auditDeployment } from '../../scripts/wiki/audit';
import { hashPages, sha256 } from '../../scripts/wiki/diff';
import type { WikiReader } from '../../scripts/wiki/reader';
import {
    type DeploymentState,
    parseState,
    serializeState,
    stateHashes,
} from '../../scripts/wiki/state';

const title = 'MediaWiki:Gadget-A.js';
const hash = sha256('original');
const deployment = {
    commit: 'a'.repeat(40),
    timestamp: '2027-01-01T00:00:00Z',
    runId: '123',
    status: 'partial',
} as const;

it('preserves legacy hashes and separates the manifest revision from page revisions', () => {
    const legacy = parseState(JSON.stringify({ [title]: hash }), 42);
    expect(legacy.pages).toEqual({ [title]: { hash } });
    const raw = serializeState({
        version: 2,
        deployment,
        pages: { [title]: { hash, revision: 10 } },
    });
    const current = parseState(raw, 43);
    expect(current.deployment).toEqual(deployment);
    expect(current.revision).toBe(43);
    expect(current.pages[title]?.revision).toBe(10);
    expect(stateHashes(current)).toEqual(stateHashes(legacy));
});

it.each([
    { version: 3, pages: {} },
    { [title]: 'invalid' },
    { version: 2, deployment, pages: { [title]: { hash, revision: 0 } } },
    { 'MediaWiki:Deployment.json': hash },
])('rejects malformed state %j', value => {
    expect(() => parseState(JSON.stringify(value), 1)).toThrow(/invalid|too_small|custom/iu);
});

const page = (content: string) => ({ content, revision: 9, contentModel: 'wikitext' });
const readerFor = (state: DeploymentState): WikiReader => ({
    fetchDeploymentState: async () => state,
    readCurrent: async () => undefined,
    readPages: async () =>
        new Map([
            [title, page('manual edit')],
            ['MediaWiki:Gadget-B', page('old description')],
        ]),
});

it('reports partial deployments, modified unchanged targets and missing retired pages', async () => {
    const reader = readerFor({
        revision: 1,
        deployment,
        pages: { [title]: { hash }, 'MediaWiki:Gadget-Old.js': { hash } },
    });
    await expect(auditDeployment(hashPages({ [title]: 'original' }), {}, reader)).rejects.toThrow(
        /partial.*Modified tracked page.*Missing tracked page/su,
    );
});

it('distinguishes eligible first adoption from a conflicting untracked script', async () => {
    const reader = readerFor({ revision: 1, pages: {} });
    await expect(
        auditDeployment(hashPages({ 'MediaWiki:Gadget-B': '{{Gadget|name=B}}' }), {}, reader),
    ).resolves.toBeUndefined();
    await expect(auditDeployment(hashPages({ [title]: 'original' }), {}, reader)).rejects.toThrow(
        'Untracked page conflicts',
    );
});

it('discards an audit if a concurrent deployment changed the manifest', async () => {
    const reader = readerFor({ revision: 2, pages: {} });
    vi.spyOn(reader, 'fetchDeploymentState').mockResolvedValueOnce({ revision: 1, pages: {} });
    await expect(auditDeployment({}, {}, reader)).rejects.toThrow('changed during audit');
});

it('does not fail audit when a retired Html page is edited or removed online', async () => {
    const reader: WikiReader = {
        fetchDeploymentState: async () => ({
            revision: 1,
            pages: { 'Html:Retired': { hash } },
        }),
        readCurrent: async () => undefined,
        readPages: async () => new Map([['Html:Retired', undefined]]),
    };
    await expect(auditDeployment({}, {}, reader)).resolves.toBeUndefined();
});
