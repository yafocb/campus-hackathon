/**
 * 경로(/island, /island/<번호>, /team/<코드>)를 방으로 바꾸는 순수 로직.
 * cloudflare 런타임에 기대지 않아 단위 시험에서 그대로 부를 수 있다(index.ts는 여기에 기댄다).
 */
import { INVITE_RE } from '../../room-client/protocol.ts'
import { islandCap, maxIslands, teamCap, type Env } from './env.ts'
import type { Realm } from './origin.ts'

/*
 * 방 버전.
 *  - 방(DO)의 데이터·실행 위치는 "처음 만들어질 때"의 locationHint로만 정해지고 그 뒤에는 바꿀 수 없다.
 *  - 그래서 위치를 바꾸려면 "다른 이름의 새 방"이 만들어지게 해야 한다 → 방 이름에 버전(ROOM_VERSION)을 붙인다.
 *    위치를 옮기고 싶으면 ROOM_HINT(index.ts)를 바꾸고 ROOM_VERSION을 올리면, 그 버전의 방이 새 위치에서 처음 만들어진다.
 */
export const ROOM_VERSION = 'v2'

export interface Route {
  kind: 'island' | 'team'
  cap: number
  /** 섬 번호 (team이면 0) */
  index: number
  /** 팀 초대 코드 (island이면 빈 문자열) */
  code: string
}

export const parseRoute = (pathname: string, env: Env): Route | null => {
  const parts = pathname.split('/').filter(Boolean)

  if (parts[0] === 'island') {
    if (parts.length > 2) return null
    const index = parts.length === 2 ? Number(parts[1]) : 1
    if (!Number.isInteger(index) || index < 1 || index > maxIslands(env)) return null
    return { kind: 'island', cap: islandCap(env), index, code: '' }
  }

  if (parts[0] === 'team') {
    if (parts.length !== 2) return null
    const code = parts[1]
    if (!INVITE_RE.test(code)) return null
    return { kind: 'team', cap: teamCap(env), index: 0, code }
  }

  return null
}

/**
 * 방(DO)의 이름. 구역(realm)에 따라 다른 방이 되도록 이름을 나눈다.
 *  - 'prod'(실제 사이트): 지금까지 쓰던 이름 그대로 둔다 → 진짜 이용자의 방이 바뀌지 않는다.
 *  - 'test'(localhost·프리뷰): 이름에 'test-'를 붙여 아예 다른 방으로 보낸다 → 시험 화면이 섞이지 않는다.
 * 이름이 다르면 idFromName이 다른 DO를 가리키므로, 두 구역은 서로 보이지 않는다.
 */
export const roomName = (route: Route, realm: Realm): string => {
  const tag = realm === 'test' ? 'test-' : ''
  return route.kind === 'island'
    ? `island-${ROOM_VERSION}-${tag}${route.index}`
    : `team-${ROOM_VERSION}-${tag}${route.code}`
}
