/** Worker/Durable Object가 받는 설정값. wrangler.jsonc의 vars와 binding에서 온다 */
export interface Env {
  ROOM: DurableObjectNamespace
  /** 연결을 받을 웹페이지 주소 (쉼표로 구분) */
  ALLOWED_ORIGINS: string
  /** Vercel 프리뷰 주소 형태 (정규식 문자열) */
  PREVIEW_ORIGIN_RE: string
  /** 섬 하나 정원 */
  ISLAND_CAP: string
  /** 팀 작업실 정원 */
  TEAM_CAP: string
  /** 섬 번호 상한 */
  MAX_ISLANDS: string
}

const num = (s: string | undefined, fallback: number): number => {
  const n = Number(s)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback
}

export const islandCap = (env: Env): number => num(env.ISLAND_CAP, 30)
// 책상은 7개지만, 한 사람이 PC와 휴대폰을 같이 켜면 연결이 둘이다(화면에는 한 명으로 묶여 보인다).
// 7명이 모두 두 기기로 들어와도 막히지 않게 연결 정원은 넉넉히 둔다.
export const teamCap = (env: Env): number => num(env.TEAM_CAP, 20)
export const maxIslands = (env: Env): number => num(env.MAX_ISLANDS, 50)
