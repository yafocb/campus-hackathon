import type { Placed } from './room'
import type { WorldId } from './worlds'

/**
 * 경험치 · 레벨 · 해금 · 트로피 규칙.
 * 확인까지 끝난 작업의 부담 점수만 경험치가 된다. 체크만 하거나 작업을 잘게 쪼개서는 오르지 않는다.
 * 레벨로 열리는 것은 캐릭터와 개인 공간뿐이다. 프로젝트 관리 기능은 누구나 처음부터 다 쓴다.
 */
export const XP_PER_POINT = 10
/** 트로피를 받을 만큼 일한 사람에게 주는 완주 보너스 */
export const FINISH_BONUS = 50
/** 누적 경험치가 이 값에 닿으면 다음 레벨. 4인 과제 하나를 끝내면 150 안팎이 쌓인다 */
export const LEVELS = [0, 30, 100, 220, 400, 650, 980, 1400, 1920, 2550]

export const levelOf = (xp: number): { level: number; next: number | null; ratio: number } => {
  const level = Math.max(1, LEVELS.filter((need) => xp >= need).length)
  const from = LEVELS[level - 1]
  const next = LEVELS[level] ?? null
  return { level, next, ratio: next === null ? 1 : (xp - from) / (next - from) }
}

/* ---------------- 해금 ---------------- */

/** 캐릭터를 꾸미는 자리. 자리마다 하나씩 쓴다. color는 발밑 고리 색, badge는 이름표 장식 */
export type Slot = 'suit' | 'color' | 'badge'

export interface Item {
  id: string
  /** power는 3D 공간에서 쓰는 기능, furniture는 내 방에 놓는 물건 */
  kind: Slot | 'power' | 'furniture'
  name: string
  level: number
  /** 레벨 대신 트로피 개수로 열리는 물건 */
  trophies?: number
}

/** 해금표. 순서와 레벨은 여기서만 바꾸면 된다 */
export const ITEMS: Item[] = [
  { id: 'varsity', kind: 'suit', name: '야구 점퍼', level: 1 },
  { id: 'mechanic', kind: 'suit', name: '멜빵 작업복', level: 1 },
  { id: 'hoodie', kind: 'suit', name: '토끼 후드', level: 1 },
  { id: 'pilot', kind: 'suit', name: '비행사 코트', level: 1 },
  { id: 'elf', kind: 'suit', name: '숲지기 망토', level: 2 },
  { id: 'witch', kind: 'suit', name: '마법사 로브', level: 3 },
  { id: 'neon', kind: 'suit', name: '네온 재킷', level: 5 },
  { id: 'cat', kind: 'suit', name: '고양이 우비', level: 6 },
  { id: 'astro', kind: 'suit', name: '우주복', level: 7 },
  { id: 'cyborg', kind: 'suit', name: '로봇 팔', level: 9 },
  { id: 'sky', kind: 'color', name: '하늘색', level: 1 },
  { id: 'peach', kind: 'color', name: '살구색', level: 1 },
  { id: 'desk', kind: 'furniture', name: '책상', level: 1 },
  { id: 'plant', kind: 'furniture', name: '화분', level: 1 },
  { id: 'emote', kind: 'power', name: '감정 표현', level: 2 },
  { id: 'chair', kind: 'furniture', name: '의자', level: 2 },
  { id: 'run', kind: 'power', name: '달리기', level: 3 },
  { id: 'shelf', kind: 'furniture', name: '책장', level: 3 },
  { id: 'violet', kind: 'color', name: '보라색', level: 4 },
  { id: 'bigroom', kind: 'power', name: '넓은 방', level: 4 },
  { id: 'sofa', kind: 'furniture', name: '소파', level: 4 },
  { id: 'visit', kind: 'power', name: '팀원 방 구경', level: 5 },
  { id: 'tank', kind: 'furniture', name: '어항', level: 5 },
  { id: 'star', kind: 'badge', name: '⭐ 별', level: 6 },
  { id: 'arcade', kind: 'furniture', name: '게임기', level: 6 },
  { id: 'lamp', kind: 'furniture', name: '스탠드 조명', level: 7 },
  { id: 'gold', kind: 'color', name: '금색', level: 8 },
  { id: 'piano', kind: 'furniture', name: '피아노', level: 8 },
  { id: 'gradcap', kind: 'badge', name: '🎓 학사모', level: 9 },
  { id: 'crown', kind: 'badge', name: '👑 왕관', level: 10 },
  { id: 'stand', kind: 'furniture', name: '트로피 받침대', level: 1, trophies: 1 },
  { id: 'carpet', kind: 'furniture', name: '레드카펫', level: 1, trophies: 3 },
]

