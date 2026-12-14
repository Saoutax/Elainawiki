import { DEFINITION_FILE, MANIFEST_TITLE } from '../artifacts';
import type { Artifact } from '../artifacts';

export type Manifest = Record<string, string>;

export const parseManifest = (content: string | null): Manifest => {
    if (content === null) {
        return {};
    }

    const value: unknown = JSON.parse(content);
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new Error('Invalid deployment manifest: expected a title-to-hash object');
    }
    const entries = Object.entries(value);
    if (
        entries.some(
            ([title, hash]) =>
                !title.startsWith('MediaWiki:') ||
                title === MANIFEST_TITLE ||
                typeof hash !== 'string' ||
                !/^[a-f0-9]{64}$/.test(hash),
        )
    ) {
        throw new Error(
            'Invalid deployment manifest: expected MediaWiki titles and SHA-256 hashes',
        );
    }
    return Object.fromEntries(entries);
};

export const synchronize = async (
    artifacts: Array<Artifact>,
    previous: Manifest,
    save: (title: string, content: string) => Promise<void>,
) => {
    const current = Object.fromEntries(artifacts.map(({ title, hash }) => [title, hash]));
    const updates = artifacts.filter(({ title, hash }) => previous[title] !== hash);
    const definitionTitle = `MediaWiki:${DEFINITION_FILE}`;

    // Only publish a definition after all the assets it references were saved.
    for (const { title, content } of updates.filter(({ title }) => title !== definitionTitle)) {
        await save(title, content);
    }
    for (const { title, content } of updates.filter(({ title }) => title === definitionTitle)) {
        await save(title, content);
    }

    // A retired title leaves the manifest, not the wiki. Save the manifest last:
    // if any edit failed, the next deployment can retry against the previous one.
    if (updates.length > 0 || Object.keys(previous).some(title => !Object.hasOwn(current, title))) {
        await save(MANIFEST_TITLE, JSON.stringify(current));
    }
    return updates.length;
};
