import type { WorldId } from '../core/worlds'

/**
 * 조교 그림 카탈로그(catalog.json v2)의 타입과 읽기.
 * 창을 처음 열 때 한 번 받아 온다 (첫 화면을 무겁게 하지 않으려고 지연 로딩).
 * 여기는 순수 모듈이라 그림 자체는 taAvatar가 그린다.
 */

export type TaState = 'idle' | 'greet' | 'thinking' | 'speaking' | 'success' | 'error'

export interface Frame {
  rect: [number, number, number, number]
  durationMs: number
}

export interface Anim {
  file: string
  loop: boolean
  onEnd: 'idle' | 'repeat'
  reducedMotionFrame: number
  frames: Frame[]
}

export interface Character {
  id: string
  theme: string
  prop: string
  /** 정지 그림 */
  file: string
  original: string
  frame: [number, number, number, number]
  animations: Record<TaState, Anim>
}

export interface Catalog {
  version: number
  atlas: string
  format: string
  frameSize: [number, number]
  anchorPx: [number, number]
  characters: Character[]
}

/** 장소(세계관)마다 다른 조교와 첫 안내 (명세 3절) */
export const TA_BY_WORLD: Record<WorldId, { charId: string; greet: string }> = {
  fantasy: { charId: 'ta-fantasy', greet: '기록에서 조건을 찾아볼까요?' },
  modern: { charId: 'ta-modern', greet: '오늘 할 일을 같이 볼까요?' },
  steam: { charId: 'ta-steam', greet: '제출 전 점검을 시작할까요?' },
  cyber: { charId: 'ta-cyber', greet: '근거가 있는 문장을 찾아볼까요?' },
  sf: { charId: 'ta-sf', greet: '다음 작업을 확인할까요?' },
  cafe: { charId: 'ta-cafe', greet: '궁금한 점을 편하게 물어보세요.' },
}

export const TA_BASE = '/ai-ta'

/** 카탈로그를 한 번만 받아 온다 */
let pending: Promise<Catalog | null> | null = null
export const loadCatalog = (base = TA_BASE): Promise<Catalog | null> => {
  pending ??= fetch(`${base}/catalog.json`)
    .then((r) => (r.ok ? (r.json() as Promise<Catalog>) : null))
    .catch(() => null)
  return pending
}

export const charFor = (catalog: Catalog, world: WorldId): Character | undefined =>
  catalog.characters.find((c) => c.id === TA_BY_WORLD[world].charId)

/** 카탈로그 주소 기준으로 시트 파일의 전체 주소를 만든다 */
export const sheetUrl = (base: string, file: string): string => `${base}/${file}`
