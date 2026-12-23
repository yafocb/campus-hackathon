import { todayText } from '../core/dates'
import { checksOf, finalChecks, POINTS } from '../core/terms'
import { changeText } from '../core/vote'
import type { Snapshot, TaMotion, TaTask } from '../ta/snapshot'
import { DEFAULT_WORLD } from '../core/worlds'
import { dateOf, lateOf, me, memberById, quest, reviewers, teamOf, turn } from '../state/store'

/**
 * 지금 연 프로젝트에서 조교가 읽을 읽기용 복사본을 뜬다.
 * store의 조회 함수만 쓰고 아무것도 바꾸지 않는다.
 */
export const snapshotNow = (): Snapshot => {
  const q = quest()
  const myId = me().id
  const name = (id: string) => (id ? memberById(id)?.name ?? '' : '')
  const works = q.plan.works
  const titleOf = (id: string) => q.plan.tasks.find((t) => t.id === id)?.title ?? id

  const tasks: TaTask[] = q.plan.tasks.map((pt): TaTask => {
    const w = works[pt.id]
    const tn = turn(pt.id, q)
    const late = lateOf(pt.id, q)
    return {
      id: pt.id,
      title: pt.title,
      topic: pt.topic,
      sub: pt.sub,
      role: pt.role,
      doer: w.doer,
      doerName: name(w.doer),
      status: w.status,
      after: pt.after,
      waitingOn: pt.after
        .filter((a) => works[a] && works[a].status !== 'done')
        .map((a) => ({ id: a, title: titleOf(a), doerName: name(works[a].doer) })),
      nextIds: q.plan.tasks.filter((x) => x.after.includes(pt.id)).map((x) => x.id),
      turn: tn.kind,
      turnWho: tn.who,
      reviewers: reviewers(pt.id, q),
      day: q.plan.days[pt.id] ?? '',
      late: late?.days ?? 0,
      doneWhen: pt.doneWhen,
      checks: checksOf(pt, q.plan.terms),
      lastMemo: w.rounds.at(-1)?.memo ?? '',
    }
  })

  const motions: TaMotion[] = q.motions.map((m): TaMotion => {
    const taskId = 'taskId' in m.change ? m.change.taskId : undefined
    const due = m.change.kind === 'due' ? { day: m.change.day, time: m.change.time } : undefined
    return { id: m.id, kind: m.change.kind, text: changeText(m.change), taskId, taskTitle: taskId ? titleOf(taskId) : undefined, due, open: !m.end }
  })

  const datePair = (k: 'final' | 'talk' | 'mid') => {
    const d = dateOf(k, q)
    return d ? { day: d.day, time: d.time } : undefined
  }

  return {
    userId: myId,
    questId: q.id,
    projectName: q.project.name,
    world: q.project.world ?? DEFAULT_WORLD,
    today: todayText(),
    finalDue: datePair('final'),
    talk: datePair('talk'),
    mid: datePair('mid'),
    brief: q.plan.brief,
    terms: q.plan.terms.filter((c) => c.name !== POINTS).map((c) => ({ id: c.id, name: c.name, text: c.text, taskId: c.taskId })),
    finalChecks: finalChecks(q.plan.terms),
    tasks,
    motions,
    members: teamOf(q).map((m) => ({ id: m.id, name: m.name })),
  }
}
