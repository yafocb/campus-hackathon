import type { Auction, Vetoes } from './auction'
import type { Analysis } from './brief'
import { assignFairly, type AssignResult } from './fair'
import type { Works } from './progress'
import type { Person, PlanTask } from './types'

/** 안내문부터 진척도까지, 한 프로젝트의 배정 상태 */
export interface Plan {
  /** 개인정보를 가린 안내문. 원문은 들고 있지 않는다 */
  brief: string
  notes: string[]
  tasks: PlanTask[]
  vetoes: Vetoes
  auctions: Auction[]
  /** 배정 뒤에 낸 이의 */
  refusals: { personId: string; taskId: string }[]
  result: AssignResult | null
  works: Works
  /** 작업마다 언제까지 끝낼지 (YYYY-MM-DD) */
  days: Record<string, string>
}

/** 이의는 팀 전체에서 이만큼만 낼 수 있다 */
export const MAX_REFUSALS = 2

export const planFrom = (a?: Pick<Analysis, 'tasks' | 'notes' | 'safeText'>): Plan => ({
  brief: a?.safeText ?? '',
  notes: a?.notes ?? [],
  tasks: a?.tasks ?? [],
  vetoes: {},
  auctions: [],
  refusals: [],
  result: null,
  works: {},
  days: {},
})

const multOf = (plan: Plan) => Object.fromEntries(plan.auctions.map((a) => [a.taskId, a.mult]))

export const assignPlan = (plan: Plan, people: Person[]): AssignResult =>
  assignFairly({
    people,
    tasks: plan.tasks,
    mult: multOf(plan),
    fixed: Object.fromEntries(
      plan.auctions.flatMap((a) => (a.winner && a.by ? [[a.taskId, { personId: a.winner, by: a.by }]] : [])),
    ),
    blocked: [...Object.entries(plan.vetoes).map(([personId, taskId]) => ({ personId, taskId })), ...plan.refusals],
  })

/** 이미 맡은 기피 업무에 이것까지 더하면 1인 몫을 넘는지 */
export const overShare = (plan: Plan, people: Person[], personId: string, a: Auction): boolean => {
  const hours = new Map(plan.tasks.map((t) => [t.id, t.hours]))
  const mult = multOf(plan)
  const total = plan.tasks.reduce((s, t) => s + t.hours * (mult[t.id] ?? 1), 0)
  const won = plan.auctions
    .filter((x) => x.winner === personId && x.taskId !== a.taskId)
    .reduce((s, x) => s + (hours.get(x.taskId) ?? 0) * x.mult, 0)
  return won + (hours.get(a.taskId) ?? 0) * a.mult > total / people.length + 1
}
