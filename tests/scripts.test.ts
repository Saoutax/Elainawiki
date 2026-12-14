import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
    assertUniqueOutputs,
    DEFINITION_FILE,
    MANIFEST_TITLE,
    readArtifacts,
} from '../scripts/artifacts';
import type { Artifact } from '../scripts/artifacts';
import { build } from '../scripts/build/build';
import { parseManifest, synchronize } from '../scripts/deploy/manifest';

const hash = 'a'.repeat(64);
const definition = `MediaWiki:${DEFINITION_FILE}`;
const gadget = 'MediaWiki:Gadget-Demo.js';
const artifacts: Artifact[] = [
    { title: definition, content: 'definition', hash },
    { title: gadget, content: 'javascript', hash },
];

test('plans reject flattened Wiki title collisions, including case/space differences', () => {
    assert.throws(
        () => assertUniqueOutputs(['gadgets/A/Gadget-X.js', 'gadgets/B/Gadget-x.js']),
        /collision/,
    );
    assert.throws(
        () => assertUniqueOutputs(['global/Group_Admin.css', 'global/Group Admin.css']),
        /collision/,
    );
});

test('publishes assets before the definition and the manifest last', async () => {
    const writes: string[] = [];
    assert.equal(
        await synchronize(artifacts, {}, async title => {
            writes.push(title);
        }),
        2,
    );
    assert.deepEqual(writes, [gadget, definition, MANIFEST_TITLE]);
});

test('does not send an edit for an unchanged deployment', async () => {
    assert.equal(
        await synchronize(artifacts, { [definition]: hash, [gadget]: hash }, async title =>
            assert.fail(title),
        ),
        0,
    );
});

test('retired titles are removed from the manifest without touching the old Wiki page', async () => {
    const writes: Array<[string, string]> = [];
    assert.equal(
        await synchronize(
            artifacts,
            { [definition]: hash, [gadget]: hash, 'MediaWiki:Gadget-Old.js': hash },
            async (title, content) => {
                writes.push([title, content]);
            },
        ),
        0,
    );
    assert.deepEqual(writes, [
        [MANIFEST_TITLE, JSON.stringify({ [definition]: hash, [gadget]: hash })],
    ]);
});

test('an interrupted asset edit never publishes the definition or manifest', async () => {
    const writes: string[] = [];
    await assert.rejects(
        synchronize(artifacts, {}, async title => {
            writes.push(title);
            throw new Error('edit failed');
        }),
        /edit failed/,
    );
    assert.deepEqual(writes, [gadget]);
});

test('rejects malformed manifests while allowing a first deploy', () => {
    assert.deepEqual(parseManifest(null), {});
    assert.deepEqual(parseManifest(JSON.stringify({ [gadget]: hash })), { [gadget]: hash });
    for (const bad of ['[]', 'null', '{} nope', '{"MediaWiki:Gadget-Demo.js":"old"}', '{"A":1}']) {
        assert.throws(() => parseManifest(bad));
    }
});

test('builds TS/CSS and validates references before replacing valid output', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'elaina-test-'));
    t.after(async () => rm(dir, { recursive: true, force: true }));
    const src = join(dir, 'src');
    const dist = join(dir, 'dist');
    const demo = join(src, 'gadgets', 'Demo');
    await mkdir(demo, { recursive: true });
    await writeFile(
        join(src, 'gadgets', 'Gadgets-definition-list.yaml'),
        '- section: User\n  gadgets: [Demo]\n',
    );
    const config = join(demo, 'definition.yaml');
    await writeFile(
        config,
        'ResourceLoader: true\nnamespaces: [0, 2]\nenable: true\nfiles: [Gadget-Demo.js, Gadget-Demo.css]\n',
    );
    await writeFile(
        join(demo, 'Gadget-Demo.ts'),
        'const greeting: string = "foo"; console.log(greeting);',
    );
    await writeFile(join(demo, 'Gadget-Demo.css'), '.test { color: red; }');

    await build(src, dist);
    const titlePath = join(dist, 'gadgets', DEFINITION_FILE);
    const text = await readFile(titlePath, 'utf8');
    assert.match(text, /\* Demo\[ResourceLoader\|namespaces=0,2\]\|Demo.js\|Demo.css/);
    const built = await readArtifacts(dist);
    assert.equal(built.length, 3);
    assert.match(built.find(item => item.title === gadget)?.content ?? '', /<nowiki>/);

    await writeFile(join(demo, 'Gadget-Demo.js'), 'console.log(0);');
    await assert.rejects(build(src, dist), /collision/);
    await rm(join(demo, 'Gadget-Demo.js'));
    await writeFile(config, 'enable: true\nfiles: [Gadget-Missing.js]\n');
    await assert.rejects(build(src, dist), /missing from the build/);
    assert.equal(await readFile(titlePath, 'utf8'), text);
});
