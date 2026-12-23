import type { Env } from './env.ts'

/**
 * 연결이 온 웹페이지 주소를 보고 어느 "구역(realm)"에 넣을지 정한다.
 *  - 'prod' : 실제 사이트(설정값 ALLOWED_ORIGINS에 적힌 주소들). 진짜 이용자가 쓰는 방.
 *  - 'test' : localhost / 127.0.0.1 / [::1] (포트 가리지 않음), 그리고 Vercel 프리뷰 주소.
 *             이 컴퓨터에서 작업자들이 시험하는 화면이 진짜 이용자에게 섞이지 않도록 따로 둔다.
 *  - null   : 허용하지 않은 주소. 연결을 막는다.
 * IP당 접속 수는 제한하지 않는다 (같은 학교 와이파이에서 여럿이 들어오는 것이 기본).
 */
export type Realm = 'prod' | 'test'

export const realmOf = (origin: string | null, env: Env): Realm | null => {
  if (!origin) return null // 브라우저는 WebSocket에 Origin을 항상 붙인다. 없으면 막는다
  let host: string
  let protocol: string
  try {
    const u = new URL(origin)
    host = u.hostname
    protocol = u.protocol
  } catch {
    return null
  }

  // 실제 사이트: 진짜 이용자가 쓰는 방에 들어가는 것은 이 주소들뿐이다.
  const list = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
  if (list.includes(origin)) return 'prod'

  // localhost (포트 가리지 않음): 작업자 시험 페이지 → 시험용 방.
  // URL.hostname은 IPv6를 대괄호째 준다([::1])
  if ((protocol === 'http:' || protocol === 'https:') && (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]')) {
    return 'test'
  }

  // Vercel 프리뷰 배포 주소 → 시험용 방
  if (env.PREVIEW_ORIGIN_RE) {
    try {
      if (new RegExp(env.PREVIEW_ORIGIN_RE).test(origin)) return 'test'
    } catch {
      // 정규식이 잘못되면 프리뷰는 허용하지 않는다
    }
  }
  return null
}

/** 연결을 받아도 되는 주소인지 (구역이 정해지면 받는다) */
export const originAllowed = (origin: string | null, env: Env): boolean => realmOf(origin, env) !== null
