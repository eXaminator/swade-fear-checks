// Copies the production build from dist/ into the Foundry modules directory.
import { cpSync, existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const MODULE_ID = 'swade-fear-checks';
const modulesDir = process.env.FOUNDRY_MODULES_DIR;

if (!modulesDir) {
    console.error('FOUNDRY_MODULES_DIR is not set (see .env.example).');
    process.exit(1);
}
if (!existsSync(modulesDir)) {
    console.error(`FOUNDRY_MODULES_DIR does not exist: ${modulesDir}`);
    process.exit(1);
}

const source = resolve(import.meta.dirname, '..', 'dist');
const target = join(modulesDir, MODULE_ID);

rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true });
console.log(`Deployed ${source} -> ${target}`);
