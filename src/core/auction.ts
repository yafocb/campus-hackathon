import type { RoleKey } from '../state/types'
import type { Person } from './types'

/** 가산점은 1.0배에서 0.1씩 올라가고 1.3배에서 멈춘다 */
export const STEP = 0.1
export const CAP = 1.3

export interface Auction {
  taskId: string
  mult: number
  winner?: string
  /** hand: 손들어서, draw: 추첨으로 */
  by?: 'hand' | 'draw'
}

/** 팀원 id → 거부권을 쓴 작업 id. 한 사람이 1장만 쓸 수 있다 */
export type Vetoes = Record<string, string>

/** 거부권이 2장 이상 몰린 작업이 기피 업무다 */
export const findDreaded = (vetoes: Vetoes): string[] => {
  const count = new Map<string, number>()
  for (const id of Object.values(vetoes)) if (id) count.set(id, (count.get(id) ?? 0) + 1)
  return [...count].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([id]) => id)
}

export const openAuction = (taskId: string): Auction => ({ taskId, mult: 1 })

export const raise = (a: Auction): Auction => ({
  ...a,
  mult: Math.min(CAP, Math.round((a.mult + STEP) * 10) / 10),
})

export const takeByHand = (a: Auction, personId: string): Auction => ({ ...a, winner: personId, by: 'hand' })

/** 추첨 대상: 거부권을 안 쓴 사람. 모두가 거부했으면 전원 */
export const drawPool = (taskId: string, people: Person[], vetoes: Vetoes): Person[] => {
  const free = people.filter((p) => vetoes[p.id] !== taskId)
  return free.length ? free : people
}

export const drawLots = (a: Auction, pool: Person[], random: () => number = Math.random): Auction => ({
  ...a,
  winner: pool[Math.floor(random() * pool.length)].id,
  by: 'draw',
})

/** 혼자 시험할 때 쓰는 가상 팀원의 손드는 시점. 하고 싶을수록 일찍 손든다 */
const priceOf = (p: Person, role: RoleKey) => 1 + Math.min(3, Math.max(0, 5 - p.taste[role])) * STEP

/** 지금 가산점이면 손들 가상 팀원. 잘하는 사람이 앞에 온다 */
export const handsAt = (a: Auction, role: RoleKey, people: Person[], vetoes: Vetoes): Person[] =>
  people
    .filter((p) => vetoes[p.id] !== a.taskId && priceOf(p, role) <= a.mult + 1e-9)
    .sort((x, y) => y.skill[role] - x.skill[role])

/** 가상 팀원끼리 끝까지 진행한다 */
export const autoPlay = (
  a: Auction,
  role: RoleKey,
  people: Person[],
  vetoes: Vetoes,
  random: () => number = Math.random,
): Auction => {
  for (let now = a; ; now = raise(now)) {
    const hands = handsAt(now, role, people, vetoes)
    if (hands.length) return takeByHand(now, hands[0].id)
    if (now.mult >= CAP - 1e-9) return drawLots(now, drawPool(a.taskId, people, vetoes), random)
  }
}
