import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import packs from './build/packs.ts';
import { MODULE_ID } from './src/constants.ts';

const srcDir = resolve(import.meta.dirname, 'src');

export default defineConfig(({ mode }) => {
    const env = { ...loadEnv(mode, import.meta.dirname, ''), ...process.env };
    const foundryUrl = (env.FOUNDRY_URL ?? 'http://localhost:30000').replace(/\/$/, '');
    const base = `/modules/${MODULE_ID}/`;
    // Extra host names the dev server answers to (comma-separated, `.example.com` = with subdomains).
    const allowedHosts = [...(env.DEV_ALLOWED_HOSTS?.split(',') ?? []), env.DEV_PUBLIC_HOST ?? '']
        .map((host) => host.trim())
        .filter(Boolean);

    return {
        root: srcDir,
        base,
        publicDir: resolve(import.meta.dirname, 'public'),
        server: {
            port: 3000,
            strictPort: true,
            allowedHosts,
            // Everything that is not part of this module is forwarded to the real Foundry server,
            // so the dev server can be used in place of the Foundry URL (this module is served by Vite).
            proxy: {
                [`^(?!${base})`]: {
                    target: foundryUrl,
                    changeOrigin: true,
                    ws: true,
                    secure: true,
                    autoRewrite: true,
                    cookieDomainRewrite: '',
                    configure(proxy) {
                        proxy.on('proxyReq', (proxyReq, req) => {
                            if (req.headers.origin) proxyReq.setHeader('origin', foundryUrl);
                        });
                        proxy.on('proxyReqWs', (proxyReq) => proxyReq.setHeader('origin', foundryUrl));
                    },
                },
            },
        },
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
    };
});
