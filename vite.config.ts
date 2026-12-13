import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import packs from './build/packs.ts';
import { MODULE_ID } from './src/constants.ts';

const srcDir = resolve(import.meta.dirname, 'src');

export default defineConfig({
    root: srcDir,
    base: `/modules/${MODULE_ID}/`,
    publicDir: resolve(import.meta.dirname, 'public'),
    build: {
        outDir: resolve(import.meta.dirname, 'dist'),
        emptyOutDir: true,
        sourcemap: true,
        lib: {
            entry: resolve(srcDir, 'index.ts'),
            formats: ['es'],
            fileName: () => 'index.js',
        },
        rolldownOptions: {
            output: { keepNames: true },
        },
    },
    cacheDir: resolve(import.meta.dirname, 'node_modules/.vite'),
    plugins: [packs({ moduleId: MODULE_ID })],
});
