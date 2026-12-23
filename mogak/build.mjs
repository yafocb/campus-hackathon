// 모각팀플 빌드: mogak/ 의 소스와 그림을 HTML 한 장으로 묶는다.
//   node mogak/build.mjs          → design-reference/Mogak-Rooms.html 을 새로 만든다
//   node mogak/build.mjs --check  → HTML 이 지금 소스로 빌드된 것인지 확인한다 (다르면 실패)
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const HERE = dirname(fileURLToPath(import.meta.url))
export const OUT = resolve(HERE, '../design-reference/Mogak-Rooms.html')

const git = (...args) => {
  try {
    return execFileSync('git', args, { cwd: HERE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

const filesIn = (dir) =>
  readdirSync(dir)
    .sort()
    .flatMap((name) => {
      const path = join(dir, name)
      return statSync(path).isDirectory() ? filesIn(path) : [path]
    })

/** 빌드에 들어가는 파일 전부의 지문. 소스가 한 글자라도 바뀌면 달라진다. */
export const sourceHash = () => {
  const hash = createHash('sha256')
  const files = ['src', 'assets', 'vendor'].flatMap((d) => filesIn(join(HERE, d))).concat(join(HERE, 'index.html'))
  for (const f of files) {
    const body = readFileSync(f)
    // 윈도우에서 줄바꿈이 바뀌어도 같은 지문이 나오게 한다
    const text = /\.(js|ts|css|html)$/.test(f) ? Buffer.from(body.toString('utf8').replace(/\r\n/g, '\n')) : body
    hash.update(relative(HERE, f).replaceAll('\\', '/')).update(text)
  }
  return hash.digest('hex').slice(0, 10)
}

export const buildInfo = () => ({
  source: sourceHash(),
  commit: git('rev-parse', '--short', 'HEAD') || 'no-git',
  branch: git('rev-parse', '--abbrev-ref', 'HEAD') || '',
  builtAt: new Date().toISOString(),
})

export const bundle = async ({ minify = true } = {}) => {
  // esbuild 는 저장소의 vite 가 함께 설치한다 (npm ci)
  const esbuild = createRequire(import.meta.url)('esbuild')
  const info = buildInfo()
  const common = {
    bundle: true,
    write: false,
    minify,
    charset: 'utf8',
    target: 'es2022',
    logLevel: 'warning',
    loader: { '.webp': 'dataurl', '.woff': 'dataurl', '.png': 'dataurl' },
  }
  const js = await esbuild.build({
    ...common,
    entryPoints: [join(HERE, 'src/main.js')],
    format: 'esm',
    legalComments: 'inline',
    alias: { three: join(HERE, 'vendor/three.r171.js') },
    define: { __BUILD__: JSON.stringify(info), __DEBUG__: String(!minify) },
  })
  const css = await esbuild.build({ ...common, entryPoints: [join(HERE, 'src/style.css')] })
  const meta = `<meta name="mogak-build" content="source=${info.source}; commit=${info.commit}; built=${info.builtAt}" />`
  const html = readFileSync(join(HERE, 'index.html'), 'utf8')
    .replace('<!--build:style-->', () => `${meta}\n    <style>${css.outputFiles[0].text.trim()}</style>`)
    .replace('<!--build:script-->', () => `<script type="module">${js.outputFiles[0].text.trim()}</script>`)
  return { html, info }
}

const embedded = (html) => /name="mogak-build" content="source=([0-9a-f]+)/.exec(html)?.[1] ?? null

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--check')) {
    const now = sourceHash()
    const built = embedded(readFileSync(OUT, 'utf8'))
    if (built === now) console.log(`최신 빌드예요 (source ${now})`)
    else {
      console.error(`소스와 HTML 이 달라요. 소스 ${now}, HTML ${built ?? '빌드 정보 없음'} → node mogak/build.mjs 를 실행하세요.`)
      process.exit(1)
    }
  } else {
    const out = process.argv.find((a) => a.startsWith('--out='))?.slice(6)
    const { html, info } = await bundle({ minify: !process.argv.includes('--debug') })
    writeFileSync(out ?? OUT, html)
    console.log(`${relative(process.cwd(), out ?? OUT)}  ${(html.length / 1e6).toFixed(2)}MB  source ${info.source}  commit ${info.commit}`)
  }
}
