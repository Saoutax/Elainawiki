import { expect, it } from 'vitest';
import { getRollbackOptions } from '../../src/gadgets/RollbackSummary/options.js';

it('preserves the default summary and bot rollback option', () => {
    expect(getRollbackOptions(new URL('https://example.org/wiki/Page?bot=1'), '')).toEqual({
        summary: '',
        markbot: true,
    });
    expect(getRollbackOptions(new URL('https://example.org/wiki/Page'), 'reason')).toEqual({
        summary: 'reason // Rollback',
        markbot: undefined,
    });
});
