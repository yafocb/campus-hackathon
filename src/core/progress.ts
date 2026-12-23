import type { AssignResult } from './fair'
import type { Help } from './help'
import type { Person, PlanTask } from './types'
import { waitedOut } from './vote'

/**
 * 진척도는 본인이 적은 값이 아니라 올라온 결과물로 계산한다.
 * 결과물을 올리고, 이어받는 사람이 완료 조건을 하나씩 확인해야 완료다.
 */
export interface Work {
  status: 'todo' | 'submitted' | 'done'
  /** 실제로 하는 사람. 비어 있으면 맡을 사람을 찾는 중이다 */
  doer: string
  /** 올린 결과물을 지우지 않고 차례로 쌓는다. 마지막 것이 지금 결과물이다 */
  rounds: Round[]
  /** 열려 있는 도움 요청. 결과물을 올리면 닫힌다 */
  help?: Help
  /** 의견이 갈려 판단을 맡은 다른 팀원과 맡긴 때 */
  judges?: { ids: string[]; at: number }
  /** 늦은 뒤에 시간을 더 달라고 한 적이 있는지 */
  extended?: boolean
  /** 팀이 이 사람에게서 넘기기로 했다. 새로 맡은 사람이 나오면 지운다 */
  left?: string
}

export type Works = Record<string, Work>

/** 파일, 링크, 메모 중 하나는 있어야 한다. 발표처럼 파일이 없는 일도 끝낼 수 있게 */
export interface Output {
  file?: { name: string; size: number }
  link?: string
  memo?: string
}

/** 한 번 올린 결과물과 그 답 */
export interface Round extends Output {
  by: string
  at: number
  /** 다시 부탁받은 내용 */
  back?: { by: string; at: number; missing: string[]; note: string }
  /** 확인한 사람. days는 늦게 올라온 만큼 함께 밀린 목표일의 [밀리기 전, 밀린 뒤] */
  ok?: { by: string; at: number; days?: Record<string, [was: string, now: string]> }
}

/** 이만큼 되돌아온 작업은 다른 팀원에게 판단을 맡길 수 있다 */
export const BACK_LIMIT = 2

export const newWork = (doer: string): Work => ({ status: 'todo', doer, rounds: [] })

export const startWorks = (tasks: PlanTask[], result: AssignResult): Works =>
  Object.fromEntries(tasks.map((t) => [t.id, newWork(result.owner[t.id])]))

/** 다시 부탁받아 고쳐야 하는 내용. 새로 올리면 사라진다 */
export const backOf = (w: Work) => (w.status === 'todo' ? w.rounds.at(-1)?.back : undefined)

/** 확인을 기다리기 시작한 때 */
export const waitingSince = (w: Work): number => Math.max(w.judges?.at ?? 0, w.rounds.at(-1)?.at ?? 0)

/**
 * 확인할 수 있는 사람: 판단을 맡은 팀원이나 이 작업을 이어받는 담당자. 없으면 나머지 팀원 모두.
 * 며칠째 확인이 없으면 다른 팀원도 확인할 수 있다. 한 사람 때문에 프로젝트가 멈추지 않게 하려는 것이다.
 */
export const reviewersOf = (task: PlanTask, tasks: PlanTask[], works: Works, people: Pick<Person, 'id'>[], now = Date.now()): string[] => {
  const w = works[task.id]
  const others = people.map((p) => p.id).filter((id) => id !== w.doer)
  const first = w.judges?.ids ?? tasks.filter((t) => t.after.includes(task.id)).map((t) => works[t.id].doer)
  const ids = [...new Set(first)].filter((id) => others.includes(id))
  const silent = w.status === 'submitted' && waitedOut(waitingSince(w), now)
  return ids.length && !silent ? ids : others
}

export const isLink = (s: string): boolean => /^https?:\/\/[^\s]+\.[^\s]+$/i.test(s)

export const submit = (w: Work, by: string, out: Output, now = Date.now()): Work => {
  if (by !== w.doer) throw new Error('담당자만 결과물을 올릴 수 있어요')
  if (w.status === 'done') throw new Error('이미 확인이 끝난 작업이에요')
  if (!out.file && !out.link && !out.memo) throw new Error('파일, 링크, 메모 중 하나는 있어야 해요')
  if (out.link && !isLink(out.link)) throw new Error('링크는 http로 시작하는 주소여야 해요')
  return { ...w, status: 'submitted', rounds: [...w.rounds, { ...out, by, at: now }], help: undefined }
}

