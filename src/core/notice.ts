import { addDays, DATE_NAMES, daysUntil, todayText } from './dates'
import { REMIND_HOUR } from './ics'
import { waitingSince, type Phase } from './progress'
import { changeText, type Motion } from './vote'
import type { Ask, Todo } from '../state/store'
import type { Quest } from '../state/types'

/**
 * 종에 모으는 알림: 내가 답할 것, 내 작업의 목표일, 나에 관한 소식.
 * 알림을 따로 쌓지 않는다. 답할 것, 할 일, 활동 기록, 제안에서 볼 때마다 골라내서 화면끼리 말이 어긋나지 않는다.
 */
export interface Notice {
  /** 같은 일이면 늘 같은 글자. 본 것과 알린 것을 이것으로 기억한다 */
  key: string
  /** ask 내가 답할 것, due 내 작업의 목표일, news 나에 관한 소식 */
  kind: 'ask' | 'due' | 'news'
  quest: Quest
  /** 누르면 여는 탭 */
  page: 'mine' | 'board'
  /** 진척도 화면과 같은 기호와 색을 쓴다 */
  look: Phase
  /** 생긴 때 */
  at: number
  title: string
  text: string
}

export interface Source {
  /** 보는 사람 */
  id: string
  asks: Ask[]
  todos: Todo[]
  quests: Quest[]
  nameOf: (id: string) => string
  now: number
}

/** 이보다 오래된 소식은 목록에서 뺀다 */
export const NEWS_DAYS = 7

const DAY = 86_400_000
const midnight = (day: string) => Date.parse(`${day}T00:00:00`)
const recent = (at: number, now: number) => now - at < NEWS_DAYS * DAY

const make = (kind: Notice['kind'], quest: Quest, about: string, rest: Pick<Notice, 'page' | 'look' | 'at' | 'title' | 'text'>): Notice => ({
  key: [kind, quest.id, about, rest.at].join('|'), kind, quest, ...rest,
})

const motionTitle = (m: Motion, q: Quest): string => {
  const { change } = m
  const task = 'taskId' in change && [...q.plan.tasks, ...q.plan.removed.map((r) => r.task)].find((t) => t.id === change.taskId)
  return `${changeText(change)}${task ? `: ${task.title}` : ''}`
}

/* ---------------- 내가 답할 것 ---------------- */

const logsOf = ({ quest, task }: Ask) => quest.log.filter((a) => !!task && a.task === task.title)

/** 내가 더하거나 넘기자고 한 작업에 맡을 사람을 찾는다고, 나에게 다시 알리지는 않는다 */
const byMe = (a: Ask, id: string): boolean => a.kind === 'open' && logsOf(a).at(-1)?.who === id

const fromAsk = (ask: Ask, nameOf: Source['nameOf']): Notice => {
  const { kind, quest: q, task, who, motion } = ask
  const name = `${nameOf(who)}님`
  const logs = logsOf(ask)
  const said = (what: string) => logs.filter((a) => a.who === who && a.what.startsWith(what)).at(-1)?.at ?? 0
  const of = (look: Phase, at: number, text: string) =>
    make('ask', q, [kind, task?.id ?? motion?.id, who].join(), { page: 'mine', look, at, text, title: motion ? motionTitle(motion, q) : task?.title ?? DATE_NAMES.final })
  switch (kind) {
    case 'offer': return of('now', said('돕겠다고'), `${name}이 돕겠다고 했어요. 받을지 골라 주세요.`)
    case 'keep': {
      const taking = q.motions.find((m) => !m.end && m.change.kind === 'handover' && m.change.taskId === task!.id)
      return of('late', taking!.at, '팀이 다른 사람에게 넘기려고 해요. 계속할지 답해 주세요.')
    }
    case 'review': return of('review', waitingSince(q.plan.works[task!.id]), `${name}이 결과물을 올렸어요. 확인해 주세요.`)
    case 'finish': return of('review', q.handed!.at, `${name}이 냈다고 했어요. 정말 냈는지 확인해 주세요.`)
    case 'vote': return of('now', motion!.at, `${name}의 제안이에요. 찬반을 골라 주세요.`)
    case 'open': return of('open', logs.at(-1)?.at ?? 0, '맡을 사람을 찾고 있어요.')
    case 'help': return of('now', said('도움을 요청'), `${name}이 도움을 요청했어요.`)
  }
}

/* ---------------- 내 작업의 목표일 ---------------- */

/**
 * 내일까지, 오늘까지, 늦음이 될 때마다 새 알림이 된다.
 * 앞 작업을 기다리다 지난 것은 내가 늦은 것이 아니라서 알리지 않는다.
 */
