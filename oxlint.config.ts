import { oxlintConfig } from '@saoutax/config/oxlint';
import { defineConfig } from 'oxlint';

export default defineConfig({
    ...oxlintConfig,
    ignorePatterns: ['dist/**', 'node_modules/**'],
    overrides: [
        ...(oxlintConfig.overrides ?? []),
        {
            files: ['tests/gadgets/[A-Z]*.test.ts'],
            rules: {
                'unicorn/filename-case': ['error', { case: 'pascalCase' }],
            },
        },
        {
            files: ['src/**'],
            rules: {
                'unicorn/filename-case': 'off',
                'prefer-object-has-own': 'off',
                'unicorn/no-array-sort': 'off',
                'unicorn/prefer-array-flat': 'off',
                'unicorn/prefer-array-flat-map': 'off',
                'unicorn/prefer-at': 'off',
                'unicorn/prefer-object-from-entries': 'off',
                'unicorn/prefer-string-replace-all': 'off',
                'unicorn/prefer-string-trim-start-end': 'off',
                'unicorn/prefer-structured-clone': 'off',
            },
        },
        {
            // Windows editors may retain the old path casing after a case-only rename.
            files: [
                'src/gadgets/InPageEditN[Ee][Xx][Tt]/index.ts',
                'tests/gadgets/InPageEditN[Ee][Xx][Tt].test.ts',
            ],
            rules: {
                'no-underscore-dangle': ['warn', { allow: ['__IPE_MODULES__'] }],
            },
        },
        {
            // Preserve the official spelling of NEXT in the gadget ID.
            files: ['tests/gadgets/InPageEditNEXT.test.ts'],
            rules: { 'unicorn/filename-case': 'off' },
        },
        {
            files: ['src/**/*.js'],
            globals: {
                $: 'readonly',
                mw: 'readonly',
                wgULS: 'readonly',
                libCachedCode: 'readonly',
            },
        },
    ],
});
