import { resolve } from 'node:path';

export const PATHS = {
    src: resolve('src'),
    gadgets: resolve('src/gadgets'),
    global: resolve('src/global'),
    html: resolve('src/html'),
    dist: resolve('dist'),
    distGadgets: resolve('dist/gadgets'),
    distGlobal: resolve('dist/global'),
    manifest: resolve('dist/manifest.json'),
} as const;

export const HTML_PREFIX = 'Html:';

export const MEDIAWIKI = {
    prefix: 'MediaWiki:',
    gadgetsDefinition: 'MediaWiki:Gadgets-definition',
    deploymentState: 'MediaWiki:Deployment.json',
} as const;

export const PROTECTED_PAGES: ReadonlySet<string> = new Set([
    MEDIAWIKI.gadgetsDefinition,
    MEDIAWIKI.deploymentState,
]);

export const WIKI_CONFIG = {
    apiUrl: 'https://elaina.miraheze.org/w/api.php',
    username: 'MisakaNetwork@MisakaNetwork',
    userAgent: 'Elainawiki-Deploy/1.0 (https://github.com/Saoutax/Elainawiki)',
    maxRetries: 20,
} as const;

export const BANNER = `/**
 * -------------------------------------------------------------------------
 * !!! DON'T MODIFY THIS PAGE MANUALLY, YOUR CHANGES WILL BE OVERWRITTEN !!!
 * !!!       Repository URL: https://github.com/Saoutax/Elainawiki       !!!
 * -------------------------------------------------------------------------
 */`;
