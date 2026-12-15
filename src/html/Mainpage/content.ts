export const wikiUrl = (title: string): string =>
    `https://elaina.miraheze.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`;

const filePage = (filename: string): string => wikiUrl(`File:${filename}`);
const illustration = (file: string): string => `https://majotabi.jp/assets/character/${file}`;
const wikiImage = (path: string): string => `https://static.wikitide.net/elainawiki/${path}`;

export const portalLinks = [
    { label: '人物角色', href: wikiUrl('Category:角色') },
    { label: '世界与国家', href: '#world' },
    { label: '作品书目', href: '#books' },
    { label: '魔法与设定', href: '#magic' },
    { label: '衍生与外传', href: '#spinoffs' },
    { label: '专题与指南', href: '#guide' },
];

export const story = {
    introduction:
        '有一位名叫伊蕾娜的魔女。她翻过山岭，也曾沿着海岸旅行，把遇到的人和地方一一记在日记里。',
    quote: '「请别在意。我是旅人，得继续旅行才行。」',
    credit: filePage('Majo_no_tabitabi_anime_teaser2.jpg'),
};

interface Character {
    id: string;
    name: string;
    english: string;
    title: string;
    summary: string;
    avatar: string;
    portrait: string;
}

export const characters: Character[] = [
    {
        id: 'elaina',
        name: '伊蕾娜',
        english: 'Elaina',
        title: '灰之魔女',
        summary: '小时候读过的《妮可冒险记》，让她也想看看书里写过的远方。',
        avatar: illustration('t1.png'),
        portrait: illustration('c1.png?0701'),
    },
    {
        id: 'fran',
        name: '芙兰',
        english: 'Fran',
        title: '星尘魔女',
        summary: '伊蕾娜的师父，性格温和却拥有强大魔力，总在关键时刻指引弟子前行。',
        avatar: illustration('t3.png'),
        portrait: illustration('c3.png?0701'),
    },
    {
        id: 'saya',
        name: '沙耶',
        english: 'Saya',
        title: '炭之魔女',
        summary: '来自东方的见习魔女，在魔法师之国与伊蕾娜相遇后立志成为独当一面的魔女。',
        avatar: illustration('t2.png?0701'),
        portrait: illustration('c2.png?0701'),
    },
];

export const stage = {
    name: '魔法师之国',
    summary: '这里仅允许魔法师入境。对骑扫帚的人来说，屋顶与空中也是街道。',
    credit: filePage('Majo_no_tabitabi_anime_teaser6.webp'),
    image: wikiImage('d/d3/Majo_no_tabitabi_anime_teaser6.webp'),
};

export const books = {
    covers: [
        { volume: 1, directory: '6/68' },
        { volume: 2, directory: 'b/bd' },
        { volume: 15, directory: '6/6f' },
    ].map(({ volume, directory }) => {
        const filename = `Majo_no_tabitabi_${String(volume).padStart(2, '0')}.jpg`;
        return { volume, detail: filePage(filename), image: wikiImage(`${directory}/${filename}`) };
    }),
    credit: '白石定规 著 · あずーる 插画',
    summary: '轻小说第 1–20 卷、第 15 卷短篇完全版及早期网络短篇。',
    article: wikiUrl('魔女之旅'),
    spinoffs: '《祈祷之国的莉莉艾儿》2017 年旧版与 2022 年重启版第 1–2 卷、《魔女之旅 学园》。',
};

interface IndexItem {
    label: string;
    href?: string;
}

interface IndexGroup {
    id?: string;
    title: string;
    items: IndexItem[];
}

const articleLinks = (titles: string[]): IndexItem[] =>
    titles.map(label => ({ label, href: wikiUrl(label) }));

export const directory: IndexGroup[] = [
    {
        title: '旅途人物',
        items: articleLinks([
            '伊蕾娜',
            '芙兰',
            '沙耶',
            '席拉',
            '艾姆妮西亚',
            '艾维莉亚',
            '莉莉艾尔',
        ]),
    },
    {
        id: 'world',
        title: '舞台与组织',
        items: [
            { label: '魔法师之国' },
            { label: '和平国罗贝塔' },
            { label: '王立瑟雷斯特利亚' },
            ...articleLinks(['魔法统合协会']),
        ],
    },
    {
        id: 'magic',
        title: '魔法与设定',
        items: articleLinks(['魔女', '魔女见习生', '魔力', '魔杖', '魔药']),
    },
    {
        id: 'guide',
        title: '阅读与译名',
        items: [
            { label: '从正篇第 1 卷开始', href: '#books' },
            { label: '外传与衍生版本', href: '#spinoffs' },
            { label: '剧透提示', href: '#reading-note' },
            { label: '常见别名：芙兰／弗兰、莉莉艾尔／莉莉艾儿' },
        ],
    },
];