const answer = (w: Work, by: string, reviewers: string[], end: Pick<Round, 'ok' | 'back'>): Round[] => {
  if (w.status !== 'submitted') throw new Error('올라온 결과물이 없어요')
  if (by === w.doer) throw new Error('자기가 올린 결과물은 스스로 확인할 수 없어요')
  if (!reviewers.includes(by)) throw new Error('이 작업을 이어받는 사람이 확인해야 해요')
  return [...w.rounds.slice(0, -1), { ...w.rounds.at(-1)!, ...end }]
}

/** missing은 아직 체크하지 않은 완료 조건 */
export const accept = (w: Work, by: string, reviewers: string[], missing: string[], now = Date.now()): Work => {
  const rounds = answer(w, by, reviewers, { ok: { by, at: now } })
  if (missing.length) throw new Error('완료 조건을 모두 확인한 뒤에 눌러 주세요')
  return { ...w, status: 'done', rounds }
}

/** 확인을 취소할 수 없는 이유. 취소할 수 있으면 빈 글자. next는 이 작업을 이어받는 작업들 */
export const cancelBlock = (w: Work, by: string, next: Work[]): string => {
  const ok = w.status === 'done' ? w.rounds.at(-1)?.ok : undefined
  if (!ok) return '확인이 끝난 작업이 아니에요'
  if (ok.by !== by) return '확인한 사람만 취소할 수 있어요'
  return next.some((x) => x.rounds.length) ? '이어받은 작업에 결과물이 올라와서 취소할 수 없어요' : ''
}

/** 잘못 누른 확인을 거둔다. 진척도와 경험치는 끝난 작업에서 계산하므로 함께 내려간다 */
export const unaccept = (w: Work, by: string, next: Work[]): Work => {
  const no = cancelBlock(w, by, next)
  if (no) throw new Error(no)
  const { ok: _ok, ...last } = w.rounds.at(-1)!
  return { ...w, status: 'submitted', rounds: [...w.rounds.slice(0, -1), last] }
}

/** 완료 조건에 없는 취향은 되돌릴 이유가 되지 않는다. 채우지 못한 조건이 하나는 있어야 한다 */
export const sendBack = (w: Work, by: string, reviewers: string[], missing: string[], note: string, now = Date.now()): Work => {
  const rounds = answer(w, by, reviewers, { back: { by, at: now, missing, note: note.trim() } })
  if (!missing.length) throw new Error('채우지 못한 완료 조건이 있을 때만 다시 부탁할 수 있어요')
  if (!note.trim()) throw new Error('무엇을 고쳐야 하는지 적어 주세요')
  return { ...w, status: 'todo', rounds }
}

const backs = (w: Work) => w.rounds.flatMap((r) => r.back?.by ?? [])

/** 의견이 갈렸을 때 판단할 수 있는 사람. 올린 사람과 되돌린 사람은 빠진다. 아직 맡길 수 없으면 빈 목록 */
export const judgesFor = (w: Work, people: Pick<Person, 'id'>[]): string[] =>
  w.judges || w.status === 'done' || backs(w).length < BACK_LIMIT
    ? []
    : people.map((p) => p.id).filter((id) => id !== w.doer && !backs(w).includes(id))

/** 마지막에 올린 결과물 그대로 다른 팀원에게 판단을 맡긴다. 담당자와 확인하던 사람 모두 할 수 있다 */
export const askJudges = (w: Work, by: string, people: Pick<Person, 'id'>[], now = Date.now()): Work => {
  const ids = judgesFor(w, people)
  if (!ids.length) throw new Error(`${BACK_LIMIT}번 넘게 되돌아온 작업만 다른 팀원에게 맡길 수 있어요`)
  if (by !== w.doer && !backs(w).includes(by)) throw new Error('담당자나 확인하던 사람만 맡길 수 있어요')
  return { ...w, status: 'submitted', judges: { ids, at: now }, help: undefined }
}

/** 늦은 담당자가 시간을 더 달라고 한다. 계속 미루지 못하게 한 번만 된다 */
export const extend = (w: Work, by: string): Work => {
  if (by !== w.doer) throw new Error('담당자만 할 수 있어요')
  if (w.extended) throw new Error('시간을 더 받는 것은 한 번만 할 수 있어요')
  return { ...w, extended: true }
}

