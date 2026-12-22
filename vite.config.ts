import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

const ADMIN_HTML_REDIRECTS: Record<string, string> = {
  '/admin.html': '/admin',
  '/admin-validate.html': '/admin/validate',
  '/admin-review.html': '/admin/review',
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      // 管理端已併進同一個 SPA；舊的 .html 網址在 dev server 直接轉到新路徑。
      name: 'admin-html-redirects',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const [pathname, search] = (req.url ?? '').split('?')
          const target = ADMIN_HTML_REDIRECTS[pathname]
          if (!target) {
            next()
            return
          }
          res.statusCode = 302
          res.setHeader('Location', search ? `${target}?${search}` : target)
          res.end()
        })
      },
    },
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  // dev server（5173）把 API 與登入導向轉給本機 API server（3000），避免跨來源 cookie 問題。
  // changeOrigin 必須是 false（Vite 7 的字串簡寫會預設 true）：後端用 Origin 與 Host 比對同源，
  // 一旦 proxy 把 Host 改寫成 127.0.0.1:3000，瀏覽器帶的 Origin: http://localhost:5173 就會被
  // 誤判為不同源（變更類請求 403 AUTH_ORIGIN_MISMATCH）。
  server: {
    proxy: {
      '/api': { target: 'http://127.0.0.1:3000', changeOrigin: false },
      '/auth': { target: 'http://127.0.0.1:3000', changeOrigin: false },
    },
  },
  // 本機 Windows/Node 的遞迴 rm 在重建時崩潰；build 指令改由安全的逐檔清理腳本處理。
  build: {
    emptyOutDir: false,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
        },
      },
    },
  },
  test: {
    environment: 'node',
    setupFiles: ['./src/test/setup.ts'],
    clearMocks: true,
    testTimeout: 15_000,
    // DB 測試需要真的 PostgreSQL，改用 `npm run test:db`（vitest.db.config.ts）。
    exclude: ['**/node_modules/**', '**/dist/**', '**/*.db.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/test/**',
        'src/main.tsx',
        'src/components/ui/**',
        'src/design-system/**',
        'src/data/**',
      ],
      reporter: ['text-summary'],
    },
  },
})
