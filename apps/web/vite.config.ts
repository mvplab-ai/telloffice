import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const server = `127.0.0.1:${process.env.PORT ?? 4300}`;
export default defineConfig({
  plugins: [react()],
  resolve: { dedupe: ['yjs', 'react', 'react-dom'] },
  server: { port: 4301, proxy: { '/api': { target: `http://${server}`, changeOrigin: false }, '/sync': { target: `ws://${server}`, ws: true, changeOrigin: false } } },
  build: { chunkSizeWarningLimit: 900 },
});
