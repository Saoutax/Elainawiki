import { createCache } from '../mediawiki/cache';
import {
    ensureMessages,
    resolveDefaultRoleLabel,
    resolveGenderLabel,
    resolveGroupLabel,
} from '../mediawiki/messages';
import type { Target } from '../mediawiki/target';
import type { Preferences } from '../settings/schema';
import { differences, excerpt, type Row } from './content';

interface Revision {
    title?: string;
    user?: string;
    comment?: string;
    revid: number;
    parentid: number;
    timestamp: string;
    slots?: { main?: { content?: string } };
}
interface Page {
    title: string;
    missing?: boolean;
    length?: number;
    revisions?: Revision[];
    imageinfo?: Array<{ url: string; thumburl?: string }>;
    fileusage?: Array<{ title: string }>;
}
interface Reply {
    query?: {
        pages?: Page[];
        categorymembers?: Page[];
        backlinks?: Page[];
        usercontribs?: Revision[];
        users?: Array<{
            invalid?: boolean;
            missing?: boolean;
            editcount?: number;
            gender?: string;
            groups?: string[];
            blockid?: number;
            registration?: string;
        }>;
    };
    parse?: { text: string; images?: string[] };
    compare?: {
        body: string;
        fromtimestamp: string;
        totimestamp: string;
        totitle: string;
        torevid: number;
        fromrevid: number;
    };
}
export interface Preview {
    title: string;
    rows: Row[];
    info: string[];
    profile?: {
        name: string;
        groups: string[];
        defaultRole?: string;
        edits?: number;
        registered?: string;
        lastEdit?: { stamp: string; url?: string; page?: string };
        gender?: string;
        blocked: boolean;
        anonymous: boolean;
        missing: boolean;
    };
    stats?: { size: number; links: number; images: number; categories: number; edited?: string };
    revisions?: Array<{
        date: string;
        time: string;
        user: string;
        comment: string;
        url: string;
        diff?: string;
        subject: string;
    }>;
    related?: Array<{ text: string; url: string }>;
    comparison?: { before: string; after: string };
    image?: string;
    large?: string;
    file?: string;
    revision?: number;
    previous?: number;
}
export interface FilterContext {
    title: string;
    source: string;
    timestamp?: string;
    size?: number;
}
export type Filter = (context: FilterContext) => string | undefined;
const filters: Filter[] = [];
let replace = false;
export const registerFilter = (fn: Filter, override = false): (() => void) => {
    if (override) {
        filters.length = 0;
        replace = true;
    }
    filters.push(fn);
    return () => {
        const index = filters.indexOf(fn);
        if (index >= 0) {
            filters.splice(index, 1);
            if (!filters.length) {
                replace = false;
            }
        }
    };
};
export const cache = createCache<Reply>();
export const request = (
    params: Record<string, string | number>,
    signal: AbortSignal,
    ttl?: number,
): Promise<Reply> =>
    cache.read(
        JSON.stringify([mw.config.get('wgUserName'), mw.config.get('wgUserLanguage'), params]),
        signal,
        () => {
            const pending = new mw.Api().get({ action: 'query', formatversion: 2, ...params });
            return {
                result: Promise.resolve(pending).then(data => data as Reply),
                cancel: () => pending.abort(),
            };
        },
        ttl,
    );