/** 캐릭터 정면 그림(assets/portraits.webp)에 놓인 순서 */
export const SUITS = ['elf', 'varsity', 'mechanic', 'witch', 'hoodie', 'pilot', 'neon', 'cat', 'astro', 'cyborg']
/** 옷을 고르지 않은 팀원이 차례로 입는 옷. 모두 레벨 1에 열려 있다 */
export const BASE_SUITS = ['varsity', 'mechanic', 'hoodie', 'pilot']

export const itemById = (id: string) => ITEMS.find((i) => i.id === id)

export const isOpen = (item: Item, level: number, trophies: number): boolean =>
  level >= item.level && trophies >= (item.trophies ?? 0)

/** 잠긴 이유 */
export const lockText = (item: Item): string => (item.trophies ? `트로피 ${item.trophies}개` : `레벨 ${item.level}`)

/** from 레벨에서 to 레벨로 오르며 새로 열린 것 */
export const openedBetween = (from: number, to: number): Item[] =>
  ITEMS.filter((i) => !i.trophies && i.level > from && i.level <= to)

/* ---------------- 트로피 ---------------- */

export interface Trophy {
  id: string
  /** 트로피에 새길 짧은 제목 */
  title: string
  project: string
  at: number
  /** 무작위로 뽑은 파츠 id 5개(카탈로그 slots 순서). core/trophy.ts가 다룬다 */
  parts?: string[]
  /** parts를 뽑을 때의 카탈로그 버전 */
  cat?: string
  /** 획득 장면을 이미 보여 줬는지 (내 트로피에만 쓴다) */
  revealed?: boolean
}

/** 혼자 만든 연습용 프로젝트나 무임승차로는 받을 수 없게 하는 조건 */
export const TROPHY = { people: 3, tasks: 5, share: 0.5 }
export const TITLE_MAX = 16

export const trophyChecks = (p: {
  people: number
  tasks: number
  progress: number
  /** 시작할 때 맡은 점수와 실제로 끝낸 점수 */
  assigned: number
  finished: number
}): { text: string; ok: boolean }[] => [
  { text: `팀원 ${TROPHY.people}명 이상`, ok: p.people >= TROPHY.people },
  { text: `작업 ${TROPHY.tasks}개 이상`, ok: p.tasks >= TROPHY.tasks },
  { text: '모든 작업이 확인까지 끝남', ok: p.progress > 1 - 1e-9 },
  { text: `내 몫의 ${TROPHY.share * 100}% 이상을 직접 끝냄`, ok: p.finished > 0 && p.finished >= p.assigned * TROPHY.share },
]

/* ---------------- 사람마다 하나씩 쌓이는 기록 ---------------- */

export interface Profile {
  /** 끝난 프로젝트에서 쌓은 경험치. 진행 중인 프로젝트의 몫은 따로 더한다 */
  xp: number
  /** 그중 어느 프로젝트에서 얼마를 받았는지. 여러 기기의 기록을 합칠 때 같은 프로젝트를 두 번 세지 않게 한다 */
  earned?: Record<string, number>
  wear: Partial<Record<Slot, string>>
  /** 카탈로그 파츠로 부위별로 꾸민 차림(파츠 id 목록). 없으면 wear.suit 옷 그대로다 (core/doll.ts) */
  doll?: string[]
  trophies: Trophy[]
  room: Placed[]
  /** 내 방의 세계관 */
  world?: WorldId
  /** 레벨업 소식을 확인한 레벨 */
  seen: number
}

export const newProfile = (): Profile => ({ xp: 0, wear: {}, trophies: [], room: [], seen: 1 })
