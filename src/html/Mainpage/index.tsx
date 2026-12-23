import type { JSX } from 'react';
import { books, characters, directory, portalLinks, stage, story, wikiUrl } from './content';

const Masthead = () => (
    <>
        <header className="journal-masthead">
            <div className="journal-shell journal-masthead-inner">
                <div className="journal-wordmark">
                    <span className="journal-brooch" aria-hidden="true" />
                    <div>
                        <span lang="ja">魔女の旅々</span>
                        <h1>
                            魔女之旅 <small>Wiki</small>
                        </h1>
                    </div>
                </div>
                <div className="journal-tools">
                    <form
                        className="journal-search"
                        action={wikiUrl('Special:Search')}
                        role="search"
                    >
                        <input
                            type="search"
                            name="search"
                            aria-label="站内搜索"
                            placeholder="搜索人物、国家或作品"
                            required
                        />
                        <button type="submit" name="fulltext" value="1">
                            搜索
                        </button>
                    </form>
                </div>
            </div>
        </header>
        <nav id="explore" className="journal-navigation" aria-label="资料目录">
            <div className="journal-shell journal-portals">
                {portalLinks.map(({ label, href }) => (
                    <a key={label} href={href}>
                        {label}
                    </a>
                ))}
            </div>
        </nav>
    </>
);

const Story = () => (
    <section className="journal-story" aria-labelledby="story-title">
        <div className="journal-shell journal-story-layout">
            <div className="journal-story-page">
                <h2 id="story-title" className="journal-heading">
                    <span data-en="STORY">作品导读</span>
                </h2>
                <p>{story.introduction}</p>
                <blockquote className="journal-quote">{story.quote}</blockquote>
                <div className="journal-actions tw:flex tw:flex-wrap tw:justify-center tw:gap-x-4.5 tw:gap-y-1.75">
                    <a href="#elaina">从零了解伊蕾娜</a>
                    <a href="#books">全部书目总览</a>
                </div>
            </div>
            <figure className="journal-story-art">
                <img
                    src={story.image}
                    width={1024}
                    height={576}
                    alt="伊蕾娜手持书本，身后是旅途中的街景"
                />
                <figcaption>
                    <a className="journal-art-credit" href={story.credit}>
                        插画图源
                    </a>
                </figcaption>
            </figure>
        </div>
    </section>
);

const CharacterCards = () => (
    <div className="journal-characters" data-journal-characters="">
        <div className="journal-char-nav" aria-label="旅途角色切换" hidden>
            {characters.map(({ id, name, portrait }) => (
                <button
                    className="tw:motion-safe:hover:-translate-y-px"
                    key={id}
                    type="button"
                    id={`tab-${id}`}
                    data-journal-tab={id}
                >
                    <img src={portrait} width={34} height={34} alt="" loading="lazy" />
                    <span>{name}</span>
                </button>
            ))}
        </div>
        <div className="journal-char-panels">
            {characters.map(({ id, name, english, title, summary, portrait }) => (
                <div key={id} id={id} data-journal-panel="">
                    <article className="journal-feature">
                        <a className="journal-feature-art journal-person" href={wikiUrl(name)}>
                            <img src={portrait} alt={`${name}，查看人物条目`} loading="lazy" />
                        </a>
                        <div className="journal-feature-copy">
                            <h3>
                                {name}
                                <small className="journal-bilingual">
                                    <span lang="en">{english}</span>｜{title}
                                </small>
                            </h3>
                            <p>{summary}</p>
                            <a className="journal-more" href={wikiUrl(name)}>
                                阅读人物条目 →
                            </a>
                        </div>
                    </article>
                </div>
            ))}
        </div>
    </div>
);

const Featured = () => (
    <section id="featured" className="journal-featured" aria-labelledby="featured-title">
        <div className="journal-shell">
            <h2 id="featured-title" className="journal-heading">
                <span data-en="CHARACTER & STAGE">旅途精选</span>
            </h2>
            <div className="journal-feature-grid">
                <CharacterCards />
                <article className="journal-feature journal-stage-card">
                    <a className="journal-feature-art journal-location" href={stage.credit}>
                        <img
                            src={stage.image}
                            width={1076}
                            height={679}
                            alt="动画宣传图，查看文件详情"
                            loading="lazy"
                        />
                    </a>
                    <div className="journal-feature-copy">
                        <h3>
                            {stage.name}
                            <small className="journal-bilingual">
                                <span lang="en">Stage</span>｜旅途舞台
                            </small>
                        </h3>
                        <p>{stage.summary}</p>
                        <a className="journal-more" href="#world">
                            查看旅途舞台 →
                        </a>
                    </div>
                </article>
            </div>
        </div>
    </section>
);

const Bookshelf = () => (
    <section id="books" className="journal-shell journal-books" aria-labelledby="books-title">
        <h2 id="books-title" className="journal-heading">
            <span data-en="BOOKS">书目导览</span>
        </h2>
        <div className="journal-books-layout">
            <div
                className="journal-book-covers tw:grid tw:grid-cols-3 tw:gap-2.5"
                aria-label="正篇封面"
            >
                {books.covers.map(({ volume, detail, image }) => (
                    <a key={volume} href={detail} aria-label={`查看第 ${volume} 卷封面`}>
                        <img src={image} alt="" loading="lazy" />
                        <span>第 {volume} 卷</span>
                    </a>
                ))}
            </div>
            <div className="journal-book-notes">
                <div>
                    <h3>正篇与短篇</h3>
                    <p className="journal-book-credits">{books.credit}</p>
                    <p>{books.summary}</p>
                    <a className="journal-more" href={books.article}>
                        阅读作品条目 →
                    </a>
                </div>
                <div id="spinoffs">
                    <h3>外传与衍生</h3>
                    <p>{books.spinoffs}</p>
                </div>
            </div>
        </div>
    </section>
);

const Directory = () => (
    <section
        id="directory"
        className="journal-shell journal-directory"
        aria-labelledby="directory-title"
    >
        <h2 id="directory-title" className="journal-heading">
            <span data-en="DIRECTORY">快速索引</span>
        </h2>
        <dl className="journal-index">
            {directory.map(({ id, title, items }) => (
                <div id={id} key={title}>
                    <dt>{title}</dt>
                    <dd>
                        {items.map(({ href, label }) =>
                            href ? (
                                <a key={label} href={href}>
                                    {label}
                                </a>
                            ) : (
                                <span key={label}>{label}</span>
                            ),
                        )}
                    </dd>
                </div>
            ))}
        </dl>
        <p id="reading-note" className="journal-note">
            <strong>阅读提示</strong>
            　首页包含基础设定与轻度背景介绍。浏览个别条目前，请留意页内剧透提示。
        </p>
    </section>
);

const Mainpage = (): JSX.Element => (
    <div id="home" className="elaina-home">
        <Masthead />
        <Story />
        <Featured />
        <Bookshelf />
        <Directory />
    </div>
);
export default Mainpage;
