import type { Member, RoleKey } from '../state/types'
import type { Plan } from './plan'
import type { PlanTask } from './types'

/**
 * 역할 고르기 게임(운명의 카드 · 운명의 룰렛 · 별빛 타로)의 규칙.
 * 팀원이 포크에 만들어 둔 것을 그대로 옮긴 순수 계산이다 (화면은 ui/miniPlay.ts).
 * 추첨 함수의 호출 순서를 원본과 똑같이 두어서, 같은 난수열이면 같은 결과가 나온다.
 */

export type MiniType = 'card' | 'wheel' | 'tarot'

export const MINI_GAMES: Record<MiniType, { name: string; hint: string }> = {
  card: { name: '운명의 카드', hint: '높은 카드부터 역할을 고르고 조커는 역할을 교환해요.' },
  tarot: { name: '별빛 타로', hint: '한 장을 뽑아 역할을 확인하세요.' },
  wheel: { name: '운명의 룰렛', hint: '룰렛을 돌려 남은 업무 중 하나를 뽑으세요.' },
}

/** 룰렛과 타로가 뽑는 역할 이름. 원본과 같게 짧게 쓴다 */
const ROLE_SHORT: Record<RoleKey, string> = {
  planning: '기획', design: '디자인', frontend: '프론트', backend: '백엔드', deck: '문서', present: '발표', pm: '일정 관리',
}

/* ---------------- 난수 ---------------- */

/** 0 이상 n 미만의 고른 난수. 모듈로 치우침을 버려서 완전히 고르다 */
export const miniRand = (n: number): number => {
  if (!Number.isInteger(n) || n < 1) throw new Error('잘못된 추첨 범위')
  const limit = 4294967296 - (4294967296 % n)
  const a = new Uint32Array(1)
  do {
    globalThis.crypto.getRandomValues(a)
  } while (a[0] >= limit)
  return a[0] % n
}

