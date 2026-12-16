import { defineConfig } from 'vite';
import { studio } from './tools/studio.mjs';

export default defineConfig({
  appType: 'mpa',
  plugins: [{
    name: 'local-model-workbench',
    configureServer(server) { server.middlewares.use(studio); },
    configurePreviewServer(server) { server.middlewares.use(studio); }
  }],
  server: { host: '127.0.0.1', cors: false },
  preview: { host: '127.0.0.1', cors: false }
});
