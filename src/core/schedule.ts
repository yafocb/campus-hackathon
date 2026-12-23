import { addDays, daysUntil } from './dates'
import type { PlanTask } from './types'

const latest = (days: string[]): string => days.reduce((a, b) => (b > a ? b : a), '')
const earliest = (days: string[]): string => days.filter((d) => !!d).sort()[0] ?? ''

/** from에서 시작해 이어진 작업을 끝까지 따라가며 모은다 */
const follow = (from: string[], nextOf: (id: string) => string[]): Set<string> => {
  const ids = new Set<string>()
  const queue = [...from]
  for (let id; (id = queue.shift()); )
    for (const next of nextOf(id))
      if (!ids.has(next)) {
        ids.add(next)
        queue.push(next)
      }
  return ids
}

/** 발표일이 따로 있으면 '발표하기'는 그날로 정해져 있고, 발표에 쓰는 작업은 그 전에 끝나야 한다 */
const talkPlan = (tasks: PlanTask[], due: string, talk: string) => {
  const talks = new Set(talk ? tasks.filter((t) => t.kind === 'talk').map((t) => t.id) : [])
  const afterOf = (id: string) => (tasks.find((t) => t.id === id)?.after ?? []).filter((a) => tasks.some((t) => t.id === a))
  return { talks, early: talk && talk < due ? follow([...talks], afterOf) : new Set<string>() }
}

/**
 * 작업마다 언제까지 끝내야 하는지 정한다.
 * 담당자마다 맡은 일을 하나씩 하고, 앞 작업이 끝나야 다음 작업을 시작한다고 본다.
 * 마지막 작업은 제출 하루 전에 끝나게 둔다.
 */
export const targetDays = (
  tasks: PlanTask[],
  owner: Record<string, string>,
  today: string,
  due: string,
  talk = '',
): Record<string, string> => {
  const end = new Map<string, number>()
  const free = new Map<string, number>()
  const queue = [...tasks]
  while (queue.length) {
    // 앞 작업이 모두 정해진 것부터. 순서가 서로 물려 있으면 목록 순서대로
    const ready = queue.findIndex((t) => t.after.every((a) => !queue.some((q) => q.id === a)))
    const [t] = queue.splice(Math.max(0, ready), 1)
    const who = owner[t.id]
    const finish = Math.max(free.get(who) ?? 0, ...t.after.map((a) => end.get(a) ?? 0)) + t.hours
    end.set(t.id, finish)
    free.set(who, finish)
  }

  const { talks, early } = talkPlan(tasks, due, talk)
  /** 가장 늦게 끝나는 작업이 마감 하루 전에 오도록 시간을 날짜로 펼친다 */
  const spread = (ids: string[], until: string) => {
    const left = Math.max(0, daysUntil(until, today))
    const usable = left > 1 ? left - 1 : left
    const span = Math.max(1, ...ids.map((id) => end.get(id)!))
    return (id: string) => addDays(today, Math.ceil((end.get(id)! / span) * usable))
  }
  const ids = [...end.keys()].filter((id) => !talks.has(id))
  const beforeTalk = spread(ids.filter((id) => early.has(id)), talk || due)
  const beforeDue = spread(ids.filter((id) => !early.has(id)), due)

  const days: Record<string, string> = {}
  for (const id of end.keys()) {
    const t = tasks.find((x) => x.id === id)!
    const day = talks.has(id) ? talk : early.has(id) ? beforeTalk(id) : beforeDue(id)
    days[id] = talks.has(id) ? day : latest([day, ...t.after.map((a) => days[a] ?? '')])
  }
  return days
}

/**
 * 앞 작업이 늦게 올라온 만큼 뒤 작업의 목표일을 미룬다. 앞사람 때문에 늦은 것을 뒷사람 탓으로 세지 않으려는 것이다.
 * 확인이 늦은 날은 세지 않는다. 확인하는 사람은 대개 다음 작업의 담당자라서, 늦게 확인할수록 시간을 더 받게 된다.
 */
export const pushDays = (
  id: string,
  endedOn: string,
  tasks: PlanTask[],
  days: Record<string, string>,
  due: string,
  talk = '',
): Record<string, string> => {
  const next = { ...days }
  if (!(endedOn > (days[id] ?? ''))) return next
  next[id] = endedOn
  const { talks, early } = talkPlan(tasks, due, talk)
  const wait = follow([id], (from) => tasks.filter((t) => t.after.includes(from)).map((t) => t.id))
  while (wait.size) {
    // 앞 작업의 날짜가 모두 정해진 것부터 옮긴다
    const t = tasks.find((x) => wait.has(x.id) && !x.after.some((a) => wait.has(a))) ?? tasks.find((x) => wait.has(x.id))!
    wait.delete(t.id)
    if (talks.has(t.id) || !days[t.id]) continue
    const late = daysUntil(latest(t.after.map((a) => next[a] ?? '')), latest(t.after.map((a) => days[a] ?? '')))
    if (late > 0) next[t.id] = latest([days[t.id], earliest([addDays(days[t.id], late), early.has(t.id) ? talk : due])])
  }
  return next
}

/** 달라진 목표일만 [바뀌기 전, 바뀐 뒤]로 모은다 */
export const movedDays = (was: Record<string, string>, now: Record<string, string>): Record<string, [was: string, now: string]> =>
  Object.fromEntries(Object.keys(now).filter((id) => was[id] !== now[id]).map((id) => [id, [was[id] ?? '', now[id]]]))
