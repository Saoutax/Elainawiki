import { BANNER } from '../config/constants';

const PREFIX_BUF = Buffer.from(`${BANNER}\n\n/* <nowiki> */\n\n`);
const SUFFIX_BUF = Buffer.from('\n\n/* </nowiki> */');

/**
 * Wrap built JS/CSS content with repository warning banner and `<nowiki>` tags.
 */
export const wrapCode = (code: Uint8Array | string): Buffer => {
    const body = typeof code === 'string' ? Buffer.from(code) : code;
    return Buffer.concat([PREFIX_BUF, body, SUFFIX_BUF]);
};
