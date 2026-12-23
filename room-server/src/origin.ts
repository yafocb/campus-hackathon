import type { Env } from './env.ts'

/**
 * 허용한 주소의 웹페이지에서만 연결을 받는다.
 *  - 설정값 ALLOWED_ORIGINS에 적힌 주소들
 *  - 설정값 PREVIEW_ORIGIN_RE에 맞는 Vercel 프리뷰 주소
 *  - localhost / 127.0.0.1 / [::1] (포트는 가리지 않는다)
 * IP당 접속 수는 제한하지 않는다 (같은 학교 와이파이에서 여럿이 들어오는 것이 기본).
 */
export const originAllowed = (origin: string | null, env: Env): boolean => {
  if (!origin) return false // 브라우저는 WebSocket에 Origin을 항상 붙인다. 없으면 막는다
  let host: string
  let protocol: string
  try {
    const u = new URL(origin)
    host = u.hostname
    protocol = u.protocol
  } catch {
    return false
  }

  if ((protocol === 'http:' || protocol === 'https:') && (host === 'localhost' || host === '127.0.0.1' || host === '::1')) {
    return true
  }

  const list = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
  if (list.includes(origin)) return true

  if (env.PREVIEW_ORIGIN_RE) {
    try {
      if (new RegExp(env.PREVIEW_ORIGIN_RE).test(origin)) return true
    } catch {
      // 정규식이 잘못되면 프리뷰는 허용하지 않는다
    }
  }
  return false
}
