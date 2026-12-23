// 실행: npx tsx --test tests/*.test.ts
// 함께 쓰기 서버(api/room.js)를 흉내 낸 저장소에 붙여 본다. 동시에 고쳐도 덮어쓰지 않는지, 받지 말아야 할 것을 막는지 본다.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
// @ts-expect-error 서버 함수는 타입이 없는 자바스크립트다
import room from '../api/room.js'
import { fakeRedis } from './fakeRedis'

const HOST = 'https://team.example.com'
const real = globalThis.fetch
let redis: ReturnType<typeof fakeRedis>
let visitor = 0

beforeEach(() => {
  redis = fakeRedis()
  globalThis.fetch = redis.fetch as typeof fetch
  process.env.KV_REST_API_URL = 'https://store.example.com'
  process.env.KV_REST_API_TOKEN = 'fake'
  visitor++
})
afterEach(() => {
  globalThis.fetch = real
  for (const k of ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) delete process.env[k]
})

const call = async (method: string, query = '', body?: BodyInit, headers: Record<string, string> = {}) => {
  const r: Response = await room.fetch(new Request(`${HOST}/api/room${query}`, { method, body, headers: { 'x-forwarded-for': `10.0.0.${visitor}`, ...headers } }))
  return r
}
const get = (query = '', headers = {}) => call('GET', query, undefined, headers)
const post = (body: unknown, headers = {}) => call('POST', '', typeof body === 'string' ? body : JSON.stringify(body), { origin: HOST, ...headers })
const data = (n: number, more = {}) => ({ quest: { n, ...more }, people: {}, profiles: {} })
const CODE = 'ABC234'

test('저장소를 연결하지 않았으면 준비되지 않았다고 알린다', async () => {
  delete process.env.KV_REST_API_URL
  // 쓸 수 있는지 묻기만 하는 것은 오류가 아니다. 브라우저 기록에 빨간 줄을 남기지 않는다
  const asked = await get()
  assert.equal(asked.status, 200)
  assert.deepEqual(await asked.json(), { ready: false })
  for (const r of [await get(`?code=${CODE}`), await post({ code: CODE, v: 0, data: data(1) })]) {
    assert.equal(r.status, 503)
    assert.deepEqual(await r.json(), { ready: false })
  }
})

test('연결했으면 준비됐다고 알린다. Upstash에서 바로 받은 이름의 환경변수도 읽는다', async () => {
  assert.deepEqual(await (await get()).json(), { ready: true })
  delete process.env.KV_REST_API_URL
  delete process.env.KV_REST_API_TOKEN
  process.env.UPSTASH_REDIS_REST_URL = 'https://store.example.com'
  process.env.UPSTASH_REDIS_REST_TOKEN = 'fake'
  assert.deepEqual(await (await get()).json(), { ready: true })
})

test('만들고 → 읽고 → 고친다. 바뀐 것이 없으면 번호만 온다', async () => {
  assert.equal((await get(`?code=${CODE}`)).status, 404)
  assert.deepEqual(await (await post({ code: CODE, v: 0, data: data(1) })).json(), { v: 1 })
  assert.deepEqual(await (await get(`?code=${CODE}`)).json(), { v: 1, data: data(1) })
  assert.deepEqual(await (await get(`?code=${CODE}&v=1`)).json(), { v: 1 })
  assert.deepEqual(await (await post({ code: CODE, v: 1, data: data(2) })).json(), { v: 2 })
  assert.deepEqual(await (await get(`?code=${CODE}&v=1`)).json(), { v: 2, data: data(2) })
  assert.equal([...redis.ttl.values()][0], 90 * 24 * 60 * 60, '90일 동안 둔다')
})

test('동시에 고치면 늦은 쪽은 409와 함께 지금 내용을 받고, 먼저 온 것은 그대로다', async () => {
  await post({ code: CODE, v: 0, data: data(1) })
  const [a, b] = await Promise.all([post({ code: CODE, v: 1, data: data(10) }), post({ code: CODE, v: 1, data: data(20) })])
  assert.deepEqual([a.status, b.status].sort(), [200, 409])
  const lost = a.status === 409 ? a : b
  const now = await (await get(`?code=${CODE}`)).json()
  assert.deepEqual(await lost.json(), now)
  assert.equal(now.v, 2)
  // 합쳐서 새 번호로 보내면 받는다
  assert.deepEqual(await (await post({ code: CODE, v: 2, data: data(30) })).json(), { v: 3 })
  // 남의 코드로 새로 만들 수 없다
  assert.equal((await post({ code: CODE, v: 0, data: data(99) })).status, 409)
})

test('기한이 지나 사라진 방에 보내면 409와 번호 0이 와서 다시 만들 수 있다', async () => {
  const r = await post({ code: CODE, v: 7, data: data(1) })
  assert.equal(r.status, 409)
  assert.deepEqual(await r.json(), { v: 0 })
  assert.deepEqual(await (await post({ code: CODE, v: 0, data: data(1) })).json(), { v: 1 })
})

