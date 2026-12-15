import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

it('splits requests, retries failed links on additions, and handles the added anchor itself', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    class Link {
        dataset: { gp?: string } = {};
        classList = { contains: () => true };
        nextElementSibling: { tagName: string } | null = null;
        readonly name: string;
        constructor(name: string) {
            this.name = name;
        }
        getAttribute() {
            return `/wiki/User:${this.name}`;
        }
        matches() {
            return true;
        }
        after() {
            this.nextElementSibling = { tagName: 'SUP' };
        }
    }
    const links = Array.from({ length: 51 }, (_, i) => new Link(`User${i}`));
    let observe: ((records: Array<{ addedNodes: Link[] }>) => void) | undefined;
    vi.stubGlobal('Element', Link);
    vi.stubGlobal(
        'MutationObserver',
        class {
            constructor(handler: NonNullable<typeof observe>) {
                observe = handler;
            }
            observe() {}
        },
    );
    vi.stubGlobal('document', {
        body: {},
        querySelectorAll: () => links.filter(link => !link.dataset.gp),
        createElement: () => ({ style: {}, append() {}, cloneNode: () => ({}) }),
    });
    const get = vi.fn<(params: { ususers: string }) => Promise<unknown>>(async ({ ususers }) => ({
        query: { users: ususers.split('|').map(name => ({ name, groups: ['sysop'] })) },
    }));
    get.mockRejectedValueOnce(new Error('temporary'));
    vi.stubGlobal('mw', {
        Api: class {
            get = get;
        },
    });
    await import('../src/gadgets/MarkRights/Gadget-MarkRights');
    await vi.waitFor(() => expect(links[50]?.dataset.gp).toBe('1'));
    expect(get.mock.calls.map(([params]) => params.ususers.split('|').length)).toEqual([50, 1]);
    expect(links[0]?.dataset.gp).toBeUndefined();
    const added = new Link('Another');
    links.push(added);
    observe?.([{ addedNodes: [added] }]);
    observe?.([{ addedNodes: [added] }]);
    await vi.waitFor(() => expect(added.dataset.gp).toBe('1'));
    expect(links.every(link => link.nextElementSibling?.tagName === 'SUP')).toBe(true);
    expect(get.mock.calls.map(([params]) => params.ususers.split('|').length)).toEqual([
        50, 1, 50, 1,
    ]);
});
