import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const STUDIO_SAVE_TARGETS: Record<string, string> = {
  animations: path.resolve(process.cwd(), 'src/game/data/animations.json'),
  vfx: path.resolve(process.cwd(), 'src/game/data/vfx.json'),
  rooms: path.resolve(process.cwd(), 'src/game/data/rooms.json'),
};

const MAX_LINE = 110;

/** Like JSON.stringify, but anything short stays on one line, so room files are readable and diffs small. */
function formatJson(value: unknown, indent = ''): string {
  const flat = JSON.stringify(value);
  if (flat.length + indent.length <= MAX_LINE || typeof value !== 'object' || value === null) return flat;
  const deeper = `${indent}  `;
  const lines = Array.isArray(value)
    ? value.map((item) => deeper + formatJson(item, deeper))
    : Object.entries(value).map(([key, item]) => `${deeper}${JSON.stringify(key)}: ${formatJson(item, deeper)}`);
  const [open, close] = Array.isArray(value) ? '[]' : '{}';
  return `${open}\n${lines.join(',\n')}\n${indent}${close}`;
}

/** How long after a save its file change is taken to be ours. */
const OWN_SAVE_MS = 1500;

function embercryptStudioSavePlugin(): Plugin {
  const savedAt = new Map<string, number>();
  return {
    name: 'embercrypt-studio-save',
    // A save must not reload the studio that made it, which would lose the undo history.
    handleHotUpdate({ file }) {
      return Date.now() - (savedAt.get(file) ?? 0) < OWN_SAVE_MS ? [] : undefined;
    },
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
            const text = parsed.target === 'rooms' ? formatJson(parsed.data) : JSON.stringify(parsed.data, null, 2);
            savedAt.set(destPath, Date.now());
            fs.writeFileSync(destPath, `${text}\n`, 'utf8');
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
  plugins: [embercryptStudioSavePlugin()],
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
