import { defineConfig, type ViteDevServer } from 'vite'

/**
 * 개발 서버에서 /api/ta를 실서버와 똑같은 default export로 처리한다.
 * BAZE_HOST를 가짜 게이트웨이 주소로 두면 화면까지 끝에서 끝으로 시험할 수 있다.
 */
const taApi = () => ({
  name: 'ta-api',
  configureServer(server: ViteDevServer) {
    server.middlewares.use('/api/ta', async (req, res) => {
      try {
        const chunks: Buffer[] = []
        for await (const c of req) chunks.push(c as Buffer)
        const body = Buffer.concat(chunks)
        const headers = new Headers()
        for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
        const request = new Request(`http://${req.headers.host ?? 'localhost'}/api/ta`, {
          method: req.method,
          headers,
          body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
        })
        const mod = await server.ssrLoadModule('/api/ta.ts')
        const response: Response = await (mod as { default: { fetch(r: Request): Promise<Response> } }).default.fetch(request)
        res.statusCode = response.status
        response.headers.forEach((value, key) => res.setHeader(key, value))
        res.end(Buffer.from(await response.arrayBuffer()))
      } catch {
        res.statusCode = 500
        res.setHeader('content-type', 'application/json; charset=utf-8')
        res.end(JSON.stringify({ ok: false, reason: 'failed' }))
      }
    })
  },
})

export default defineConfig({
  server: { host: true, port: 5173 },
  plugins: [taApi()],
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
