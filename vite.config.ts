import { defineConfig } from 'vite'

export default defineConfig({
  server: { host: true, port: 5173 },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: ['index.html', 'avatar.html'],
      output: {
        manualChunks: { three: ['three'] },
      },
    },
  },
})