/* ---------------- 누구 차례인지 ---------------- */

/** doer 담당자가 할 차례, review 확인할 차례, before 앞 작업을 기다림, open 맡을 사람을 찾음 */
export interface Turn {
  kind: 'doer' | 'review' | 'before' | 'open' | 'done'
  who: string[]
}

export const turnOf = (task: PlanTask, tasks: PlanTask[], works: Works, people: Pick<Person, 'id'>[], now = Date.now()): Turn => {
  const w = works[task.id]
  if (w.status === 'done') return { kind: 'done', who: [] }
  if (w.status === 'submitted') return { kind: 'review', who: reviewersOf(task, tasks, works, people, now) }
  if (!w.doer) return { kind: 'open', who: [] }
  const before = tasks.filter((t) => task.after.includes(t.id) && works[t.id].status !== 'done')
  if (before.length) return { kind: 'before', who: [...new Set(before.map((t) => works[t.id].doer))].filter((id) => !!id) }
  return { kind: 'doer', who: [w.doer] }
}

/** 진척도 화면에서 쓰는 작업의 상태: 완료, 확인 대기, 늦음, 지금 할 일, 맡을 사람 없음, 다음 차례 */
export type Phase = 'done' | 'review' | 'late' | 'now' | 'open' | 'next'

export const phaseOf = (kind: Turn['kind'], late: boolean): Phase => {
  if (kind === 'done') return 'done'
  if (late) return 'late'
  return kind === 'review' ? 'review' : kind === 'open' ? 'open' : kind === 'before' ? 'next' : 'now'
}

/**
 * 오늘이 되기 전에 끝냈어야 하는 몫 0~1 (작업 시간 가중).
 * 진척도와 나란히 놓으면 계획보다 앞섰는지 뒤처졌는지 보인다.
 */
export const plannedRatio = (tasks: Pick<PlanTask, 'id' | 'hours'>[], days: Record<string, string>, today: string): number => {
  const sum = (xs: Pick<PlanTask, 'hours'>[]) => xs.reduce((a, t) => a + t.hours, 0)
  return tasks.length ? sum(tasks.filter((t) => !!days[t.id] && days[t.id] < today)) / sum(tasks) : 0
}

/* ---------------- 진척도와 기여 ---------------- */

/** 0~1. 작업 시간으로 가중한다 */
export const progressOf = (tasks: PlanTask[], works: Works): number => {
  const all = tasks.reduce((a, t) => a + t.hours, 0)
  return all ? tasks.filter((t) => works[t.id].status === 'done').reduce((a, t) => a + t.hours, 0) / all : 0
}

/** 퍼센트의 근거. 작업 수가 아니라 시간으로 세기 때문에, 화면에서는 두 시간을 함께 적는다 */
export const hoursOf = (tasks: PlanTask[], works: Works): { done: number; all: number } => {
  const sum = (xs: PlanTask[]) => xs.reduce((a, t) => a + t.hours, 0)
  return { done: sum(tasks.filter((t) => works[t.id].status === 'done')), all: sum(tasks) }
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
  /** 시작할 때 맡은 점수. 나중에 작업을 지우거나 넘겨도 줄지 않는다 */
  assigned: number
  /** 끝낸 점수 (더 맡은 일 포함) */
  finished: number
  /** 그중 처음 맡은 것이 아닌데 더 해낸 점수 */
  helped: number
  /** 남에게 넘어간 점수 */
  passed: number
}

/** 한 점수로 합쳐 줄 세우지 않고 사실을 나눠서 보여 준다 */
export const contributionOf = (id: string, tasks: PlanTask[], works: Works, r: AssignResult): Contribution => {
  const total = (keep: (t: PlanTask) => boolean) => tasks.filter(keep).reduce((a, t) => a + r.points[t.id], 0)
  const done = (t: PlanTask) => works[t.id].status === 'done' && works[t.id].doer === id
  return {
    assigned: r.load[id] ?? 0,
    finished: total(done),
    helped: total((t) => done(t) && r.owner[t.id] !== id),
    passed: total((t) => r.owner[t.id] === id && works[t.id].doer !== id),
  }
}
