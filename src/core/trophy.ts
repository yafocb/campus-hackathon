/**
 * 모듈형 픽셀 트로피: 파츠 5부위를 무작위로 조합한다.
 * 규칙은 design-reference/modular-pixel-trophy의 catalog.json(v1.0.0)과 trophy.js에서 옮겼다.
 * 여기에는 그림이 없다. 순수 계산만 있어 테스트하기 쉽다. 그림은 ui/trophyArt.ts가 그린다.
 */

/** 뽑을 때 쓴 카탈로그 버전. 나중에 파츠가 바뀌면 올린다 */
export const TROPHY_CATALOG_VERSION = '1.0.0'

/** 부위마다 8종이 있고, 균등하게 하나를 고른다 */
export const TROPHY_VARIANTS = 8

/**
 * 저장하는 parts 배열의 순서(= 카탈로그 slots 순서). 스프라이트 시트의 줄 순서와도 같다.
 * 그리는 순서는 이것이 아니라 layer 오름차순이다 (아래 drawOrder).
 */
export const TROPHY_SLOTS = ['base', 'cup', 'handles', 'badge', 'top'] as const
export type TrophySlot = (typeof TROPHY_SLOTS)[number]

interface SlotInfo {
  /** 겹쳐 그리는 순서. 작을수록 먼저(뒤에) 그린다 */
  layer: number
  /** 8종의 이름. 대체 텍스트에 쓴다. 파츠 id의 번호(01~08)가 이 순서다 */
  names: string[]
}

/** 부위별 정보. names와 layer는 catalog.json에서 그대로 옮겼다 */
const SLOT_INFO: Record<TrophySlot, SlotInfo> = {
  base: { layer: 10, names: ['흑단명패', '고전전집', '비취신전', '전력코어', '자수정방석', '보물상자', '빙하', '증기기관'] },
  cup: { layer: 30, names: ['순금', '사파이어', '홍련', '백진주', '녹옥', '자련', '흑요석', '파도'] },
  handles: { layer: 20, names: ['소용돌이', '천사날개', '월계수', '황동관', '청룡', '리본', '불꽃', '초승달'] },
  badge: { layer: 40, names: ['하트', '방패', '에메랄드', '톱니', '자주꽃', '번개', '고양이', '딸기'] },
  top: { layer: 50, names: ['왕관', '별', '고리행성', '수정탑', '펼친책', '학사모', '태양', '새싹'] },
}

/** 파츠 하나를 가리키는 자리 정보 */
export interface TrophyPart {
  id: string
  slot: TrophySlot
  /** 부위 안에서 몇 번째(0~7)인지 */
  index: number
  /** 스프라이트 시트에서의 칸: 줄(부위) × 열(번째) */
  row: number
  col: number
  layer: number
  name: string
}

/** index(0~7) → 파츠 id. 예: base, 2 → "base-03" */
export const partId = (slot: TrophySlot, index: number): string => `${slot}-${String(index + 1).padStart(2, '0')}`

/** 파츠 id가 그 부위의 올바른 것인지 (slot-01 ~ slot-08) */
export const isValidPart = (id: unknown, slot: TrophySlot): id is string => {
  if (typeof id !== 'string') return false
  for (let i = 0; i < TROPHY_VARIANTS; i++) if (partId(slot, i) === id) return true
  return false
}

/** 파츠 id를 자리 정보로 푼다. 틀리면 null */
export const partInfo = (id: string): TrophyPart | null => {
  const row = TROPHY_SLOTS.findIndex((slot) => isValidPart(id, slot))
  if (row < 0) return null
  const slot = TROPHY_SLOTS[row]
  const index = Number(id.slice(slot.length + 1)) - 1
  return { id, slot, index, row, col: index, layer: SLOT_INFO[slot].layer, name: SLOT_INFO[slot].names[index] }
}

/** 파츠 이름. 틀린 id면 빈 글자 */
export const partName = (id: string): string => partInfo(id)?.name ?? ''

/**
 * 무작위 바이트로 조합을 뽑는다. 부위마다 바이트 하나를 8로 나눈 나머지로 고른다.
 * 256은 8의 배수라 나머지가 치우치지 않는다. bytes는 부위 수(5) 이상이어야 한다.
 * 무작위 값을 밖에서 넣어 테스트할 수 있게 순수 함수로 둔다.
 */
export const rollParts = (bytes: ArrayLike<number>): string[] => {
  if (bytes.length < TROPHY_SLOTS.length) throw new Error('무작위 바이트가 부족합니다')
  return TROPHY_SLOTS.map((slot, i) => partId(slot, bytes[i] % TROPHY_VARIANTS))
}

/** 이 브라우저에서 바로 뽑는다. 테스트 밖에서 쓴다 */
export const freshParts = (): string[] => rollParts(crypto.getRandomValues(new Uint8Array(TROPHY_SLOTS.length)))

/**
 * 저장된 parts를 손본다. 없거나(예전 데이터) 부위가 빠졌거나 id가 틀린 자리만 다시 뽑는다.
 * 멀쩡한 자리는 그대로 둔다. bytes는 부위 순서대로 쓸 무작위 바이트(부위 수 이상).
 * changed는 하나라도 고쳤는지 — 고쳤으면 다시 저장하라는 뜻이다.
 */
export const fixParts = (parts: readonly unknown[] | undefined, bytes: ArrayLike<number>): { parts: string[]; changed: boolean } => {
  if (bytes.length < TROPHY_SLOTS.length) throw new Error('무작위 바이트가 부족합니다')
  let changed = !Array.isArray(parts) || parts.length !== TROPHY_SLOTS.length
  const fixed = TROPHY_SLOTS.map((slot, i) => {
    const cur = parts?.[i]
    if (isValidPart(cur, slot)) return cur
    changed = true
    return partId(slot, bytes[i] % TROPHY_VARIANTS)
  })
  return { parts: fixed, changed }
}

/**
 * 그리는 순서(layer 오름차순)대로 늘어놓은 파츠 자리들.
 * 받침대 → 손잡이 → 컵 → 문장 → 꼭대기. 틀린 id는 건너뛴다.
 */
export const drawOrder = (parts: readonly string[]): TrophyPart[] =>
  parts
    .map(partInfo)
    .filter((p): p is TrophyPart => p !== null)
    .sort((a, b) => a.layer - b.layer)
