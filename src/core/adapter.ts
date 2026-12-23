import type { Member, RoleKey, SubTopic, Topic } from '../state/types'
import type { AssignResult } from './fair'
import type { Works } from './progress'
import type { PlanTask } from './types'

/** 작업을 작업실의 목록(대주제 > 소주제 > 작업)에 맞춰 넣는다. 팀이 만들어 둔 빈 주제는 그대로 둔다 */
export const fillTopics = (topics: Topic[], tasks: PlanTask[], works: Works): Topic[] => {
  const old = new Map(topics.flatMap((t) => t.subs.flatMap((s) => s.tasks)).map((t) => [t.id, t]))
  for (const t of topics) for (const s of t.subs) s.tasks = []
  for (const t of tasks) {
    let topic = topics.find((x) => x.title === t.topic)
    if (!topic) topics.push((topic = { id: `g${topics.length + 1}`, title: t.topic, subs: [] }))
    let sub: SubTopic | undefined = topic.subs.find((x) => x.title === t.sub)
    if (!sub) topic.subs.push((sub = { id: `${topic.id}-s${topic.subs.length + 1}`, title: t.sub, role: t.role, tasks: [] }))
    const w = works[t.id]
    sub.tasks.push(Object.assign(old.get(t.id) ?? { id: t.id }, { title: t.title, hours: t.hours, ownerId: w.doer, done: w.status === 'done' }))
  }
  return topics
}

/**
 * 팀원의 대표 역할(점수가 가장 큰 분야)과 가산 계수를 채운다.
 * 기존 contribution()이 시간 × (1 + bonus)라서, 다 끝냈을 때 부담 점수와 같아지는 값을 넣는다.
 * picked가 있으면(룰렛·타로) 뽑은 역할의 일을 하나라도 맡고 있는 동안은 그 역할로 보인다.
 */
export const applyToMembers = (members: Member[], tasks: PlanTask[], r: AssignResult, picked?: Map<string, RoleKey>): void => {
  for (const m of members) {
    const mine = tasks.filter((t) => r.owner[t.id] === m.id)
    const byRole = new Map<RoleKey, number>()
    for (const t of mine) byRole.set(t.role, (byRole.get(t.role) ?? 0) + r.points[t.id])
    const want = picked?.get(m.id)
    m.role = want && mine.some((t) => t.role === want) ? want : [...byRole].sort((a, b) => b[1] - a[1])[0]?.[0]
    m.bonus = r.hours[m.id] ? Number((r.load[m.id] / r.hours[m.id] - 1).toFixed(2)) : 0
  }
}
