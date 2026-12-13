// Rebuilds the module on every change, directly into the Foundry modules directory (reload Foundry to apply).
import { spawn } from 'node:child_process';
import { join } from 'node:path';

const MODULE_ID = 'swade-fear-checks';
const modulesDir = process.env.FOUNDRY_MODULES_DIR;
if (!modulesDir) {
    console.error('FOUNDRY_MODULES_DIR is not set (see .env.example).');
    process.exit(1);
}

const outDir = join(modulesDir, MODULE_ID);
const child = spawn('npx', ['vite', 'build', '--watch', '--mode', 'development', '--outDir', outDir, '--emptyOutDir'], {
    stdio: 'inherit',
});
child.on('exit', (code) => process.exit(code ?? 0));
