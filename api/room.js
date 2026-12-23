/**
 * 함께 쓰기. 초대 코드 하나에 프로젝트 하나를 맡아 두고, 고친 내용과 작은 결과물 파일을 주고받게 한다.
 * 저장소는 Vercel에서 연결하는 Upstash Redis(무료)이고, 주소와 열쇠는 연결할 때 환경변수로 들어온다.
 * 연결하지 않았으면 { ready: false }를 돌려주고, 앱은 그 기기에만 저장하며 그대로 돌아간다.
 *
 *   GET  /api/room                       { ready }
 *   GET  /api/room?code=ABC234           { v, data }
 *   GET  /api/room?code=ABC234&v=7       바뀐 것이 없으면 { v }만
 *   POST /api/room  { code, v, data }    서버의 판이 v일 때만 저장한다(0이면 새로 만들기). 아니면 409와 함께 지금 내용
 *   PUT  /api/room?code=…&file=…         작은 파일 올리기
 *   GET  /api/room?code=…&file=…         작은 파일 받기
 */
const CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/
const FILE = /^[\w-]{1,80}$/
const TYPE = /^[\w.+-]{1,60}\/[\w.+-]{1,80}$/
const BODY_MAX = 900 * 1024
const FILE_MAX = 700 * 1024
/** 프로젝트 하나에 올려 둘 수 있는 파일 수 */
const FILES = 100
/** 마지막으로 고친 뒤 90일이 지나면 지운다 */
const KEEP = 90 * 24 * 60 * 60

/** 읽고 견주고 쓰는 사이에 다른 사람이 끼어들지 못하게 한 번에 한다. 판이 다르면 지금 판과 내용을 돌려준다 */
const SWAP = `
local v = tonumber(redis.call('HGET', KEYS[1], 'v') or '0')
if v ~= tonumber(ARGV[1]) then return { v, redis.call('HGET', KEYS[1], 'data') or '' } end
redis.call('HSET', KEYS[1], 'v', v + 1, 'data', ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[3])
return { v + 1 }`

const store = () => ({
  url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN,
})

/** 저장소가 돌려준 오류는 주소나 열쇠가 섞여 있을 수 있어 밖으로 내보내지 않는다 */
const redis = async (...command) => {
  const { url, token } = store()
  const r = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(command) })
  const { result, error } = await r.json()
  if (!r.ok || error) throw new Error('store')
  return result
}

const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

/** 우리 화면에서 보낸 것만 받는다 */
const foreign = (request) => {
  const site = request.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin' && site !== 'none') return true
  const origin = request.headers.get('origin')
  if (!origin) return false
  const hosts = [new URL(request.url).host, request.headers.get('host'), request.headers.get('x-forwarded-host')]
  return !URL.canParse(origin) || !hosts.includes(new URL(origin).host)
}

/* ---------------- 너무 잦은 요청 막기 ---------------- */

const MINUTE = 60_000
const counts = new Map()

/** 같은 곳에서 1분에 max번까지. 강의실에서는 여럿이 주소 하나를 함께 쓰므로 넉넉하게 둔다 */
const tooMany = (name, max) => {
  const now = Date.now()
  if (counts.size > 5000) for (const [k, c] of counts) if (c.until < now) counts.delete(k)
  const c = counts.get(name)
  if (!c || c.until < now) counts.set(name, { n: 1, until: now + MINUTE })
  else if (++c.n > max) return true
  return false
}

const REQUESTS = 1200
/** 없는 코드를 묻는 것은 코드를 알아맞히려는 것일 수 있어 훨씬 적게 받는다 */
const MISSES = 30

/* ---------------- 프로젝트 ---------------- */

const roomKey = (code) => `teamquest:room:${code}`
const filled = (v, data) => json({ v: Number(v), data: JSON.parse(data) })

const readRoom = async (code, known, ip) => {
  const key = roomKey(code)
  if (known && String(await redis('HGET', key, 'v')) === known) return json({ v: Number(known) })
  const [v, data] = await redis('HMGET', key, 'v', 'data')
  if (v) return filled(v, data)
  return tooMany(`miss ${ip}`, MISSES) ? json({ error: 'slow-down' }, 429) : json({ error: 'no-room' }, 404)
}

