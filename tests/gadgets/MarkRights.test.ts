import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetModules();
});

class MockLink {
    dataset: { gp?: string } = {};
    classList: { contains: (cls: string) => boolean };
    nextElementSibling: {
        tagName: string;
        classList?: { contains: (cls: string) => boolean };
    } | null = null;
    readonly href: string | null;
    readonly textContent: string;
    constructor(href: string | null, textContent = '', isMwUserLink = true) {
        this.href = href;
        this.textContent = textContent;
        this.classList = { contains: cls => isMwUserLink && cls === 'mw-userlink' };
    }
    getAttribute(attr: string) {
        return attr === 'href' ? this.href : null;
    }
    matches() {
        return true;
    }
    after(node: { className?: string }) {
        this.nextElementSibling = {
            tagName: 'SUP',
            classList: { contains: cls => cls === (node.className ?? 'markrights-badge') },
        };
    }
}

describe('MarkRights', () => {
    it('splits requests, retries failed links on additions, and handles the added anchor itself', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const links = Array.from({ length: 51 }, (_, i) => new MockLink(`/wiki/User:User${i}`));
        let observe: ((records: Array<{ addedNodes: MockLink[] }>) => void) | undefined;
        vi.stubGlobal('Element', MockLink);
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
            createElement: () => ({
                className: '',
                style: {},
                append() {},
                cloneNode() {
                    return this;
                },
            }),
        });
        const get = vi.fn<(params: { ususers: string }) => Promise<unknown>>(
            async ({ ususers }) => ({
                query: { users: ususers.split('|').map(name => ({ name, groups: ['patroller'] })) },
            }),
        );
        get.mockRejectedValueOnce(new Error('temporary'));
        vi.stubGlobal('mw', {
            Api: class {
                get = get;
            },
        });
        await import('../../src/gadgets/MarkRights/index');
        await vi.waitFor(() => expect(links[50]?.dataset.gp).toBe('1'));
        expect(get.mock.calls.map(([params]) => params.ususers.split('|').length)).toEqual([50, 1]);
        expect(links[0]?.dataset.gp).toBeUndefined();
        const added = new MockLink('/wiki/User:Another');
        links.push(added);
        observe?.([{ addedNodes: [added] }]);
        observe?.([{ addedNodes: [added] }]);
        await vi.waitFor(() => expect(added.dataset.gp).toBe('1'));
        expect(links.every(link => link.nextElementSibling?.tagName === 'SUP')).toBe(true);
        expect(get.mock.calls.map(([params]) => params.ususers.split('|').length)).toEqual([
            50, 1, 50, 1,
        ]);
    });

    it('parses redlinks, localized namespaces, normalized usernames, marks IP links, and coexists with footnote <sup>', async () => {
        const redlink = new MockLink('/w/index.php?title=User:Alice_Smith&action=edit&redlink=1');
        const localized = new MockLink('/wiki/%E7%94%A8%E6%88%B7:bob');
        const ipLink = new MockLink('/wiki/Special:Contributions/127.0.0.1');
        const withFootnote = new MockLink('/wiki/User:Carol');
        withFootnote.nextElementSibling = {
            tagName: 'SUP',
            classList: { contains: () => false },
        };
        const links = [redlink, localized, ipLink, withFootnote];
        let observe: ((records: Array<{ addedNodes: MockLink[] }>) => void) | undefined;
        vi.stubGlobal('Element', MockLink);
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
            createElement: () => ({
                className: '',
                style: {},
                append() {},
                cloneNode() {
                    return { className: this.className };
                },
            }),
        });
        const get = vi.fn<(params: { ususers: string }) => Promise<unknown>>(async () => ({
            query: {
                normalized: [{ from: 'bob', to: 'Bob' }],
                users: [
                    { name: 'Alice Smith', groups: ['sysop'] },
                    { name: 'Bob', groups: ['patroller'] },
                    { name: 'Carol', groups: ['bureaucrat'] },
                ],
            },
        }));
        vi.stubGlobal('mw', {
            config: {
                get: (key: string) =>
                    key === 'wgNamespaceIds'
                        ? { user: 2, 用户: 2 }
                        : key === 'wgArticlePath'
                          ? '/wiki/$1'
                          : undefined,
            },
            Api: class {
                get = get;
            },
        });
        await import('../../src/gadgets/MarkRights/index');
        await vi.waitFor(() => expect(withFootnote.dataset.gp).toBe('1'));

        expect(get).toHaveBeenCalledTimes(1);
        expect(get).toHaveBeenCalledWith(
            expect.objectContaining({ ususers: 'Alice Smith|bob|Carol' }),
        );
        expect(redlink.dataset.gp).toBe('1');
        expect(localized.dataset.gp).toBe('1');
        expect(ipLink.dataset.gp).toBe('1');
        expect(ipLink.nextElementSibling).toBeNull();
        expect(withFootnote.nextElementSibling?.classList?.contains('markrights-badge')).toBe(true);

        // Subsequent mutations should NOT re-query already processed links.
        observe?.([{ addedNodes: [ipLink] }]);
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(get).toHaveBeenCalledTimes(1);
    });
});
