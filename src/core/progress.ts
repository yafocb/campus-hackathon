import type { AssignResult } from './fair'
import type { Help } from './help'
import type { Person, PlanTask } from './types'

/**
 * 진척도는 본인이 적은 값이 아니라 올라온 결과물로 계산한다.
 * 결과물을 올리고, 이어받는 사람이 확인해야 완료다.
 */
export interface Work {
  status: 'todo' | 'submitted' | 'done'
  /** 실제로 하는 사람. 도움을 수락하면 도와준 사람으로 바뀐다 */
  doer: string
  file?: { name: string; size: number }
  /** 다시 부탁받은 이유 */
  note?: string
  /** 열려 있는 도움 요청. 결과물을 올리면 닫힌다 */
  help?: Help
}

export type Works = Record<string, Work>

export const startWorks = (tasks: PlanTask[], result: AssignResult): Works =>
  Object.fromEntries(tasks.map((t) => [t.id, { status: 'todo', doer: result.owner[t.id] }]))

/** 확인할 수 있는 사람: 이 작업을 이어받는 담당자. 없으면 나머지 팀원 모두 */
export const reviewersOf = (task: PlanTask, tasks: PlanTask[], works: Works, people: Person[]): string[] => {
  const doer = works[task.id].doer
  const next = tasks.filter((t) => t.after.includes(task.id)).map((t) => works[t.id].doer)
  const ids = [...new Set(next)].filter((id) => id !== doer)
  return ids.length ? ids : people.map((p) => p.id).filter((id) => id !== doer)
}

export const submit = (w: Work, by: string, file: { name: string; size: number }): Work => {
  if (by !== w.doer) throw new Error('담당자만 결과물을 올릴 수 있어요')
  if (w.status === 'done') throw new Error('이미 확인이 끝난 작업이에요')
  return { status: 'submitted', doer: w.doer, file }
}

export const accept = (w: Work, by: string, reviewers: string[]): Work => {
  if (w.status !== 'submitted') throw new Error('올라온 결과물이 없어요')
  if (by === w.doer) throw new Error('자기가 올린 결과물은 스스로 확인할 수 없어요')
  if (!reviewers.includes(by)) throw new Error('이 작업을 이어받는 사람이 확인해야 해요')
  return { ...w, status: 'done' }
}

export const sendBack = (w: Work, by: string, reviewers: string[], note: string): Work => {
  if (w.status !== 'submitted' || !reviewers.includes(by)) throw new Error('지금은 다시 부탁할 수 없어요')
  if (!note.trim()) throw new Error('무엇을 고쳐야 하는지 적어 주세요')
  return { ...w, status: 'todo', note: note.trim() }
}

/** 0~1. 작업 시간으로 가중한다 */
export const progressOf = (tasks: PlanTask[], works: Works): number => {
  const all = tasks.reduce((a, t) => a + t.hours, 0)
  return all ? tasks.filter((t) => works[t.id].status === 'done').reduce((a, t) => a + t.hours, 0) / all : 0
}

/** 캐릭터 상태창에 띄울 한 줄 */
export const statusLine = (personId: string, tasks: PlanTask[], works: Works): string => {
  const mine = tasks.filter((t) => works[t.id].doer === personId)
  if (!mine.length) return '맡은 작업 없음'
  const asking = mine.find((t) => works[t.id].help)
  if (asking) return `🙋 도움이 필요해요 · ${asking.title}`
  const next = mine.find((t) => works[t.id].status === 'todo' && t.after.every((a) => works[a].status === 'done'))
    ?? mine.find((t) => works[t.id].status === 'todo')
  if (!next) return mine.every((t) => works[t.id].status === 'done') ? '맡은 일 모두 완료' : '확인 기다리는 중'
  const same = tasks.filter((t) => t.sub === next.sub && t.topic === next.topic)
  return `${next.sub} ${Math.round(progressOf(same, works) * 100)}% 완료 · ${next.title}`
}

export interface Contribution {
  /** 처음 맡은 점수 */
  assigned: number
  /** 끝낸 점수 (대신 한 일 포함) */
  finished: number
  /** 그중 남의 일을 대신 해 준 점수 */
  helped: number
  /** 남에게 넘어간 점수 */
  passed: number
}

/** 한 점수로 합쳐 줄 세우지 않고 사실을 나눠서 보여 준다 */
export const contributionOf = (id: string, tasks: PlanTask[], works: Works, r: AssignResult): Contribution => {
  const total = (keep: (t: PlanTask) => boolean) => tasks.filter(keep).reduce((a, t) => a + r.points[t.id], 0)
  const done = (t: PlanTask) => works[t.id].status === 'done' && works[t.id].doer === id
  return {
    assigned: total((t) => r.owner[t.id] === id),
    finished: total(done),
    helped: total((t) => done(t) && r.owner[t.id] !== id),
    passed: total((t) => r.owner[t.id] === id && works[t.id].doer !== id),
  }
}