export const miniShuffle = <T>(arr: readonly T[]): T[] => {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = miniRand(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/* ---------------- 상태 ---------------- */

export interface Bundle {
  /** 이 묶음에 든 작업 id */
  tasks: string[]
  hours: number
}

export interface MiniPick {
  member: string
  bundle: number
}

export interface FateDraw {
  /** 고른 카드의 자리 */
  i: number
  member: string
  /** 카드 값 0~12 (A~K), 13은 조커 */
  rank: number
}

export type FatePhase = 'deal' | 'pick' | 'lift' | 'show' | 'roles' | 'swap' | 'end'

export interface FateState {
  deck: number[]
  order: string[]
  draws: FateDraw[]
  phase: FatePhase
  selected: number | null
  /** 카드 값 순서대로 세운 역할 선택 차례 */
  queue?: string[]
  /** 조커로 역할을 바꾼 상대 */
  swapped?: string
}

export interface MiniGame {
  type: MiniType
  /** 할 일이 바뀌면 추첨을 다시 하기 위한 표시. 사람 id는 넣지 않아서 자리 교체에도 그대로다 */
  taskKey: string
  /** 차례 순서(팀원 id). 게임에 적어 두어 모든 기기에서 같고, 자리 교체는 renameIn이 함께 바꾼다 */
  order: string[]
  bundles: Bundle[]
  turn: number
  picks: MiniPick[]
  done: boolean
  /** 운명의 카드 전용 상태 */
  fate?: FateState
}

/**
 * 할 일이 그대로인지 보는 표시. 작업 id·시간·분야만 쓰고 사람 id나 작업 이름은 넣지 않는다.
 * 사람 id를 넣으면 초대 코드로 들어온 사람이 자리에 앉을 때(id가 바뀔 때) 추첨이 사라지고,
 * 작업 이름(따옴표가 들어갈 수 있음)을 넣으면 다른 기기로 보낼 때 걸러져 어긋난다.
 */
export const taskKeyOf = (tasks: PlanTask[]): string =>
  tasks.map((t) => `${t.id}:${t.hours}:${t.role}`).sort().join('|')

export const makeMini = (tasks: PlanTask[], members: Member[], type: MiniType): MiniGame => {
  if (!tasks.length || !members.length) throw new Error('할 일과 팀원이 필요해요.')
  const bundles: Bundle[] = members.map(() => ({ tasks: [], hours: 0 }))
  const kind: MiniType = type === 'wheel' || type === 'tarot' || type === 'card' ? type : 'card'
  const celestial = kind === 'wheel' || kind === 'tarot'
  const ordered = miniShuffle(tasks).sort((a, b) => b.hours - a.hours)
  if (celestial) {
    // 룰렛·타로는 묶음마다 다른 역할이 먼저 들어가게 분야가 처음 나온 작업을 앞으로 모은다
    const seen = new Set<string>()
    const deferred: PlanTask[] = []
    const first: PlanTask[] = []
    for (const t of ordered) {
      const label = t.role || t.title
      ;(seen.has(label) ? deferred : first).push(t)
      seen.add(label)
    }
    ordered.splice(0, ordered.length, ...first, ...deferred)
  }
  for (const t of ordered) {
    const free = bundles.filter((b) => !b.tasks.length)
    const pool = celestial && free.length ? free : bundles
    const min = Math.min(...pool.map((b) => b.hours))
    const opts = pool.filter((b) => b.hours === min)
    const b = opts[miniRand(opts.length)]
    b.tasks.push(t.id)
    b.hours += t.hours
  }
  return { type: kind, taskKey: taskKeyOf(tasks), order: members.map((m) => m.id), bundles: miniShuffle(bundles), turn: 0, picks: [], done: false }
}

/** 룰렛·타로에서 한 사람이 한 묶음을 뽑는다. 한 묶음은 한 사람만, 한 사람은 한 묶음만 */
export const miniPick = (g: MiniGame, member: string, idx: number): boolean => {
  if (g.done || g.picks.some((p) => p.member === member || p.bundle === idx) || !g.bundles[idx]) return false
  g.picks.push({ member, bundle: idx })
  g.turn = g.picks.length
  g.done = g.turn === g.bundles.length
  return true
}

/* ---------------- 운명의 카드 ---------------- */

export const fateStart = (g: MiniGame, members: Member[]): void => {
  g.fate = {
    deck: miniShuffle(Array.from({ length: 14 }, (_, i) => i)),
    order: miniShuffle(members.map((m) => m.id)),
    draws: [],
    phase: 'deal',
    selected: null,
  }
}

export const fateChoose = (g: MiniGame, i: number): boolean => {
  const f = g.fate
  if (!f || f.phase !== 'pick' || !Number.isInteger(i) || i < 0 || i >= 14 || f.draws.some((d) => d.i === i)) return false
  f.selected = i
  f.phase = 'lift'
  return true
}

export const fateReveal = (g: MiniGame): boolean => {
  const f = g.fate
  if (!f || f.phase !== 'lift' || f.selected === null) return false
  f.draws.push({ i: f.selected, member: f.order[f.draws.length], rank: f.deck[f.selected] })
  f.phase = 'show'
  return true
}

/** 마지막 한 사람은 남은 묶음을 그대로 받는다. 조커가 나왔으면 교환 단계로 */
export const fateLast = (g: MiniGame): void => {
  const f = g.fate
  if (!f || !f.queue || g.picks.length !== f.queue.length - 1) return
  const member = f.queue.at(-1)!
  const bundle = g.bundles.findIndex((_, i) => !g.picks.some((p) => p.bundle === i))
  g.picks.push({ member, bundle })
  g.turn = g.picks.length
  f.phase = f.draws.some((d) => d.rank === 13) && f.queue.length > 1 ? 'swap' : 'end'
  g.done = f.phase === 'end'
}

export const fateNext = (g: MiniGame): void => {
  const f = g.fate
  if (!f || f.phase !== 'show') return
  f.selected = null
  if (f.order.length > f.draws.length) {
    f.phase = 'pick'
    return
  }
  // 카드 값이 큰 순서대로 역할을 고른다. 조커(13)는 가장 낮게 쳐서 맨 뒤로
  f.queue = [...f.draws].sort((a, b) => (b.rank === 13 ? -1 : b.rank) - (a.rank === 13 ? -1 : a.rank)).map((d) => d.member)
  f.phase = 'roles'
  fateLast(g)
}

export const fateRole = (g: MiniGame, i: number): void => {
  const f = g.fate
  if (!f || f.phase !== 'roles' || !g.bundles[i] || g.picks.some((p) => p.bundle === i)) return
  g.picks.push({ member: f.queue![g.picks.length], bundle: i })
  g.turn = g.picks.length
  fateLast(g)
}

/** 조커가 한 명과 묶음을 맞바꾸거나(i≥0) 그대로 확정한다(i=-1) */
export const fateSwap = (g: MiniGame, i: number): void => {
  const f = g.fate
  if (!f || f.phase !== 'swap') return
  const joker = g.picks.at(-1)!
  const p = g.picks[i]
  if (i !== -1) {
    if (!p || p === joker) return
    ;[joker.bundle, p.bundle] = [p.bundle, joker.bundle]
    f.swapped = p.member
  }
  f.phase = 'end'
  g.done = true
}

/* ---------------- 룰렛·타로 화면 계산 ---------------- */

/** 룰렛은 같은 역할이 마주 보도록 두 바퀴로 돌린다 */
export const astralSlots = (ids: number[]): number[] => ids.concat(ids)

export const astralAngle = (count: number, pos: number): number => 2160 - (pos + 0.5) * 360 / count

/** 묶음마다 보여 줄 역할 이름. 같은 이름이 둘이면 뒤에 번호를 붙인다 */
export const astralLabels = (plan: Plan, g: MiniGame): string[] => {
  const labels = g.bundles.map((b) => {
    const t = plan.tasks.find((x) => x.id === b.tasks[0])
    return t ? ROLE_SHORT[t.role] || t.title.slice(0, 7) : '지원'
  })
  return labels.map((x, i) => (labels.indexOf(x) === labels.lastIndexOf(x) ? x : `${x} ${1 + labels.slice(0, i).filter((y) => x === y).length}`))
}

/* ---------------- 배정으로 이어 주기 ---------------- */

/**
 * 뽑은 게임이 지금 할 일·팀원과 더 맞지 않으면 true. 다시 뽑아야 한다.
 * 끝난 게임만이 아니라 뽑는 중에도 본다: 게임에 적힌 사람(차례·뽑기·카드)이 지금 팀과 어긋나면
 * (한 명을 다른 사람으로 바꾸는 등) 다시 뽑는다. 자리를 이어받은 것(renameIn)은 id가 함께 바뀌어 그대로 맞는다.
 */
export const miniStale = (plan: Plan, members: readonly { id: string }[]): boolean => {
  const g = plan.mini
  if (!g) return true
  if (g.taskKey !== taskKeyOf(plan.tasks)) return true
  if (g.bundles.length !== members.length) return true
  const ids = new Set(members.map((m) => m.id))
  const named = [
    ...(g.order ?? []),
    ...g.picks.map((p) => p.member),
    ...(g.fate ? [...g.fate.order, ...g.fate.draws.map((d) => d.member), ...(g.fate.queue ?? []), ...(g.fate.swapped ? [g.fate.swapped] : [])] : []),
  ]
  // 게임에 적힌 사람이 지금 팀에 모두 있어야 한다. 팀원 수가 같아도(한 명을 바꿈) 어긋나면 다시 뽑는다
  return named.some((id) => !ids.has(id))
}

/** 게임이 끝났고 지금 할 일·팀원과 맞으면, 모든 작업의 담당을 뽑은 묶음대로 돌려준다 */
export const miniFixed = (plan: Plan, members: readonly { id: string }[]): Record<string, { personId: string; by: 'draw' }> | null => {
  const g = plan.mini
  if (!g?.done || miniStale(plan, members)) return null
  const fixed: Record<string, { personId: string; by: 'draw' }> = {}
  for (const p of g.picks) for (const id of g.bundles[p.bundle].tasks) fixed[id] = { personId: p.member, by: 'draw' }
  return Object.keys(fixed).length === plan.tasks.length ? fixed : null
}

/** "왜 이렇게 나눴나요?"의 까닭. 카드는 순서대로 고른 것이라 무작위라고 하지 않는다 */
export const miniReason = (g: MiniGame): string =>
  g.type === 'card' ? '운명의 카드로 정한 업무 묶음이에요.' : `${MINI_GAMES[g.type].name}에서 무작위로 배정된 업무 묶음이에요.`

/** 룰렛·타로가 뽑은 역할. 그 역할의 일을 하나라도 맡고 있는 동안은 결과에서도 그 역할로 보인다 */
export const miniPickedRoles = (plan: Plan): Map<string, RoleKey> | undefined => {
  const g = plan.mini
  if (!g?.done || (g.type !== 'wheel' && g.type !== 'tarot')) return undefined
  const out = new Map<string, RoleKey>()
  for (const p of g.picks) {
    const first = g.bundles[p.bundle].tasks.map((id) => plan.tasks.find((t) => t.id === id)).find((t) => !!t)
    if (first) out.set(p.member, first.role)
  }
  return out
}
