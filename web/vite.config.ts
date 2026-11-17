import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  build: {
    chunkSizeWarningLimit: 750,
    rollupOptions: {
      output: {
        manualChunks: {
          'vue-vendor': ['vue', 'vue-router'],
          'gis-vendor': ['leaflet'],
          'chart-vendor': ['echarts'],
        },
      },
    },
  },
  server: {
    port: 5186,
    proxy: {
      '/api': 'http://127.0.0.1:18680',
      '/ws': {
        target: 'ws://127.0.0.1:18680',
        ws: true,
      },
    },
  },
});
