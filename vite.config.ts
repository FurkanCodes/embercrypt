import type { HttpServer } from 'http';
import { defineConfig, type Plugin } from 'vite';
import { attachEmbercryptWs } from './server/wsRelay';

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

export default defineConfig({
  plugins: [embercryptWsPlugin()],
  server: {
    host: true,
  },
});
