import type { InPageEdit } from '@inpageedit/core/browser';

// Miraheze allows jsDelivr, but blocks the default registry.ipe.wiki origin.
(window.__IPE_MODULES__ ??= []).push(({ preferences }: InPageEdit) => {
    preferences.lock('loader', { analytics: false });
    preferences.setDefaults('market', {
        registryMirror:
            'https://cdn.jsdelivr.net/gh/inpageedit/plugin-registry@dist/registry.v2.json',
    });
});

// InPageEdit NEXT
document.body.append(
    Object.assign(document.createElement('script'), {
        src: 'https://cdn.jsdelivr.net/npm/@inpageedit/core/dist/index.js',
        type: 'module',
    }),
);
