import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/**
 * Browser-only preview of the Freedive renderer using the studio mock bridge.
 * Run with `pnpm dev:studio` and open http://127.0.0.1:4173/studio.html
 * Append `#overlay` for the HUD and `?theme=dark` for dark mode.
 */
export default defineConfig({
  root: resolve(__dirname, 'src/renderer'),
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'src/shared'),
      '@': resolve(__dirname, 'src/renderer/src')
    }
  },
  plugins: [react(), tailwindcss()],
  server: {
    port: 4173,
    strictPort: true,
    host: '127.0.0.1',
    open: false
  },
  build: {
    outDir: resolve(__dirname, 'dist-studio'),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        studio: resolve(__dirname, 'src/renderer/studio.html'),
        panel: resolve(__dirname, 'src/renderer/panel.html')
      }
    }
  }
})