interface ImageResult {
    file: string;
    image: string;
    large: string;
}
const fetchImageInfo = async (
    name: string,
    width: number,
    signal: AbortSignal,
): Promise<ImageResult | undefined> => {
    try {
        const file = (
            await request(
                {
                    titles: `File:${name}`,
                    prop: 'imageinfo',
                    iiprop: 'url',
                    iiurlwidth: width,
                },
                signal,
            )
        ).query?.pages?.[0];
        const info = file?.imageinfo?.[0];
        if (!file || !info) {
            return undefined;
        }
        return {
            file: file.title,
            image: info.thumburl ?? info.url,
            large: info.url,
        };
    } catch {
        return undefined;
    }
};
const date = (s: string, p: Preferences, options: object = p.dateTimeFormatterOptions) => {
    try {
        return new Intl.DateTimeFormat(p.locale || undefined, options).format(new Date(s));
    } catch {
        return s;
    }
};
const limit = (n: number) => Math.min(50, n);
export const load = async (
    t: Target,
    p: Preferences,
    signal: AbortSignal,
    onUpdate?: (view: Preview) => void,
): Promise<Preview> => {
    const view: Preview = { title: t.title, rows: [], info: [] };
    const list = (pages?: Page[]) => {
        for (const item of pages ?? []) {
            (view.related ??= []).push({ text: item.title, url: mw.util.getUrl(item.title) });
        }
    };
    if (t.kind === 'footnote') {
        const ref = document.getElementById(t.hash);
        if (ref) {
            const copy = (ref.querySelector('.reference-text') ?? ref).cloneNode(true);
            if (copy instanceof Element) {
                view.rows = excerpt(copy, p, '');
            }
        }
        return view;
    }
    if (t.kind === 'diff' && p.previewDiffs) {
        const relative = ['prev', 'next', 'cur'].includes(t.diff);
        let pair: Record<string, string | number>;
        if (!/^\d+$/.test(t.old) && relative) {
            if (t.unresolvedRevision) {
                return view;
            }
            const latest = (
                await request({ titles: t.title, prop: 'revisions', rvprop: 'ids' }, signal, 30000)
            ).query?.pages?.[0]?.revisions?.[0];
            if (!latest?.parentid) {
                return view;
            }
            pair = { fromrev: latest.parentid, torev: latest.revid };
        } else if (t.diff === 'prev' || (!t.old && !relative)) {
            const id = t.old || t.diff;
            const revision = (
                await request({ revids: id, prop: 'revisions', rvprop: 'ids' }, signal)
            ).query?.pages?.[0]?.revisions?.[0];
            if (!revision?.parentid) {
                return view;
            }
            pair = { fromrev: revision.parentid, torev: id };
        } else {
            pair = relative
                ? { fromrev: t.old, torelative: t.diff }
                : { fromrev: t.old, torev: t.diff };
        }
        const diff = (
            await request(
                { action: 'compare', ...pair, prop: 'diff|timestamp|title|ids' },
                signal,
                30000,
            )
        ).compare;
        if (diff) {
            view.title = diff.totitle;
            view.revision = diff.torevid;
            view.previous = diff.fromrevid;
            view.rows = differences(diff.body, p);
            if (p.diffDates) {
                view.comparison = {
                    before: date(diff.fromtimestamp, p),
                    after: date(diff.totimestamp, p),
                };
            }
        }
        return view;
    }
    if (t.kind === 'backlinks') {
        list(
            (
                await request(
                    { list: 'backlinks', bltitle: t.title, bllimit: limit(p.historyLimit) },
                    signal,
                    30000,
                )
            ).query?.backlinks,
        );
        return view;
    }
    if (t.kind === 'contribs' || (t.kind === 'history' && p.previewHistory)) {
        const opts: Record<string, string | number> =
            t.kind === 'history'
                ? {
                      titles: t.title,
                      prop: 'revisions',
                      rvprop: 'ids|user|timestamp|comment',
                      rvlimit: limit(p.historyPreviewLimit),
                  }
                : {
                      list: 'usercontribs',
                      ucuser: t.user,
                      ucprop: 'ids|title|timestamp|comment',
                      uclimit: limit(p.contribsPreviewLimit),
                  };
        const q = (await request(opts, signal, 30000)).query;
        for (const r of (t.kind === 'contribs' ? q?.usercontribs : q?.pages?.[0]?.revisions) ??
            []) {
            const title = r.title ?? t.title;
            (view.revisions ??= []).push({
                date: date(r.timestamp, p, p.dateFormatterOptions),
                time: date(r.timestamp, p, p.timeFormatterOptions),
                user: r.title ?? r.user ?? '隐藏用户',
                subject: r.title ?? `User:${r.user ?? ''}`,
                comment: r.comment ?? '',
                url: mw.util.getUrl(title, { oldid: String(r.revid) }),
                diff: r.parentid
                    ? mw.util.getUrl(title, { diff: String(r.revid), oldid: String(r.parentid) })
                    : undefined,
            });
        }
        return view;
    }
    const oldid = t.unresolvedRevision && /^\d+$/.test(t.diff) ? t.diff : t.old;
    const hasOldid = /^\d+$/.test(oldid);
    if (t.unresolvedRevision && !hasOldid) {
        return view;
    }
    const raw = (t.ns === 10 && p.previewRawTemplates) || !p.previewKillTemplates;
    const needSource =
        raw || p.summaryData || (p.images && !p.neverGetThumbs) || filters.length > 0;
    const opts: Record<string, string | number> = {
        prop: 'info|revisions',
        rvprop: needSource ? 'ids|timestamp|content' : 'ids|timestamp',
        ...(needSource ? { rvslots: 'main' } : {}),
    };
    if (hasOldid) {
        opts.revids = oldid;
    } else {
        opts.titles = t.title;
        opts.redirects = 1;
    }
    if (t.ns === 6) {
        opts.prop += `|imageinfo${p.imageLinks ? '|fileusage' : ''}`;
        opts.iiprop = 'url';
        opts.iiurlwidth = Math.min(p.imageSizeLarge * 2, 640);
    }
    if (t.ns === 14 && p.categoryMembers) {
        Object.assign(opts, {
            list: 'categorymembers',
            cmtitle: t.title,
            cmlimit: limit(p.historyLimit),
        });
    }
    if (t.user && p.userInfo) {
        Object.assign(opts, {
            list: p.lastModified ? 'users|usercontribs' : 'users',
            ...(p.lastModified
                ? { ucuser: t.user, uclimit: 1, ucprop: 'ids|title|timestamp', ucdir: 'older' }
                : {}),
            ususers: t.user,
            usprop: 'editcount|registration|gender|groups|blockinfo',
        });
    }
    const queryPromise = request(opts, signal, t.user ? 30000 : undefined);
    const parsePromise = raw
        ? Promise.resolve<Reply['parse']>(undefined)
        : request(
              hasOldid
                  ? {
                        action: 'parse',
                        oldid,
                        prop: 'text|images',
                        disablelimitreport: 1,
                    }
                  : {
                        action: 'parse',
                        page: t.title,
                        redirects: 1,
                        prop: 'text|images',
                        disablelimitreport: 1,
                    },
              signal,
          )
              .then(reply => reply.parse)
              .catch((error: unknown) => {
                  if (signal.aborted) {
                      throw error;
                  }
                  return undefined;
              });
    const q = (await queryPromise).query;
    const page = q?.pages?.[0];
    const user = q?.users?.[0];
    let messagesPromise: Promise<void> | undefined;
    let buildProfile: (() => void) | undefined;
    if (user) {
        const anonymous = mw.util.isIPAddress(t.user);
        const missing = user.missing === true || user.invalid === true;
        const last = q?.usercontribs?.[0];
        const rawGroups = (user.groups ?? []).filter(
            x => !['*', 'user', 'autoconfirmed'].includes(x),
        );
        const rawGender =
            p.showGender && user.gender && user.gender !== 'unknown' ? user.gender : undefined;
        const messageKeys: string[] = [];
        if (!anonymous && !missing) {
            if (rawGroups.length) {
                for (const group of rawGroups) {
                    messageKeys.push(`group-${group}-member`, `group-${group}`);
                }
            } else {
                messageKeys.push('group-user-member', 'group-user');
            }
        }
        if (rawGender) {
            messageKeys.push(`gender-${rawGender}`);
        }
        if (messageKeys.length) {
            messagesPromise = ensureMessages(messageKeys);
        }
        const genderParam = user.gender ?? 'unknown';
        buildProfile = () => {
            view.profile = {
                name: t.user,
                lastEdit: p.lastModified
                    ? {
                          stamp: last?.timestamp ? date(last.timestamp, p) : '暂无公开编辑',
                          url:
                              last?.title && last.revid
                                  ? mw.util.getUrl(last.title, { oldid: String(last.revid) })
                                  : undefined,
                          page: last?.title,
                      }
                    : undefined,
                anonymous,
                missing,
                groups: rawGroups.map(group => resolveGroupLabel(group, genderParam)),
                defaultRole:
                    !anonymous && !missing && !rawGroups.length
                        ? resolveDefaultRoleLabel(genderParam)
                        : undefined,
                edits: user.editcount,
                blocked: Boolean(user.blockid),
                registered: user.registration
                    ? date(user.registration, p, p.dateFormatterOptions)
                    : undefined,
                gender: rawGender ? resolveGenderLabel(rawGender) : undefined,
            };
        };
    }
    list(q?.categorymembers);
    list(page?.fileusage);
    if (!page || page.missing) {
        if (messagesPromise) {
            await messagesPromise;
        }
        buildProfile?.();
        if (!view.profile) {
            view.info.push('页面不存在');
        }
        return view;
    }
    view.title = page.title;
    const revision = page.revisions?.[0];
    const source = revision?.slots?.main?.content ?? '';
    const stamp = revision?.timestamp;
    view.revision = revision?.revid;
    view.previous = revision?.parentid;
    if (p.summaryData) {
        if (!replace) {
            view.stats = {
                size: page.length ?? source.length,
                links: (
                    source.match(/\[\[(?!(?:file|image|category|文件|檔案|分类|分類):)/gi) ?? []
                ).length,
                images: (source.match(/\[\[(?:file|image|文件|檔案):/gi) ?? []).length,
                categories: (source.match(/\[\[(?:category|分类|分類):/gi) ?? []).length,
                edited: stamp && p.lastModified ? date(stamp, p) : undefined,
            };
            if (p.allDabsStubs && new RegExp(p.stubRegexp, 'i').test(source)) {
                view.info.push('小作品');
            }
            if (p.allDabsStubs && /\{\{(?:disambig|消歧義|消歧义)/i.test(source)) {
                view.info.push('消歧义');
            }
        }
        for (const fn of filters) {
            try {
                const label = fn({
                    source,
                    title: view.title,
                    timestamp: stamp,
                    size: page.length,
                });
                if (label) {
                    view.info.push(label);
                }
            } catch {
                view.info.push('扩展过滤器出错');
            }
        }
    }
    if (!revision) {
        if (messagesPromise) {
            await messagesPromise;
        }
        buildProfile?.();
        return view;
    }
    const wantImage = p.images && !p.neverGetThumbs;
    const thumbFetchWidth = Math.min(p.imageSizeLarge * 2, 640);
    let sourceImage: string | undefined;
    let sourceImagePromise: Promise<ImageResult | undefined> | undefined;
    if (wantImage) {
        if (t.ns === 6) {
            const info = page.imageinfo?.[0];
            if (info) {
                view.file = page.title;
                view.image = info.thumburl ?? info.url;
                view.large = info.url;
            }
        } else {
            const match = new RegExp(
                `(?:^|[|])\\s*(?:${p.imageVarsRegexp})\\s*=\\s*([^|}\\n]+)`,
                'im',
            )
                .exec(source)?.[1]
                ?.trim();
            if (match && !match.includes('[')) {
                sourceImage = match;
                sourceImagePromise = fetchImageInfo(match, thumbFetchWidth, signal);
            }
        }
    }
    const [, parsed] = await Promise.all([messagesPromise, parsePromise]);
    buildProfile?.();
    const fragment = document.createElement('template');
    if (raw || !parsed?.text) {
        if (raw) {
            fragment.content.append(document.createTextNode(source));
        } else {
            const plain = source
                .replace(/<!--[^]*?-->/g, '')
                .replace(/\{\{[^{}]*\}\}/g, '')
                .replace(/\{\{[^{}]*\}\}/g, '')
                .replace(/<[^>]+>/g, '')
                .replace(/'{2,}/g, '');
            for (const line of plain.split(/\n+/).filter(x => x.trim())) {
                const para = document.createElement('p');
                for (const [i, part] of line.split(/\[\[([^\]]+)\]\]/g).entries()) {
                    if (i % 2 === 0) {
                        para.append(part);
                        continue;
                    }
                    const [name, label] = part.split('|');
                    if (name && !/^(?:file|image|category|文件|檔案|分类|分類):/i.test(name)) {
                        const a = document.createElement('a');
                        a.href = mw.util.getUrl(name);
                        a.textContent = label ?? name;
                        para.append(a);
                    }
                }
                fragment.content.append(para);
            }
        }
    } else {
        fragment.innerHTML = parsed.text;
    }
    view.rows.unshift(...excerpt(fragment.content, p, t.hash));
    if (wantImage && t.ns !== 6) {
        const imageName = sourceImage ?? parsed?.images?.[0];
        const imagePromise = sourceImage
            ? sourceImagePromise
            : imageName
              ? fetchImageInfo(imageName, thumbFetchWidth, signal)
              : undefined;
        if (imagePromise) {
            if (onUpdate) {
                void imagePromise.then(info => {
                    if (!signal.aborted && info) {
                        onUpdate({ ...view, ...info });
                    }
                });
            } else {
                const info = await imagePromise;
                if (info) {
                    Object.assign(view, info);
                }
            }
        }
    }
    return view;
};
