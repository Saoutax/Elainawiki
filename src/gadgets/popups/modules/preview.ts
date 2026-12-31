import { setPopupHTML, setPopupTipsAndHTML } from './htmloutput';
import type { Navpopup } from './navpopup';
import { getValueOf } from './options';
import { pg } from './state';
import { popupString } from './strings';
import { Title } from './titles';
import { parenSplit } from './tools';

/**
 * Lightweight wikitext-to-HTML preview generator (replaces legacy 2006 regex livepreview).
 */
export class Previewmaker {
    originalData: string;
    baseUrl: string;
    owner?: Navpopup | undefined;
    maxCharacters: number;
    maxSentences: number;
    data = '';
    html = '';
    fullLength = 0;

    constructor(wikiText: string, baseUrl: string, owner?: Navpopup) {
        this.originalData = wikiText;
        this.baseUrl = baseUrl;
        this.owner = owner;
        this.maxCharacters = getValueOf<number>('popupMaxPreviewCharacters') || 600;
        this.maxSentences = getValueOf<number>('popupMaxPreviewSentences') || 5;
        this.setData();
    }

    setData(): void {
        const maxSize = Math.max(10000, 2 * this.maxCharacters);
        this.data = this.originalData.slice(0, maxSize);
    }

    private stripBalanced(opening: string, closing: string): void {
        let prev = '';
        while (this.data !== prev) {
            prev = this.data;
            const start = this.data.indexOf(opening);
            if (start === -1) {
                break;
            }
            let depth = 1;
            let pos = start + opening.length;
            while (pos < this.data.length && depth > 0) {
                if (this.data.startsWith(opening, pos)) {
                    depth++;
                    pos += opening.length;
                } else if (this.data.startsWith(closing, pos)) {
                    depth--;
                    pos += closing.length;
                } else {
                    pos++;
                }
            }
            if (depth === 0) {
                this.data = `${this.data.slice(0, start)} ${this.data.slice(pos)}`;
            } else {
                break;
            }
        }
    }

    private esWiki2HtmlPart(data: string): string {
        const reLinks = /(?:\[\[([^|\]]*)(?:\|([^|\]]*))*]]([a-z]*))/gi;
        const articleBase = `${pg.wiki.articlebase ?? ''}/`;
        let match: RegExpExecArray | null;
        let result = '';
        let lastIndex = 0;

        while ((match = reLinks.exec(data))) {
            const target = match[1] ?? '';
            const label =
                (match[2] !== undefined && match[2].length > 0 ? match[2] : target) +
                (match[3] ?? '');
            result += `${pg.escapeQuotesHTML(data.slice(lastIndex, match.index))}<a href="${articleBase}${pg.escapeQuotesHTML(target)}">${pg.escapeQuotesHTML(label)}</a>`;
            lastIndex = reLinks.lastIndex;
        }
        result += pg.escapeQuotesHTML(data.slice(lastIndex));
        return result;
    }

    editSummaryPreview(): string {
        const reAes = /\/\* *(.*?) *\*\//g;
        const match = reAes.exec(this.data);
        if (match) {
            const prefix = this.data.slice(0, Math.max(0, match.index - 1));
            const section = match[1] ?? '';
            const postfix = this.data.slice(reAes.lastIndex);

            let start = "<span class='autocomment'>";
            let end = '</span>';
            if (prefix.length > 0) {
                start = `${this.esWiki2HtmlPart(prefix)} ${start}- `;
            }
            if (postfix.length > 0) {
                end = `: ${end}${this.esWiki2HtmlPart(postfix)}`;
            }

            const t = new Title().fromURL(this.baseUrl);
            t.anchorFromUtf(section);
            const sectionLink = `${pg.wiki.articlebase ?? ''}/${pg.escapeQuotesHTML(t.toString(true))}#${pg.escapeQuotesHTML(t.anchor)}`;
            return `${start}<a href="${sectionLink}">&rarr;</a> ${pg.escapeQuotesHTML(section)}${end}`;
        }
        return this.esWiki2HtmlPart(this.data);
    }

    makePreview(): void {
        this.data = this.data
            .replace(/<!--[\s\S]*?-->/g, '')
            .replace(/<ref\b[^/>]*?>[\s\S]*?<\/ref>/gi, '')
            .replace(/<ref\b[^>]*\/>/gi, '')
            .replace(/< *gallery[^>]* *>[\s\S]*?< *\/ *gallery *>/gi, '')
            .replace(/< *div[^>]* *>[\s\S]*?< *\/ *div *>/gi, '');

        if (getValueOf<boolean>('popupPreviewKillTemplates')) {
            this.stripBalanced('{{', '}}');
        }
        this.stripBalanced('{|', '|}');

        this.data = this.data
            .replace(/<[^>]+>/g, '')
            .replace(/^__[A-Z_]*__ *$/gim, '')
            .replace(/\s*(==+[^=]*==+)\s*/g, '\n\n$1 ')
            .trim();

        this.fullLength = this.data.length;
        const sentences = parenSplit(this.data, /([!?.。！？]+["'”’]*\s)/g);
        const snippet = sentences.slice(0, 2 * this.maxSentences).join('');
        const clipped =
            snippet.length > this.maxCharacters
                ? `${snippet.slice(0, this.maxCharacters).replace(/\s+$/, '')}...`
                : snippet;

        this.html = this.esWiki2HtmlPart(clipped)
            .replace(/\n{2,}/g, '<br /><br />')
            .replace(/\n/g, ' ');
    }

    showPreview(): void {
        if (!this.owner) {
            return;
        }
        this.makePreview();
        if (!this.html || /^\s*$/.test(this.html)) {
            return;
        }
        setPopupHTML('<hr />', 'popupPrePreviewSep', this.owner.idNumber);
        setPopupTipsAndHTML(this.html, 'popupPreview', this.owner.idNumber, {
            owner: this.owner,
        });
        const more = this.fullLength > this.data.length ? this.moreLink() : '';
        setPopupHTML(more, 'popupPreviewMore', this.owner.idNumber);
    }

    private moreLink(): HTMLAnchorElement {
        const a = document.createElement('a');
        a.className = 'popupMoreLink';
        a.innerHTML = popupString('more...');
        a.addEventListener('click', () => {
            this.maxCharacters += 2000;
            this.maxSentences += 20;
            this.setData();
            this.showPreview();
        });
        return a;
    }
}
