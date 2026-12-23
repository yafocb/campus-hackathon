import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// 시험 페이지만 띄우는 Vite 설정. 이 페이지는 배포되는 앱에 들어가지 않고, 이 컴퓨터에서만 연다.
// 포트 5174는 날씨 작업(mogak-weather-music)의 개발 서버가 쓰므로 겹치지 않게 5188을 쓴다.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  server: { host: 'localhost', port: 5188, strictPort: true },
})
