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
export const teamCap = (env: Env): number => num(env.TEAM_CAP, 7)
export const maxIslands = (env: Env): number => num(env.MAX_ISLANDS, 50)
