import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// 시험 페이지만 띄우는 Vite 설정. 이 페이지는 배포되는 앱에 들어가지 않고, 이 컴퓨터에서만 연다.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  server: { host: 'localhost', port: 5174, strictPort: true },
})
