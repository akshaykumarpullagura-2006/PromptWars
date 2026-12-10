import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function manualChunks(id: string): string | undefined {
  if (!id.includes('node_modules')) return undefined;
  if (id.includes('react-dom') || id.includes('node_modules/react/')) return 'vendor-react';
  if (id.includes('leaflet')) return 'vendor-leaflet';
  if (id.includes('@supabase/')) return 'vendor-supabase';
  if (id.includes('@tanstack/') || id.includes('zustand') || id.includes('zod')) {
    return 'vendor-data';
  }
  return undefined;
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks,
      },
    },
  },
});
