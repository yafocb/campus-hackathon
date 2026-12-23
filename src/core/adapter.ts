import type { Member, RoleKey, SubTopic, Topic } from '../state/types'
import type { AssignResult } from './fair'
import type { Works } from './progress'
import type { PlanTask } from './types'

/** 배정 결과를 기존 작업실(대주제 > 소주제 > 작업) 구조로 바꾼다 */
export const toTopics = (tasks: PlanTask[], works: Works): Topic[] => {
  const topics: Topic[] = []
  for (const t of tasks) {
    let topic = topics.find((x) => x.title === t.topic)
    if (!topic) topics.push((topic = { id: `g${topics.length + 1}`, title: t.topic, subs: [] }))
    let sub: SubTopic | undefined = topic.subs.find((x) => x.title === t.sub)
    if (!sub) topic.subs.push((sub = { id: `${topic.id}-s${topic.subs.length + 1}`, title: t.sub, role: t.role, tasks: [] }))
    const w = works[t.id]
    sub.tasks.push({ id: t.id, title: t.title, hours: t.hours, ownerId: w.doer, done: w.status === 'done' })
  }
  return topics
}

/**
 * 팀원의 대표 역할(점수가 가장 큰 분야)과 가산 계수를 채운다.
 * 기존 contribution()이 시간 × (1 + bonus)라서, 다 끝냈을 때 부담 점수와 같아지는 값을 넣는다.
 */
export const applyToMembers = (members: Member[], tasks: PlanTask[], r: AssignResult): void => {
  for (const m of members) {
    const mine = tasks.filter((t) => r.owner[t.id] === m.id)
    const byRole = new Map<RoleKey, number>()
    for (const t of mine) byRole.set(t.role, (byRole.get(t.role) ?? 0) + r.points[t.id])
    m.role = [...byRole].sort((a, b) => b[1] - a[1])[0]?.[0]
    m.bonus = r.hours[m.id] ? Number((r.load[m.id] / r.hours[m.id] - 1).toFixed(2)) : 0
  }
}
