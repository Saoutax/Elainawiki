import { z } from 'zod';
import { MEDIAWIKI } from '../config/constants';

const title = z
    .string()
    .regex(/^(?:MediaWiki|Html):[^|\r\n]+$/u)
    .refine(value => value !== MEDIAWIKI.deploymentState);
const hash = z.string().regex(/^[0-9a-f]{64}$/u);
const page = z.strictObject({ hash, revision: z.number().int().positive().optional() });
const manifest = z.strictObject({
    version: z.literal(2),
    deployment: z.strictObject({
        commit: z.string().regex(/^[0-9a-f]{40}$/u),
        timestamp: z.iso.datetime(),
        status: z.enum(['complete', 'partial']),
        runId: z.string().regex(/^\d+$/u).optional(),
    }),
    pages: z.record(title, page),
});
export type Manifest = z.infer<typeof manifest>;

export interface DeploymentState {
    pages: Manifest['pages'];
    deployment?: Manifest['deployment'];
    revision: number | undefined;
}

export const parseState = (content: string, revision: number): DeploymentState => {
    const raw: unknown = JSON.parse(content);
    if (raw && typeof raw === 'object' && 'version' in raw) {
        return { ...manifest.parse(raw), revision };
    }
    const hashes = z.record(title, hash).parse(raw);
    return {
        pages: Object.fromEntries(
            Object.entries(hashes).map(([key, value]) => [key, { hash: value }]),
        ),
        revision,
    };
};

export const stateHashes = (state: DeploymentState): Record<string, string> =>
    Object.fromEntries(Object.entries(state.pages).map(([key, value]) => [key, value.hash]));

export const serializeState = (state: Manifest): string => JSON.stringify(manifest.parse(state));
