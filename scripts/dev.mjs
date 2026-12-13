// Starts the Vite dev server.
//
// Under Paseo it listens on the service port Paseo assigned ($PASEO_PORT) and on the host Paseo names ($HOST:
// 0.0.0.0 when the daemon listens on all interfaces). A port range in Paseo's config
// (`worktrees.servicePorts.range`) makes those ports ones a browser reaches directly; DEV_PUBLIC_HOST is the host name
// printed in the URL. Outside Paseo it uses Vite's defaults.
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const args = [];
if (process.env.PASEO_PORT) {
    const host = process.env.HOST || '127.0.0.1';
    args.push('--host', host, '--port', process.env.PASEO_PORT, '--strictPort');
    console.log(`Dev server: http://${process.env.DEV_PUBLIC_HOST || 'localhost'}:${process.env.PASEO_PORT}/`);
}

// Vite itself, not through npx: npx does not pass the stop signal on, which left the server running.
const viteBin = resolve(import.meta.dirname, '..', 'node_modules', 'vite', 'bin', 'vite.js');
const vite = spawn(process.execPath, [viteBin, ...args, ...process.argv.slice(2)], { stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => vite.kill(signal));
vite.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