const fromTodo = ({ quest: q, task, day, waiting }: Todo, today: string): Notice[] => {
  const left = day ? daysUntil(day, today) : Infinity
  if (left > 1 || (left < 0 && waiting.length)) return []
  const text = left < 0 ? `목표일이 ${-left}일 지났어요.` : `${left ? '내일' : '오늘'}까지예요.`
  return [make('due', q, task.id, {
    page: 'mine', look: left < 0 ? 'late' : waiting.length ? 'next' : 'now', at: midnight(left < 0 ? addDays(day, 1) : today), title: task.title,
    text: waiting.length ? `${text} 앞 작업을 기다리고 있어요.` : text,
  })]
}

/* ---------------- 나에 관한 소식 ---------------- */

/** 활동 기록에서 누가 이 작업을 하고 있는지 알 수 있는 말. state/project.ts가 적는 말과 같아야 한다 */
const DOING = /^(결과물을 올렸어요|이어서 맡았어요|이 작업을 맡았어요)/

/** i번째 기록이 남기 바로 전에 그 작업을 맡고 있던 사람 */
const doerBefore = (q: Quest, i: number): string | undefined => {
  const { task } = q.log[i]
  const id = q.plan.tasks.find((t) => t.title === task)?.id
  return q.log.slice(0, i).filter((a) => a.task === task && DOING.test(a.what)).at(-1)?.who ?? (id && q.plan.result?.owner[id])
}

/** 다른 사람이 내 작업에 한 일. 내가 한 일은 알리지 않는다 */
const fromLog = (q: Quest, { id, nameOf, now }: Source): Notice[] =>
  q.log.flatMap((a, i): Notice[] => {
    if (!recent(a.at, now)) return []
    const did = (what: string) => a.what.startsWith(what)
    const of = (look: Phase, page: Notice['page'], text: string) => [make('news', q, a.task ?? '', { page, look, at: a.at, title: a.task ?? q.project.name, text })]
    const name = `${nameOf(a.who)}님`
    if (!a.task) return a.who !== id && did('제출을 확인하고') ? of('done', 'board', `${name}이 제출을 확인해서 프로젝트를 마쳤어요.`) : []

    const doer = doerBefore(q, i)
    if (a.who === id) return doer && doer !== id && did('이어서 맡았어요') ? of('now', 'mine', `${nameOf(doer)}님이 도움을 받기로 했어요. 이제 내가 맡아요.`) : []
    if (doer !== id) return []
    if (did('결과물을 확인했어요')) return of('done', 'board', `${name}이 결과물을 확인했어요. 진척도가 올랐어요.`)
    // 이미 고쳐서 다시 올렸으면 지난 이야기다
    if (did('다시 부탁했어요')) return q.log.slice(i).some((b) => b.task === a.task && DOING.test(b.what)) ? [] : of('now', 'mine', `${name}이 ${a.what}`)
    if (did('이 작업을 맡았어요')) return of('next', 'board', `${name}이 이어서 맡았어요.`)
    if (did('낸 제안이 통과됐어요: 다른 사람에게 넘기기')) return of('next', 'board', '팀이 다른 사람에게 넘기기로 했어요.')
    return []
  })

const fromMotions = (q: Quest, { id, now }: Source): Notice[] =>
  q.motions.flatMap((m) =>
    m.by === id && m.end && recent(m.end.at, now)
      ? [make('news', q, m.id, { page: 'board', look: m.end.passed ? 'done' : 'next', at: m.end.at, title: motionTitle(m, q), text: `내가 낸 제안이 ${m.end.passed ? '통과됐어요' : '부결됐어요'}.` })]
      : [],
  )

/* ---------------- 모으기 ---------------- */

/** 새것부터. 같은 때에 생긴 것은 답할 것, 목표일, 소식 순서 */
export const noticesOf = (s: Source): Notice[] =>
  [
    ...s.asks.filter((a) => !byMe(a, s.id)).map((a) => fromAsk(a, s.nameOf)),
    ...s.todos.flatMap((t) => fromTodo(t, todayText(new Date(s.now)))),
    ...s.quests.flatMap((q) => [...fromLog(q, s), ...fromMotions(q, s)]),
  ].sort((a, b) => b.at - a.at)

/**
 * 창을 보고 있지 않을 때 브라우저 알림으로 띄울 것.
 * 한 번 띄운 것과 이미 본 것은 빼되, 목표일은 봤어도 그날 아침에 한 번은 알려 준다. 자정에 울리지 않게 달력 알림과 같은 시각을 쓴다.
 */
export const toTell = (list: Notice[], seen: string[], told: string[], now: number): Notice[] =>
  list.filter((n) => !told.includes(n.key) && (n.kind === 'due' ? new Date(now).getHours() >= REMIND_HOUR : !seen.includes(n.key)))
