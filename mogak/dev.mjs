// 로컬에서 띄워 보며 고치는 서버: node mogak/dev.mjs → http://localhost:5174
// 파일을 저장하면 다시 묶어서 열려 있는 창을 새로고침한다. 배포용 HTML 은 건드리지 않는다.
import { watch } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { bundle } from './build.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT) || 5174
const RELOAD = `<script>new EventSource('/__reload').onmessage = () => location.reload()</script>`

let page = null
const open = new Set()

const build = async () => {
  try {
    const { html } = await bundle({ minify: false })
    page = html.replace('</body>', () => `${RELOAD}</body>`)
  } catch (e) {
    const text = String(e.message ?? e).replace(/[&<]/g, (c) => ({ '&': '&amp;', '<': '&lt;' })[c])
    page = `<!doctype html><meta charset="utf-8"><title>빌드 오류</title><pre style="white-space:pre-wrap;padding:24px">${text}</pre>${RELOAD}`
  }
}

const server = createServer(async (req, res) => {
  if (req.url === '/__reload') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
    open.add(res)
    req.on('close', () => open.delete(res))
    return
  }
  if (req.url !== '/' && !req.url.startsWith('/?')) return res.writeHead(404).end()
  if (!page) await build()
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(page)
})

let timer
for (const dir of ['src', 'assets'])
  watch(join(HERE, dir), { recursive: true }, () => {
    clearTimeout(timer)
    timer = setTimeout(async () => {
      await build()
      for (const res of open) res.write('data: 1\n\n')
      console.log(new Date().toLocaleTimeString('ko-KR'), '다시 묶었어요')
    }, 120)
  })

server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `${PORT} 번 포트를 이미 쓰고 있어요. PORT=5180 처럼 다른 번호를 주세요.` : e)
  process.exit(1)
})
// 같은 컴퓨터에서만 열린다
server.listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT} 에서 모각팀플을 볼 수 있어요`))
