/** Upstash Redis REST를 흉내 낸 작은 저장소. api/room.js가 쓰는 명령만 안다. 시험에서만 쓴다 */
export const fakeRedis = () => {
  const data = new Map<string, unknown>()
  const ttl = new Map<string, number>()
  const hash = (key: string) => {
    if (!data.has(key)) data.set(key, new Map<string, string>())
    return data.get(key) as Map<string, string>
  }
  const run = ([name, ...a]: string[]): unknown => {
    switch (name) {
      case 'PING': return 'PONG'
      case 'GET': return data.get(a[0]) ?? null
      case 'EXISTS': return Number(data.has(a[0]))
      case 'HGET': return data.has(a[0]) ? (hash(a[0]).get(a[1]) ?? null) : null
      case 'HMGET': return a.slice(1).map((f) => (data.has(a[0]) ? (hash(a[0]).get(f) ?? null) : null))
      case 'INCR': return data.set(a[0], Number(data.get(a[0]) ?? 0) + 1).get(a[0])
      case 'EXPIRE': return ttl.set(a[0], Number(a[1])) && 1
      case 'SET': {
        const [key, value, , seconds, only] = a
        if (only === 'NX' && data.has(key)) return null
        data.set(key, value)
        ttl.set(key, Number(seconds))
        return 'OK'
      }
      // 판이 맞을 때만 쓰는 스크립트 하나뿐이다: EVAL 스크립트 1 key v data ttl
      case 'EVAL': {
        const [, , key, v, body, seconds] = a
        const now = data.has(key) ? Number(hash(key).get('v')) : 0
        if (now !== Number(v)) return [now, data.has(key) ? hash(key).get('data') : '']
        hash(key).set('v', String(now + 1)).set('data', body)
        ttl.set(key, Number(seconds))
        return [now + 1]
      }
      default: throw new Error(`모르는 명령: ${name}`)
    }
  }
  /** fetch 자리에 끼워 쓴다 */
  const fetch = async (_url: unknown, init?: RequestInit): Promise<Response> => {
    const token = new Headers(init?.headers).get('authorization')
    if (token !== 'Bearer fake') return Response.json({ error: 'WRONGPASS invalid token fake-secret' }, { status: 401 })
    return Response.json({ result: run(JSON.parse(String(init?.body))) })
  }
  return { data, ttl, run, fetch }
}