test('모양이 틀린 것은 받지 않는다', async () => {
  for (const code of ['', 'abc234', 'ABC23', 'ABC2345', 'ABC10O', '../../x', 'ABC234\n'])
    assert.equal((await get(`?code=${encodeURIComponent(code)}`)).status, 400, code)
  for (const body of ['{', 'null', '[]', { code: 'abc', v: 0, data: data(1) }, { code: CODE, v: -1, data: data(1) }, { code: CODE, v: '0', data: data(1) }, { code: CODE, v: 0 }, { code: CODE, v: 0, data: [] }, { code: CODE, v: 0, data: { quest: 1, people: {}, profiles: {} } }])
    assert.equal((await post(body)).status, 400, JSON.stringify(body))
  assert.equal((await call('DELETE', `?code=${CODE}`)).status, 405)
  assert.equal(redis.data.size, 0)
})

test('크기: 프로젝트는 900KB, 파일은 700KB까지', async () => {
  assert.equal((await post({ code: CODE, v: 0, data: data(1, { brief: 'x'.repeat(900 * 1024) }) })).status, 413)
  await post({ code: CODE, v: 0, data: data(1) })
  assert.equal((await call('PUT', `?code=${CODE}&file=t1-1`, new Uint8Array(700 * 1024 + 1))).status, 413)
  assert.equal((await call('PUT', `?code=${CODE}&file=t1-1`, new Uint8Array(700 * 1024))).status, 200)
})

test('파일: 올린 그대로 받고, 웹 페이지로 열리지 않으며, 나중에 바꿔치기할 수 없다', async () => {
  const bytes = new Uint8Array(2000).map((_, i) => i % 256)
  const put = (body: BodyInit, type = 'image/png') => call('PUT', `?code=${CODE}&file=t1-100`, body, { 'x-file-type': type })
  assert.equal((await put(bytes)).status, 404, '없는 방에는 올릴 수 없다')
  await post({ code: CODE, v: 0, data: data(1) })
  assert.equal((await put(bytes)).status, 200)
  assert.equal((await put('다른 내용', 'text/html')).status, 200)
  const r = await get(`?code=${CODE}&file=t1-100`)
  assert.deepEqual(new Uint8Array(await r.arrayBuffer()), bytes)
  assert.equal(r.headers.get('content-type'), 'application/octet-stream')
  assert.equal(r.headers.get('x-file-type'), 'image/png')
  assert.match(r.headers.get('content-disposition')!, /attachment/)
  assert.equal((await get(`?code=${CODE}&file=t1-999`)).status, 404)
  assert.equal((await get(`?code=${CODE}&file=../x`)).status, 400)
})

test('다른 사이트에서 보낸 것은 받지 않는다', async () => {
  await post({ code: CODE, v: 0, data: data(1) })
  for (const headers of [{ origin: 'https://evil.example.com' }, { origin: 'null' }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }]) {
    assert.equal((await get(`?code=${CODE}`, headers)).status, 403)
    assert.equal((await post({ code: CODE, v: 1, data: data(2) }, headers)).status, 403)
  }
  const r = await get(`?code=${CODE}`, { origin: HOST, 'sec-fetch-site': 'same-origin' })
  assert.equal(r.status, 200)
  assert.equal(r.headers.get('access-control-allow-origin'), null)
})

test('없는 코드를 계속 물으면 막고, 함께 쓰던 사람은 계속 쓴다', async () => {
  await post({ code: CODE, v: 0, data: data(1) })
  const guess = async (i: number) => (await get(`?code=ZZZZ${'23456789'[i % 8]}${'23456789'[(i >> 3) % 8]}`)).status
  const got = []
  for (let i = 0; i < 40; i++) got.push(await guess(i))
  assert.deepEqual([got[0], got.at(-1)], [404, 429])
  assert.equal((await get(`?code=${CODE}&v=1`)).status, 200)
  // 다른 곳에서 온 사람에게는 영향이 없다
  visitor++
  assert.equal(await guess(0), 404)
})

test('저장소에 문제가 있어도 열쇠나 저장소의 말을 내보내지 않는다', async () => {
  process.env.KV_REST_API_TOKEN = 'wrong-secret-token'
  for (const r of [await get(), await get(`?code=${CODE}`), await post({ code: CODE, v: 0, data: data(1) })]) {
    const text = await r.text()
    assert.equal(r.status, 503)
    assert.ok(!/secret|WRONGPASS|store\.example/.test(text), text)
    assert.equal(JSON.parse(text).ready, false)
  }
  globalThis.fetch = async () => { throw new Error('connect ECONNREFUSED store.example.com') }
  assert.equal((await get(`?code=${CODE}`)).status, 503)
})
