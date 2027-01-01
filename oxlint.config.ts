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
