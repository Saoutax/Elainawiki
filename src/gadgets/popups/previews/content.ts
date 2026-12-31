import type { Preferences } from '../settings/schema';

export interface Part {
    text: string;
    url?: string;
}
export interface Row {
    parts: Part[];
    change?: 'added' | 'removed' | 'context';
}
export const excerpt = (root: Element | DocumentFragment, p: Preferences, hash: string): Row[] => {
    const rows: Row[] = [];
    let remaining = p.maxPreviewCharacters;
    let sentences = p.maxPreviewSentences;
    root.querySelectorAll(
        'script,style,table,figure,.mw-editsection,.hatnote,.noprint,.reference,.navbox,.metadata,.infobox,.thumb,.toc',
    ).forEach(el => el.remove());
    const heading = hash
        ? Array.from(root.querySelectorAll('[id]')).find(el => el.id === hash)
        : null;
    const sections = root.querySelectorAll('p,h2,h3,h4,li,blockquote,pre');
    for (const el of sections.length ? Array.from(sections) : [root]) {
        if (heading && !(heading.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) {
            continue;
        }
        if (
            el instanceof Element &&
            el.matches('h2,h3,h4') &&
            p.previewCutHeadings &&
            rows.length
        ) {
            break;
        }
        if (
            !el.textContent?.trim() ||
            (el instanceof Element && el.parentElement?.closest('li,blockquote'))
        ) {
            continue;
        }
        const parts: Part[] = [];
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (
            let node = walker.nextNode();
            node && remaining > 0 && sentences > 0;
            node = walker.nextNode()
        ) {
            const link = node.parentElement?.closest('a');
            let text = '';
            for (const char of node.textContent ?? '') {
                text += char;
                if ('。！？!?'.includes(char)) {
                    sentences -= 1;
                }
                remaining -= 1;
                if (!remaining || !sentences) {
                    break;
                }
            }
            const url = link?.getAttribute('href');
            if (url && /^(?:\/[^/]|\.\/|https?:)/i.test(url) && !url.includes('\\')) {
                parts.push({ text, url: new URL(url, location.href).href });
            } else {
                parts.push({ text });
            }
        }
        rows.push({ parts });
        if (!remaining || !sentences) {
            parts.push({ text: '…' });
            break;
        }
        if (p.previewFirstParOnly) {
            break;
        }
    }
    return rows;
};
export const differences = (html: string, p: Preferences): Row[] => {
    const table = document.createElement('template');
    table.innerHTML = `<table>${html}</table>`;
    const rows: Row[] = [];
    let context = 0;
    for (const tr of table.content.querySelectorAll('tr')) {
        const unchanged = tr.querySelector('.diff-context');
        if (unchanged) {
            if (++context <= p.diffContextLines) {
                rows.push({
                    parts: [
                        { text: (unchanged.textContent ?? '').slice(0, p.diffContextCharacters) },
                    ],
                    change: 'context',
                });
            }
        } else {
            context = 0;
            for (const td of tr.querySelectorAll('.diff-deletedline,.diff-addedline')) {
                rows.push({
                    parts: [{ text: td.textContent ?? '' }],
                    change: td.classList.contains('diff-addedline') ? 'added' : 'removed',
                });
            }
        }
        if (rows.length >= p.diffMaxLines) {
            break;
        }
    }
    return rows.slice(0, p.diffMaxLines);
};
