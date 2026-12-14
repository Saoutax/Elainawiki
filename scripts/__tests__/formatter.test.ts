import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { GadgetList, GadgetSetting } from '../config/schemas';
import { formatDefinitionLine, renderGadgetsDefinition } from '../gadgets/formatter';

const makeGadget = (overrides: Partial<GadgetSetting> = {}): GadgetSetting => ({
    name: 'TestGadget',
    dirPath: '/tmp/TestGadget',
    enable: true,
    files: ['Gadget-TestGadget.js', 'TestGadget.css'],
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

void describe('gadgets/formatter', () => {
    void it('formats gadget definition line and strips Gadget- prefix', () => {
        const line = formatDefinitionLine(makeGadget());
        assert.equal(
            line,
            '* TestGadget[ResourceLoader|default|type=general|rights=edit,rollback|dependencies=mediawiki.api]|TestGadget.js|TestGadget.css',
        );
    });

    void it('renders sections and skips disabled gadgets', () => {
        const enabled = makeGadget({ name: 'EnabledOne' });
        const disabled = makeGadget({ name: 'DisabledOne', enable: false });
        const byName = new Map([
            ['EnabledOne', enabled],
            ['DisabledOne', disabled],
        ]);
        const list: GadgetList = [{ section: 'User', gadgets: ['EnabledOne', 'DisabledOne'] }];

        const text = renderGadgetsDefinition(list, byName);
        assert.match(text, /\{\{Gadgets-definition-top\}\}/);
        assert.match(text, /== User ==/);
        assert.match(text, /\* EnabledOne\[/);
        assert.doesNotMatch(text, /DisabledOne/);
    });
});
