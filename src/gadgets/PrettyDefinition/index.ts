const GADGET_DEF_RE = /^(\s*)([\w_-]+)\s*\[([^\]]*)\](.*)$/;
const OPTION_KV_RE = /^([A-Za-z]+)(\s*)=(\s*)(.*)$/;
const GADGET_FILE_RE = /^[\w_\-.]+\.(?:css|js(?:on)?)$/;

const makeGadgetId = (gadgetName: string): string => `Gadget-${gadgetName}`;

const createLink = (href: string, text: string): HTMLAnchorElement => {
    const a = document.createElement('a');
    a.href = href;
    a.textContent = text;
    return a;
};

const createWikilink = (page: string, text?: string): HTMLAnchorElement =>
    createLink(mw.util.getUrl(page), text ?? page);

const createGadgetSourceLink = (sourcePage: string): HTMLAnchorElement =>
    createWikilink(`MediaWiki:Gadget-${sourcePage}`, sourcePage);

const createGadgetAnchorLink = (gadgetName: string, text?: string): HTMLAnchorElement =>
    createLink(`#${makeGadgetId(gadgetName)}`, text ?? gadgetName);

const appendCommaValues = (
    parent: DocumentFragment,
    rawValue: string,
    buildNode: (item: string) => Node,
): void => {
    const items = rawValue.split(',');
    items.forEach((rawItem, idx) => {
        if (idx > 0) {
            parent.append(document.createTextNode(', '));
        }
        const trimmed = rawItem.trim();
        parent.append(trimmed ? buildNode(trimmed) : document.createTextNode(rawItem));
    });
};

const appendOptionNodes = (
    parent: DocumentFragment,
    rawOption: string,
    wgFormattedNamespaces: Record<number, string>,
): void => {
    const trimmed = rawOption.trim();
    const match = OPTION_KV_RE.exec(trimmed);
    if (!match) {
        parent.append(document.createTextNode(trimmed));
        return;
    }
    const [, key = '', ws1 = '', ws2 = '', value = ''] = match;
    switch (key) {
        case 'dependencies': {
            parent.append(document.createTextNode(`${key}${ws1}=${ws2}`));
            appendCommaValues(parent, value, dependency => {
                const gadgetMatch = /^ext\.gadget\.(.+)$/.exec(dependency);
                if (gadgetMatch?.[1]) {
                    return createGadgetAnchorLink(gadgetMatch[1], dependency);
                }
                return createWikilink(`mw:ResourceLoader/Core modules#${dependency}`, dependency);
            });
            break;
        }
        case 'rights': {
            parent.append(
                createWikilink('mw:Manual:User_rights#List_of_permissions', key),
                document.createTextNode(`${ws1}=${ws2}${value.replace(/\s*,\s*/g, ', ')}`),
            );
            break;
        }
        case 'skins': {
            parent.append(
                createWikilink('mw:Manual:Skins', 'skins'),
                document.createTextNode(`${ws1}=${ws2}`),
            );
            appendCommaValues(parent, value, skin => createWikilink(`mw:Skin:${skin}`, skin));
            break;
        }
        case 'peers': {
            parent.append(document.createTextNode(`${key}${ws1}=${ws2}`));
            appendCommaValues(parent, value, peer => createGadgetAnchorLink(peer));
            break;
        }
        case 'namespaces': {
            parent.append(document.createTextNode(`${key}${ws1}=${ws2}`));
            appendCommaValues(parent, value, namespaceId => {
                const namespaceNumber = Number.parseInt(namespaceId, 10);
                if (!Number.isNaN(namespaceNumber)) {
                    const namespaceName = wgFormattedNamespaces[namespaceNumber];
                    if (namespaceName !== undefined) {
                        const abbr = document.createElement('abbr');
                        abbr.title = namespaceName === '' ? '(main)' : namespaceName;
                        abbr.textContent = namespaceId;
                        return abbr;
                    }
                }
                return document.createTextNode(namespaceId);
            });
            break;
        }
        case 'categories': {
            parent.append(document.createTextNode(`${key}${ws1}=${ws2}`));
            appendCommaValues(parent, value, categoryName =>
                createWikilink(`Category:${categoryName}`, categoryName),
            );
            break;
        }
        default: {
            parent.append(
                document.createTextNode(`${key}${ws1}=${ws2}${value.replace(/\s*,\s*/g, ', ')}`),
            );
            break;
        }
    }
};

const buildDefinitionFragment = (
    line: string,
    wgFormattedNamespaces: Record<number, string>,
): { gadgetName: string; fragment: DocumentFragment } | null => {
    const match = GADGET_DEF_RE.exec(line);
    if (!match?.[2]) {
        return null;
    }
    const [, leadingWs = '', gadgetName, rawOptions = '', tail = ''] = match;
    const fragment = document.createDocumentFragment();
    if (leadingWs) {
        fragment.append(document.createTextNode(leadingWs));
    }
    fragment.append(createGadgetSourceLink(gadgetName), document.createTextNode(' ['));

    const options = rawOptions.split('|');
    options.forEach((opt, idx) => {
        if (idx > 0) {
            fragment.append(document.createTextNode(' | '));
        }
        appendOptionNodes(fragment, opt, wgFormattedNamespaces);
    });

    fragment.append(document.createTextNode(']'));

    if (tail) {
        const parts = tail.split('|');
        parts.forEach((rawPart, idx) => {
            if (idx > 0) {
                fragment.append(document.createTextNode(' | '));
            }
            const trimmed = rawPart.trim();
            if (!trimmed) {
                return;
            }
            if (GADGET_FILE_RE.test(trimmed)) {
                fragment.append(createGadgetSourceLink(trimmed));
            } else {
                fragment.append(document.createTextNode(trimmed));
            }
        });
    }

    return { gadgetName, fragment };
};

(() => {
    const { wgPageName, wgFormattedNamespaces } = mw.config.get([
        'wgPageName',
        'wgFormattedNamespaces',
    ]);

    if (wgPageName !== 'MediaWiki:Gadgets-definition') {
        return;
    }

    $(() => {
        const parserOutput = document.querySelector('.mw-parser-output');
        if (!parserOutput) {
            return;
        }

        const listItems = parserOutput.querySelectorAll<HTMLLIElement>('ul > li');
        listItems.forEach(element => {
            if (
                element.closest('.gadgets-validation, #toc, .toc, .mw-content-toc') ||
                element.children.length > 0
            ) {
                return;
            }
            const parsed = buildDefinitionFragment(
                element.textContent ?? '',
                wgFormattedNamespaces,
            );
            if (!parsed) {
                return;
            }
            element.id = makeGadgetId(parsed.gadgetName);
            element.replaceChildren(parsed.fragment);
        });

        const preBlocks = parserOutput.querySelectorAll<HTMLPreElement>('pre');
        preBlocks.forEach(element => {
            if (element.closest('.gadgets-validation')) {
                return;
            }
            const lines = (element.textContent ?? '').split('\n');
            const fragment = document.createDocumentFragment();
            let modified = false;
            lines.forEach((line, idx) => {
                if (idx > 0) {
                    fragment.append(document.createTextNode('\n'));
                }
                const parsed = buildDefinitionFragment(line, wgFormattedNamespaces);
                if (parsed) {
                    modified = true;
                    fragment.append(parsed.fragment);
                } else {
                    fragment.append(document.createTextNode(line));
                }
            });
            if (modified) {
                element.replaceChildren(fragment);
            }
        });
    });
})();
