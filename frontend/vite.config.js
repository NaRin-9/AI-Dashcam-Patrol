import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [react()],
  resolve: {
    // import จาก src ได้ด้วย '@/...' แทน '../../..'
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    // เมื่อมี backend: คำขอ /api จะถูกส่งต่อไปที่ backend (แก้พอร์ตตาม backend จริง)
    host: '0.0.0.0',
    proxy: { '/api': process.env.VITE_PROXY_TARGET || 'http://localhost:8000' },
    port: 3000,
  },
  test: {
    environment: 'jsdom',
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
  },
})
