import { daysUntil, todayText } from './brief'
import type { PlanTask } from './types'

export const addDays = (day: string, n: number): string => {
  const d = new Date(`${day}T12:00:00`)
  d.setDate(d.getDate() + n)
  return todayText(d)
}

/**
 * 작업마다 언제까지 끝내야 하는지 정한다.
 * 담당자마다 맡은 일을 하나씩 하고, 앞 작업이 끝나야 다음 작업을 시작한다고 본다.
 * 마지막 작업은 마감 하루 전에 끝나게 둔다.
 */
export const targetDays = (
  tasks: PlanTask[],
  owner: Record<string, string>,
  today: string,
  due: string,
): Record<string, string> => {
  const left = Math.max(0, daysUntil(due, today))
  const usable = left > 1 ? left - 1 : left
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
  const span = Math.max(1, ...end.values())
  return Object.fromEntries([...end].map(([id, finish]) => [id, addDays(today, Math.ceil((finish / span) * usable))]))
}
