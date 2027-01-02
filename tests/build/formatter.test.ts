import { describe, expect, it } from 'vitest';
import type { GadgetList, GadgetSetting } from '../../scripts/config/schemas';
import { formatDefinitionLine, renderGadgetsDefinition } from '../../scripts/gadgets/formatter';

const makeGadget = (overrides: Partial<GadgetSetting> = {}): GadgetSetting => ({
    name: 'TestGadget',
    dirPath: '/tmp/TestGadget',
    enable: true,
    files: ['Gadget-TestGadget.ts', 'TestGadget.css'],
    config: {
        ResourceLoader: true,
        hidden: false,
        default: true,
        type: 'general',
        rights: ['edit', 'rollback'],
        dependencies: ['mediawiki.api'],
    },
    ...overrides,
});

describe('gadgets/formatter', () => {
    it('formats gadget definition line and strips Gadget- prefix', () => {
        const line = formatDefinitionLine(makeGadget());
        expect(line).toBe(
            '* TestGadget[ResourceLoader|default|type=general|rights=edit,rollback|dependencies=mediawiki.api]|TestGadget.js|TestGadget.css',
        );
    });

    it('renders sections and skips disabled gadgets', () => {
        const enabled = makeGadget({ name: 'EnabledOne' });
        const disabled = makeGadget({ name: 'DisabledOne', enable: false });
        const byName = new Map([
            ['EnabledOne', enabled],
            ['DisabledOne', disabled],
        ]);
        const list: GadgetList = [
            { section: 'User', title: '用户', gadgets: ['EnabledOne', 'DisabledOne'] },
        ];

        const text = renderGadgetsDefinition(list, byName);
        expect(text).toMatch(/\{\{Gadgets-definition-top\}\}/);
        expect(text).toMatch(/== User ==/);
        expect(text).toMatch(/\* EnabledOne\[/);
        expect(text).not.toMatch(/DisabledOne/);
    });

    it('omits sections whose gadgets are all disabled', () => {
        const disabled = makeGadget({ name: 'DisabledOne', enable: false });
        const byName = new Map([['DisabledOne', disabled]]);
        const list: GadgetList = [{ section: 'Empty', title: '空分区', gadgets: ['DisabledOne'] }];

        const text = renderGadgetsDefinition(list, byName);
        expect(text).not.toContain('== Empty ==');
    });
});
