import type { JSX } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const renderDocument = (
    title: string,
    revision: string,
    content: JSX.Element,
    stylesheets: string[] = [],
    scripts: string[] = [],
): string => {
    const markup = renderToStaticMarkup(
        <html lang="zh-CN" className="skin-theme-clientpref-os">
            <head>
                <meta charSet="utf-8" />
                <meta name="viewport" content="width=device-width, initial-scale=1" />
                <title>{title}</title>
                <link rel="stylesheet" href="/_dev/site.css" />
                <link rel="stylesheet" href="/_dev/preview.css" />
                {stylesheets.map(href => (
                    <link key={href} rel="stylesheet" href={href} />
                ))}
                <script src="/_dev/client.js" data-revision={revision} defer />
                {scripts.map(src => (
                    <script key={src} src={src} defer />
                ))}
            </head>
            <body className="skin-citizen action-view dev-shell">{content}</body>
        </html>,
    );
    return `<!doctype html>${markup}`;
};

const PreviewToolbar = ({ title }: { title?: string }) => (
    <header className="dev-toolbar">
        <div className="dev-toolbar-inner">
            {title ? (
                <nav className="dev-breadcrumb" aria-label="预览导航">
                    <a href="/">
                        <span aria-hidden="true">←</span> 所有页面
                    </a>
                    <code aria-current="page">Html:{title}</code>
                </nav>
            ) : (
                <span className="dev-wordmark">魔女之旅 Wiki</span>
            )}
            <div className="dev-theme">
                <label htmlFor="preview-theme">预览主题</label>
                <select id="preview-theme">
                    <option value="os">跟随系统</option>
                    <option value="day">浅色</option>
                    <option value="night">深色</option>
                    <option value="black">纯黑</option>
                </select>
            </div>
        </div>
    </header>
);

export const renderIndex = (titles: string[], revision: string): string =>
    renderDocument(
        '页面预览 · 魔女之旅 Wiki',
        revision,
        <>
            <PreviewToolbar />
            <main className="dev-index">
                <div className="dev-cover">
                    <h1>页面预览</h1>
                </div>
                {titles.length ? (
                    <ul className="dev-page-list" aria-label="可预览的页面">
                        {titles.map(title => (
                            <li key={title}>
                                <a className="dev-page-link" href={`/${encodeURIComponent(title)}`}>
                                    <span className="dev-page-copy">
                                        <strong>Html:{title}</strong>
                                        <code>src/html/{title}/index.tsx</code>
                                    </span>
                                    <span className="dev-page-arrow" aria-hidden="true">
                                        ↗
                                    </span>
                                </a>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="dev-empty">在 src/html 下新增页面目录及 index.tsx 入口。</p>
                )}
            </main>
        </>,
    );

export const renderPreview = (
    title: string,
    revision: string,
    markup: string,
    stylesheets: string[],
    scripts: string[],
): string =>
    renderDocument(
        `Html:${title} · 本地预览`,
        revision,
        <>
            <PreviewToolbar title={title} />
            <main className="mw-body-content">
                <div id="mw-content-text">
                    <div
                        className="mw-parser-output"
                        dangerouslySetInnerHTML={{ __html: markup }}
                    />
                </div>
            </main>
        </>,
        stylesheets,
        scripts,
    );
