import { createRequire } from 'node:module';
import { run } from 'vue-tsc';

// Volar still needs the JavaScript compiler API removed in TypeScript 7.
run(createRequire(import.meta.url).resolve('typescript-vue/lib/tsc'));
