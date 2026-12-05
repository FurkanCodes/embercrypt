import fs from 'node:fs';
import path from 'node:path';
import type { HttpServer } from 'http';
import { defineConfig, type Plugin } from 'vite';
import { attachEmbercryptWs } from './server/wsRelay';

const STUDIO_SAVE_TARGETS: Record<string, string> = {
  animations: path.resolve(process.cwd(), 'src/game/data/animations.json'),
  vfx: path.resolve(process.cwd(), 'src/game/data/vfx.json'),
};

function embercryptWsPlugin(): Plugin {
  return {
    name: 'embercrypt-ws-relay',
    configureServer(server) {
      attachEmbercryptWs(server.httpServer as HttpServer | null);
    },
    configurePreviewServer(server) {
      attachEmbercryptWs(server.httpServer as HttpServer | null);
    },
  };
}

function embercryptStudioSavePlugin(): Plugin {
  return {
    name: 'embercrypt-studio-save',
    configureServer(server) {
      server.middlewares.use('/__studio/save', (req, res, next) => {
        if (req.method !== 'POST') return next();
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => {
          res.setHeader('Content-Type', 'application/json');
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
              target?: string;
              data?: unknown;
            };
            const destPath = parsed.target ? STUDIO_SAVE_TARGETS[parsed.target] : undefined;
            if (!destPath || !parsed.data || typeof parsed.data !== 'object') {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: 'Invalid target or data payload' }));
              return;
            }
            fs.mkdirSync(path.dirname(destPath), { recursive: true });
            fs.writeFileSync(destPath, `${JSON.stringify(parsed.data, null, 2)}\n`, 'utf8');
            res.statusCode = 200;
            res.end(JSON.stringify({ ok: true, target: parsed.target }));
          } catch (err) {
            res.statusCode = 500;
            res.end(
              JSON.stringify({
                ok: false,
                error: err instanceof Error ? err.message : 'Failed to save studio JSON',
              })
            );
          }
        });
      });
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [embercryptWsPlugin(), embercryptStudioSavePlugin()],
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(process.cwd(), 'index.html'),
        studio: path.resolve(process.cwd(), 'studio.html'),
      },
    },
  },
  server: {
    host: true,
  },
});
