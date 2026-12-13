// Starts the Vite dev server.
//
// With DEV_PORT_RANGE (e.g. `20100-20199`) set, it listens on all interfaces on a random free port from that range,
// so a browser reaches it directly; DEV_PUBLIC_HOST is the host name printed in its URL. Without it, it listens on
// 127.0.0.1 on $PASEO_PORT (or Vite's default port).
import { spawn } from 'node:child_process';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import { resolve } from 'node:path';

const MAX_TRIES = 20;

function parseRange(value) {
    const match = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(value);
    const [low, high] = match ? [Number(match[1]), Number(match[2])] : [];
    if (!match || low < 1 || high > 65535 || low > high) {
        throw new Error(`DEV_PORT_RANGE must look like 20100-20199, got "${value}"`);
    }
    return [low, high];
}

function isFree(port) {
    return new Promise((resolve) => {
        const server = createServer();
        server.once('error', () => resolve(false));
        server.listen({ port, host: '0.0.0.0', exclusive: true }, () => server.close(() => resolve(true)));
    });
}

async function pickPort([low, high]) {
    const tried = new Set();
    const size = high - low + 1;
    while (tried.size < Math.min(MAX_TRIES, size)) {
        const port = low + Math.floor(Math.random() * size);
        if (tried.has(port)) continue;
        tried.add(port);
        if (await isFree(port)) return port;
    }
    throw new Error(`No free port in DEV_PORT_RANGE ${low}-${high} after ${tried.size} tries`);
}

const args = [];
if (process.env.DEV_PORT_RANGE) {
    const port = await pickPort(parseRange(process.env.DEV_PORT_RANGE));
    args.push('--host', '0.0.0.0', '--port', String(port), '--strictPort');
    const url = `http://${process.env.DEV_PUBLIC_HOST || 'localhost'}:${port}`;
    console.log(`Dev server: ${url}/`);
    // Paseo opens and health-checks the service on $PASEO_PORT: redirect from there to the dev server.
    if (process.env.PASEO_PORT) {
        createHttpServer((req, res) => res.writeHead(302, { location: url + req.url }).end())
            .listen(Number(process.env.PASEO_PORT), '127.0.0.1');
    }
} else if (process.env.PASEO_PORT) {
    args.push('--host', '127.0.0.1', '--port', process.env.PASEO_PORT, '--strictPort');
}

// Vite itself, not through npx: npx does not pass the stop signal on, which left the server running.
const viteBin = resolve(import.meta.dirname, '..', 'node_modules', 'vite', 'bin', 'vite.js');
const vite = spawn(process.execPath, [viteBin, ...args, ...process.argv.slice(2)], { stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => vite.kill(signal));
vite.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
