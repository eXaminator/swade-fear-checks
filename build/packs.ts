import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';
import { PACKS } from '../src/constants.ts';
import { packContents } from '../src/packContents.ts';

/**
 * Builds the module's compendium packs (LevelDB, as Foundry requires) from plain data (src/packContents.ts) with the
 * Foundry CLI (`@foundryvtt/foundryvtt-cli`, a dev dependency), into `<outDir>/packs/<name>`. Foundry keeps the packs
 * of a running world open: deploy a changed pack with the world stopped.
 */
export default function packs({ moduleId }: { moduleId: string }): Plugin {
    let config: ResolvedConfig;

    async function compile(targetDir: string) {
        let cli: any;
        try {
            cli = await import('@foundryvtt/foundryvtt-cli' as string);
        } catch {
            config.logger.warn('[packs] @foundryvtt/foundryvtt-cli is not installed: compendium packs were not built.');
            return;
        }
        for (const [name, documents] of Object.entries(packContents(moduleId))) {
            if (!(Object.values(PACKS) as string[]).includes(name)) throw new Error(`[packs] unknown pack ${name}`);
            const dest = join(targetDir, 'packs', name);
            const src = mkdtempSync(join(tmpdir(), `${moduleId}-${name}-`));
            try {
                for (const doc of documents) writeFileSync(join(src, `${doc._id}.json`), JSON.stringify(doc, null, 2));
                rmSync(dest, { recursive: true, force: true });
                mkdirSync(dest, { recursive: true });
                await cli.compilePack(src, dest, { log: false });
            } finally {
                rmSync(src, { recursive: true, force: true });
            }
        }
    }

    return {
        name: 'fear-checks-packs',
        configResolved(resolved) {
            config = resolved;
        },
        async writeBundle() {
            if (existsSync(config.build.outDir)) await compile(config.build.outDir);
        },
    };
}