const isData = (x) => !!x && [x.quest, x.people, x.profiles].every((y) => !!y && typeof y === 'object' && !Array.isArray(y))

const writeRoom = async (request) => {
  const body = await bodyOf(request, BODY_MAX)
  if (!body) return json({ error: 'too-big' }, 413)
  let sent
  try {
    sent = JSON.parse(new TextDecoder().decode(body))
  } catch {
    return json({ error: 'bad-request' }, 400)
  }
  const { code, v, data } = sent ?? {}
  if (!CODE.test(code) || !Number.isInteger(v) || v < 0 || !isData(data)) return json({ error: 'bad-request' }, 400)
  const [now, other] = await redis('EVAL', SWAP, '1', roomKey(code), String(v), JSON.stringify(data), String(KEEP))
  if (other === undefined) return json({ v: Number(now) })
  return json({ v: Number(now), ...(other && { data: JSON.parse(other) }) }, 409)
}

/** 정한 크기를 넘으면 null */
const bodyOf = async (request, max) => {
  if (Number(request.headers.get('content-length')) > max) return null
  const body = await request.arrayBuffer()
  return body.byteLength > max ? null : body
}

/* ---------------- 파일 ---------------- */

const writeFile = async (code, name, request) => {
  const body = await bodyOf(request, FILE_MAX)
  if (!body) return json({ error: 'too-big' }, 413)
  const key = roomKey(code)
  if (!(await redis('EXISTS', key))) return json({ error: 'no-room' }, 404)
  const count = await redis('INCR', `${key}:files`)
  await redis('EXPIRE', `${key}:files`, String(KEEP))
  if (count > FILES) return json({ error: 'full' }, 413)
  const type = request.headers.get('x-file-type') ?? ''
  // 이미 올린 결과물은 나중에 바꿔치기하지 못한다
  await redis('SET', `${key}:file:${name}`, `${TYPE.test(type) ? type : ''};${Buffer.from(body).toString('base64')}`, 'EX', String(KEEP), 'NX')
  return json({ ok: true })
}

const readFile = async (code, name) => {
  const saved = await redis('GET', `${roomKey(code)}:file:${name}`)
  if (!saved) return json({ error: 'no-file' }, 404)
  const cut = saved.indexOf(';')
  // 올린 파일이 우리 주소에서 웹 페이지처럼 열리지 않게, 종류는 따로 알리고 늘 내려받는 파일로 보낸다
  return new Response(Buffer.from(saved.slice(cut + 1), 'base64'), {
    headers: {
      'content-type': 'application/octet-stream', 'content-disposition': 'attachment', 'x-content-type-options': 'nosniff',
      'x-file-type': saved.slice(0, cut), 'cache-control': 'private, max-age=86400',
    },
  })
}

const answer = async (request) => {
  const { searchParams: q } = new URL(request.url)
  const [code, file] = [q.get('code'), q.get('file')]
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'here'
  if (foreign(request)) return json({ error: 'forbidden' }, 403)
  if (tooMany(ip, REQUESTS)) return json({ error: 'slow-down' }, 429)
  if (request.method === 'GET' && code === null) return json({ ready: (await redis('PING')) === 'PONG' })
  if (request.method === 'POST') return writeRoom(request)
  if (!CODE.test(code ?? '') || (file !== null && !FILE.test(file))) return json({ error: 'bad-request' }, 400)
  if (request.method === 'GET') return file === null ? readRoom(code, q.get('v'), ip) : readFile(code, file)
  if (request.method === 'PUT' && file !== null) return writeFile(code, file, request)
  return json({ error: 'bad-request' }, 405)
}

export default {
  async fetch(request) {
    const { url, token } = store()
    // 저장소를 연결하지 않은 것은 고장이 아니다. 쓸 수 있는지 묻는 말에는 그대로 답하고, 나머지만 거절한다
    if (!url || !token) return json({ ready: false }, request.method === 'GET' && !new URL(request.url).search ? 200 : 503)
    return answer(request).catch(() => json({ ready: false, error: 'store' }, 503))
  },
}
