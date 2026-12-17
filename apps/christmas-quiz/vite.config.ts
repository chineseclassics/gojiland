import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/christmas-quiz/' : '/',
  build: {
    target: 'es2022',
  },
  server: {
    host: true,
    port: 5188,
  },
}));
