// 무임승차를 가리는 기준. 접속 시간이나 앉아 있던 시간은 보지 않고, 검토까지 끝난 업무만 기여로 센다.
import { daysBetween } from './dates.js'

export interface FairTask {
  id: string
  title: string
  hours: number
}
export interface FairWork {
  status: 'todo' | 'submitted' | 'done'
  doer: string
}
export interface FairInput {
  members: { id: string; name: string }[]
  tasks: FairTask[]
  works: Record<string, FairWork>
  owner: Record<string, string>
  points: Record<string, number>
  days: Record<string, string>
  /** 아직 끝나지 않은 앞 업무 이름 */
  blockers: (taskId: string) => string[]
  reviewers: (taskId: string) => string[]
  /** 누가 언제 확인했는지. 이력이 없는 예전 업무는 비어 있다 */
  confirmed: (taskId: string) => { by: string; at: number } | null
  today: string
}

export type FairState = 'good' | 'slow' | 'check' | 'idle'

export interface FairRow {
  id: string
  title: string
  hours: number
  points: number
  status: FairWork['status']
  /** 목표일이 지난 날 수. 지나지 않았으면 0 */
  late: number
  blocked: string[]
  confirmed: { by: string; at: number } | null
  /** 처음 배정된 사람이 아닌데 대신 맡았다 */
  helped: boolean
}

export interface Fairness {
  id: string
  name: string
  /** 처음 나눈 몫, 검토까지 끝낸 점수, 검토를 기다리는 점수, 지금 맡고 있는 점수 */
  assigned: number
  finished: number
  waiting: number
  held: number
  helped: number
  passed: number
  /** 다른 사람 결과물을 확인해 준 횟수 */
  reviews: number
  late: FairRow[]
  state: FairState
  why: string
  rows: FairRow[]
}

const sum = (rows: FairRow[]) => rows.reduce((n, r) => n + r.points, 0)

export const fairnessOf = (input: FairInput): Fairness[] => {
  const { members, tasks, works, owner, points, days, today } = input
  const row = (t: FairTask): FairRow => {
    const work = works[t.id]
    const day = days[t.id]
    return {
      id: t.id,
      title: t.title,
      hours: t.hours,
      points: points[t.id] ?? t.hours,
      status: work.status,
      late: work.status !== 'done' && day && day < today ? daysBetween(today, day) : 0,
      blocked: work.status === 'todo' ? input.blockers(t.id) : [],
      confirmed: work.status === 'done' ? input.confirmed(t.id) : null,
      helped: owner[t.id] !== work.doer,
    }
  }
  return members.map((m) => {
    const mine = tasks.filter((t) => works[t.id].doer === m.id)
    const rows = mine.map(row)
    const done = rows.filter((r) => r.status === 'done')
    // 앞 업무를 기다리거나 이미 결과물을 올린 업무는 이 사람 탓으로 보지 않는다
    const late = rows.filter((r) => r.late > 0 && r.status === 'todo' && !r.blocked.length)
    const reviews = tasks.filter((t) => works[t.id].status === 'done' && input.confirmed(t.id)?.by === m.id).length
    const oldest = Math.max(0, ...late.map((r) => r.late))
    let state: FairState = 'good'
    let why = '목표일이 지난 업무가 없어요'
    if (!rows.length) [state, why] = ['idle', '맡은 업무가 없어요']
    else if (late.length) {
      state = oldest >= 3 || late.length >= 2 ? 'check' : 'slow'
      why = `목표일이 지난 업무 ${late.length}개 · 가장 오래된 것은 ${oldest}일 지났어요`
    } else if (rows.every((r) => r.status === 'done')) why = '맡은 업무를 모두 검토까지 끝냈어요'
    else if (rows.some((r) => r.status === 'submitted')) why = '결과물을 올리고 검토를 기다려요'
    else if (rows.every((r) => r.status === 'done' || r.blocked.length)) why = '앞 업무가 끝나기를 기다려요'
    return {
      id: m.id,
      name: m.name,
      assigned: tasks.filter((t) => owner[t.id] === m.id).reduce((n, t) => n + (points[t.id] ?? t.hours), 0),
      finished: sum(done),
      waiting: sum(rows.filter((r) => r.status === 'submitted')),
      held: sum(rows),
      helped: sum(done.filter((r) => r.helped)),
      passed: tasks.filter((t) => owner[t.id] === m.id && works[t.id].doer !== m.id).reduce((n, t) => n + (points[t.id] ?? t.hours), 0),
      reviews,
      late,
      state,
      why,
      rows,
    }
  })
}

/** 지금 맡고 있는 양이 팀 평균에서 얼마나 벗어났는지 (점수) */
export const imbalance = (people: Fairness[]) => {
  const mean = people.reduce((n, p) => n + p.held, 0) / Math.max(1, people.length)
  return { mean, gap: Math.max(0, ...people.map((p) => Math.abs(p.held - mean))) }
}
