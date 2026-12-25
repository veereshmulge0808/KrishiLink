import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor',
              test: /node_modules[\\/](?:react|react-dom|react-router-dom|@tanstack[\\/]react-query|zustand|use-sync-external-store|clsx|tailwind-merge|class-variance-authority)(?:[\\/]|$)/,
            },
            {
              name: 'leaflet',
              test: /node_modules[\\/](?:leaflet|react-leaflet)(?:[\\/]|$)/,
            },
            {
              name: 'charts',
              test: /node_modules[\\/](?:recharts)(?:[\\/]|$)/,
            },
            {
              name: 'i18n',
              test: /node_modules[\\/](?:i18next|react-i18next)(?:[\\/]|$)/,
            },
          ],
        },
      },
    },
    chunkSizeWarningLimit: 600,
  },
  server: {
    port: 5173,
    // Only this computer. start_frontend.sh opens it to the Wi-Fi when WEB_HOST is set
    host: '127.0.0.1',
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
});
