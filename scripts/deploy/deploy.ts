import 'dotenv/config';
import { env } from 'node:process';
import { Mwn } from 'mwn';
import { MANIFEST_TITLE, readArtifacts } from '../artifacts';
import { parseManifest, synchronize } from './manifest';

interface DeployCommit {
    message?: string;
    id?: string;
    author?: string;
}

export const deploy = async ({ message, id, author }: DeployCommit) => {
    const artifacts = await readArtifacts('dist');
    const userAgent = env['USERAGENT'];
    const password = env['PASSWORD'];
    if (!userAgent || !password) {
        throw new Error('USERAGENT and PASSWORD are required for deployment');
    }

    const bot = await Mwn.init({
        apiUrl: 'https://elaina.miraheze.org/w/api.php',
        userAgent: `${userAgent} (Github Actions; Saoutax-bot)`,
        username: 'MisakaNetwork@MisakaNetwork',
        password,
        maxRetries: 20,
    });
    const manifestPage = await bot.read(MANIFEST_TITLE, { rvprop: ['content'], redirects: false });
    const content = 'missing' in manifestPage ? null : manifestPage.revisions?.[0]?.content;
    if (content === undefined) {
        throw new Error(`Cannot read ${MANIFEST_TITLE}`);
    }

    const summary =
        message && id && author
            ? `Git commit: [[git:commit/${id}|${message}]], authored by ${author}`
            : 'Git commit';
    const updated = await synchronize(artifacts, parseManifest(content), async (title, text) => {
        const edit = await bot.save(title, text, summary, { bot: true, tags: 'Bot' });
        if (edit?.result !== 'Success') {
            throw new Error(`Wiki edit did not succeed: ${title}`);
        }
        console.log(`Saved ${title}`);
    });
    console.log(`Deployment complete: ${updated} page(s) updated.`);
};
