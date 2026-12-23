import type { Auction, Vetoes } from './auction'
import type { Analysis } from './brief'
import { assignFairly, type AssignResult } from './fair'
import type { MiniGame, MiniType } from './mini'
import type { Work, Works } from './progress'
import type { Term } from './terms'
import type { Person, PlanTask } from './types'

/** 안내문부터 진척도까지, 한 프로젝트의 배정 상태 */
export interface Plan {
  /** 개인정보를 가린 안내문. 원문은 들고 있지 않는다 */
  brief: string
  /** 할 일을 뽑은 쪽. 없으면 정해진 규칙이다 */
  reader?: 'ai'
  notes: string[]
  tasks: PlanTask[]
  /** 안내문에 적힌 제출 조건 */
  terms: Term[]
  vetoes: Vetoes
  auctions: Auction[]
  /** '게임처럼 나누기'에서 고른 게임 (운명의 카드·룰렛·타로). 없으면 운명의 카드 */
  miniChoice?: MiniType
  /** 진행 중이거나 끝난 역할 고르기 게임. 'AI 역할 추천'에서는 없다 */
  mini?: MiniGame
  /** 배정 뒤에 낸 이의 */
  refusals: { personId: string; taskId: string }[]
  result: AssignResult | null
  works: Works
  /** 작업마다 언제까지 끝낼지 (YYYY-MM-DD) */
  days: Record<string, string>
  /** 팀 동의로 지운 작업. 결과물까지 그대로 두어 되살릴 수 있다 */
  removed: Removed[]
}

export interface Removed {
  task: PlanTask
  work: Work
  day: string
  /** 이 작업을 기다리던 작업 */
  next: string[]
}

/** 이의는 팀 전체에서 이만큼만 낼 수 있다 */
export const MAX_REFUSALS = 2

export const planFrom = (a?: Partial<Pick<Analysis, 'tasks' | 'notes' | 'safeText' | 'terms'>>): Plan => ({
  brief: a?.safeText ?? '',
  notes: a?.notes ?? [],
  tasks: a?.tasks ?? [],
  terms: a?.terms ?? [],
  vetoes: {},
  auctions: [],
  refusals: [],
  result: null,
  works: {},
  days: {},
  removed: [],
})

/** 둘로 나눈 작업은 원래 작업에 건 거부권과 가산점을 함께 따른다 */
export const rootOf = (t: PlanTask): string => t.from ?? t.id

/** 처음 뽑은 개수. 둘로 나눠도 늘지 않아서, 잘게 쪼개 트로피 조건을 채울 수 없다 */
export const countTasks = (tasks: PlanTask[]): number => new Set(tasks.map(rootOf)).size

const multOf = (plan: Plan): Record<string, number> => {
  const byRoot = new Map(plan.auctions.map((a) => [a.taskId, a.mult]))
  return Object.fromEntries(plan.tasks.map((t) => [t.id, byRoot.get(rootOf(t)) ?? 1]))
}

/** 맡길 수 없는 조합: 거부권과 이의. 나누기 전에 거부한 작업은 두 조각 모두에 걸린다 */
export const refusedOf = (plan: Plan): { personId: string; taskId: string }[] =>
  [...Object.entries(plan.vetoes).map(([personId, taskId]) => ({ personId, taskId })), ...plan.refusals]
    .flatMap((b) => plan.tasks.filter((t) => rootOf(t) === b.taskId || t.id === b.taskId).map((t) => ({ personId: b.personId, taskId: t.id })))

export const assignPlan = (plan: Plan, people: Person[]): AssignResult => {
  const piecesOf = (root: string) => plan.tasks.filter((t) => rootOf(t) === root).map((t) => t.id)
  return assignFairly({
    people,
    tasks: plan.tasks,
    mult: multOf(plan),
    fixed: Object.fromEntries(
      plan.auctions.flatMap((a) => (a.winner && a.by ? piecesOf(a.taskId).map((id) => [id, { personId: a.winner!, by: a.by! }]) : [])),
    ),
    blocked: refusedOf(plan),
  })
}

/** 이미 맡은 기피 업무에 이것까지 더하면 1인 몫을 넘는지 */
export const overShare = (plan: Plan, people: Person[], personId: string, a: Auction): boolean => {
  const mult = multOf(plan)
  const points = (id: string, by = mult[id]) => (plan.tasks.find((t) => t.id === id)?.hours ?? 0) * by
  const total = plan.tasks.reduce((s, t) => s + points(t.id), 0)
  const won = plan.auctions.filter((x) => x.winner === personId && x.taskId !== a.taskId).reduce((s, x) => s + points(x.taskId, x.mult), 0)
  return won + points(a.taskId, a.mult) > total / people.length + 1
}

export interface Piece {
  title: string
  hours: number
}

/** 조각마다 확인할 완료 조건. 일하는 단계로 나눴을 때만 있다 */
export interface Parts {
  first: string[]
  second: string[]
}

/**
 * 작업을 둘로 나눈다. 시간을 합치면 원래와 같고, 앞뒤 순서는 두 조각 모두 이어받는다.
 * parts가 있으면 단계로 나눈 것이라, 완료 조건을 나눠 갖고 두 번째는 첫 번째를 기다린다.
 */
export const splitTask = (tasks: PlanTask[], id: string, first: string, second: Piece, newId: string, parts?: Parts): PlanTask[] => {
  const t = tasks.find((x) => x.id === id)
  if (!t) throw new Error('나눌 작업이 없어요')
  if (!first.trim() || !second.title.trim()) throw new Error('두 조각의 이름을 모두 적어 주세요')
  if (!(second.hours > 0 && second.hours < t.hours)) throw new Error(`두 조각을 합쳐 ${t.hours}시간이 되어야 해요`)
  const root = rootOf(t)
  return tasks.flatMap((x) =>
    x.id === id
      ? [
          { ...t, title: first.trim(), hours: t.hours - second.hours, from: root, ...(parts && { doneWhen: parts.first }) },
          {
            ...t, id: newId, title: second.title.trim(), hours: second.hours, from: root,
            ...(parts && { doneWhen: parts.second, after: [...t.after, id] }),
          },
        ]
      : [x.after.includes(id) ? { ...x, after: [...x.after, newId] } : x],
  )
}

/** 작업을 뺀다. 이 작업을 기다리던 작업은 더 기다리지 않는다 */
export const dropTask = (tasks: PlanTask[], id: string): PlanTask[] =>
  tasks.filter((t) => t.id !== id).map((t) => (t.after.includes(id) ? { ...t, after: t.after.filter((a) => a !== id) } : t))
