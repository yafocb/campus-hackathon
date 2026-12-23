/**
 * Worker 입구. 연결을 검사하고 장소에 맞는 Durable Object(방)로 넘긴다.
 *
 * 장소:
 *  - /island          → 1번 섬 (기본). 가득 차면 방이 "다음 섬으로" 알리고, 앱이 /island/2 로 다시 붙는다.
 *  - /island/<번호>   → 그 번호의 섬
 *  - /team/<초대코드> → 팀 작업실 (main이 만드는 6자리 코드)
 *
 * 잘못된 요청(허용하지 않은 주소, 업그레이드 아님, 없는 경로)은 Durable Object로 넘기기 전에 여기서 막는다.
 * Durable Object로 넘어간 요청은 잘못됐어도 요금이 매겨지기 때문이다.
 */
import { INVITE_RE } from '../../room-client/protocol.ts'
import { islandCap, maxIslands, teamCap, type Env } from './env.ts'
import { originAllowed } from './origin.ts'

export { Room } from './room.ts'

/*
 * 방 위치와 버전.
 *  - 방(DO)의 데이터·실행 위치는 "처음 만들어질 때"의 locationHint로만 정해지고 그 뒤에는 바꿀 수 없다.
 *  - 그래서 위치를 바꾸려면 "다른 이름의 새 방"이 만들어지게 해야 한다 → 방 이름에 버전(ROOM_VERSION)을 붙인다.
 *    위치를 옮기고 싶으면 ROOM_HINT를 바꾸고 ROOM_VERSION을 올리면, 그 버전의 방이 새 위치에서 처음 만들어진다.
 *  - 어떤 위치가 빠른지는 README의 측정 결과를 따른다(접속하는 곳에 따라 다르다).
 */
const ROOM_VERSION = 'v2'
const ROOM_HINT: DurableObjectLocationHint = 'wnam'

interface Route {
  name: string
  kind: 'island' | 'team'
  cap: number
  /** 섬 번호 (team이면 0) */
  index: number
}

const parseRoute = (pathname: string, env: Env): Route | null => {
  const parts = pathname.split('/').filter(Boolean)

  if (parts[0] === 'island') {
    if (parts.length > 2) return null
    const index = parts.length === 2 ? Number(parts[1]) : 1
    if (!Number.isInteger(index) || index < 1 || index > maxIslands(env)) return null
    return { name: `island-${ROOM_VERSION}-${index}`, kind: 'island', cap: islandCap(env), index }
  }

  if (parts[0] === 'team') {
    if (parts.length !== 2) return null
    const code = parts[1]
    if (!INVITE_RE.test(code)) return null
    return { name: `team-${ROOM_VERSION}-${code}`, kind: 'team', cap: teamCap(env), index: 0 }
  }

  return null
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const upgrade = request.headers.get('Upgrade')?.toLowerCase() === 'websocket'

    // 상태 확인용 (업그레이드가 아닌 평범한 GET). 개인정보를 담지 않는다
    if (!upgrade && request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return new Response('mogak room-server ok', { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } })
    }

    if (!originAllowed(request.headers.get('Origin'), env)) {
      return new Response('forbidden origin', { status: 403 })
    }
    if (!upgrade) {
      return new Response('expected websocket upgrade', { status: 426 })
    }

    const route = parseRoute(url.pathname, env)
    if (!route) return new Response('unknown room', { status: 404 })

    // 방(DO)에 장소 정보를 헤더로 알린다
    const headers = new Headers(request.headers)
    headers.set('x-room-kind', route.kind)
    headers.set('x-room-cap', String(route.cap))
    headers.set('x-room-index', String(route.index))
    headers.set('x-room-max-islands', String(maxIslands(env)))

    const id = env.ROOM.idFromName(route.name)
    // 데이터·실행 위치 힌트. 방이 "처음 만들어질 때"만 반영된다(ROOM_VERSION 설명 참고).
    // 보장이 아니라 최선의 힌트다. 한국만 콕 집는 jurisdiction은 없다(eu/us/fedramp뿐).
    const stub = env.ROOM.get(id, { locationHint: ROOM_HINT })
    return stub.fetch(new Request(url.toString(), { method: request.method, headers }))
  },
}
