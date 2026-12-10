import { defineConfig } from 'vite';

const api = process.env.RISK_API_ORIGIN || 'http://127.0.0.1:8080';

export default defineConfig({
  server: { proxy: { '/api': api } },
  preview: { proxy: { '/api': api } },
});
