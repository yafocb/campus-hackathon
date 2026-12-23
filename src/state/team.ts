import type { Quest } from './types'
import { round1 } from '../core/fair'
import { release } from '../core/help'
import { refusedOf, rootOf } from '../core/plan'
import type { Work } from '../core/progress'
import { dropOffer, passTo, shareIn, shareOut, splitBy } from '../core/reshare'
import type { PlanTask } from '../core/types'
import type { Change } from '../core/vote'
import { hide } from './hide'
import { newMember } from './mock'
import { memberById, quest, state, uid } from './store'

/**
 * 팀원이 빠지거나 들어왔을 때. 나누는 계산은 core/reshare.ts가 하고, 여기서는 프로젝트에 옮겨 적는다.
 * 팀이 찬성해야 바뀌므로 제안과 투표는 project.ts를 거친다.
 */
export type TeamChange = Extract<Change, { kind: 'leave' | 'join' }>

/** 두 명보다 적으면 결과물을 확인해 줄 사람이 없다 */
export const TEAM_MIN = 2
export const NICK_MAX = 8

export const leaveOf = (id: string): TeamChange => ({ kind: 'leave', who: id, name: memberById(id)?.name ?? '' })

/** 별명이 같은 사람을 알고 있으면 그 사람이 (돌아)오는 것으로 본다 */
export const joinOf = (name: string): TeamChange => {
  const nick = hide(name.trim()).slice(0, NICK_MAX)
  return { kind: 'join', who: state.people.find((p) => p.name === nick)?.id ?? uid('m'), name: nick }
}

/* ---------------- 지금 누가 얼마나 맡았는지 ---------------- */

/** 이 사람이 들고 있는 작업. 끝낸 것도 센다 */
export const heldBy = (id: string, q: Quest = quest()): PlanTask[] => q.plan.tasks.filter((t) => q.plan.works[t.id].doer === id)

/** 부담 점수의 합 */
export const pointsOf = (tasks: PlanTask[], q: Quest = quest()): number =>
  tasks.reduce((a, t) => a + (q.plan.result?.points[t.id] ?? t.hours), 0)

/**
 * 팀원마다 져야 할 몫. 보통은 모두 같고, 감면을 받았거나 늦게 들어온 사람만 작다.
 * 작업을 더하거나 지우면 함께 바뀌고, 나간 사람이 끝낸 일은 뺀다.
 */
export const sharesOf = (q: Quest = quest()): Record<string, number> => {
  const { tasks, works, result } = q.plan
  const ours = tasks.filter((t) => !works[t.id].doer || q.team.includes(works[t.id].doer))
  return splitBy(q.team.map((id) => ({ id, weight: result?.share[id] ?? 0 })), pointsOf(ours, q))
}

/** 감면을 받지 않은 사람의 몫. 화면에서 "1인 몫"이라고 부르는 값이다 */
export const oneShare = (q: Quest = quest()): number => Math.max(0, ...Object.values(sharesOf(q)))

/* ---------------- 바꾸면 어떻게 되는지, 그리고 바꾸기 ---------------- */

/**
 * c대로 바뀐 프로젝트. 원래 것은 건드리지 않는다. 미리 보기와 실제 반영이 같은 계산을 써서 서로 어긋나지 않는다.
 * 옮긴 작업의 목표일은 비워 둔다. 날짜는 부르는 쪽에서 남은 작업과 함께 다시 잡는다.
 */
export const afterTeam = (q: Quest, c: TeamChange): Quest => {
  const { plan } = q
  const { tasks, works, auctions } = plan
  const r = plan.result!
  const leaving = c.kind === 'leave'
  const team = leaving ? q.team.filter((id) => id !== c.who) : [...new Set([...q.team, c.who])]
  const usual = Math.max(...q.team.map((id) => r.share[id] ?? 0))
  const people = team.map((id) => {
    const { skill, taste } = memberById(id) ?? newMember(id, c.name, 0)
    return { id, skill, taste, load: pointsOf(heldBy(id, q), q), weight: id === c.who ? usual : r.share[id] ?? usual }
  })
  const left = tasks.filter((t) => works[t.id].status !== 'done' && works[t.id].doer)
  const input = { people, tasks: left, points: r.points, owner: Object.fromEntries(left.map((t) => [t.id, works[t.id].doer])), blocked: refusedOf(plan) }
  /** 아무도 시작하지 않은 작업. 가산점을 받고 맡은 기피 업무는 fair.ts처럼 정해진 사람이 그대로 한다 */
  const loose = left.filter((t) => {
    const w = works[t.id]
    return w.status === 'todo' && !w.rounds.length && !auctions.some((a) => a.taskId === rootOf(t) && a.winner === w.doer)
  })
  const next = leaving ? shareOut(input, c.who) : shareIn(input, c.who, loose.map((t) => t.id))

  const [owner, load, hours] = [{ ...r.owner }, { ...r.load }, { ...r.hours }]
  if (!leaving) {
    // 돌아온 사람은 나가기 전에 끝낸 일만 맡은 것으로 센다
    const own = tasks.filter((t) => owner[t.id] === c.who)
    load[c.who] = pointsOf(own, q)
    hours[c.who] = own.reduce((a, t) => a + t.hours, 0)
  }
  for (const t of left) {
    const [from, to] = [works[t.id].doer, next.owner[t.id]]
    // 남의 일을 이어서 하던 것이면 처음 맡은 사람의 기록을 그대로 둔다. 이번에도 "더 맡은 일"이 된다
    if (!to || owner[t.id] !== from) continue
    owner[t.id] = to
    load[to] += r.points[t.id]
    hours[to] += t.hours
    // 나간 사람이 얼마나 맡았었는지는 기록으로 남긴다
    if (leaving) continue
    load[from] -= r.points[t.id]
    hours[from] -= t.hours
  }

  const settled = (id: string, w: Work) => (next.owner[id] ? passTo(w, next.owner[id]) : leaving ? dropOffer(w, c.who) : w)
  return {
    ...q,
    team,
    gone: leaving ? [...(q.gone ?? []), { id: c.who, at: Date.now() }] : q.gone?.filter((g) => g.id !== c.who),
    plan: {
      ...plan,
      works: Object.fromEntries(tasks.map((t) => [t.id, settled(t.id, works[t.id])])),
      days: { ...plan.days, ...Object.fromEntries(Object.keys(next.owner).map((id) => [id, ''])) },
      // 지운 작업을 되살렸을 때 없는 사람에게 돌아가지 않게, 맡을 사람을 새로 찾게 해 둔다
      removed: leaving ? plan.removed.map((x) => ({ ...x, work: x.work.doer === c.who ? release(x.work) : dropOffer(x.work, c.who) })) : plan.removed,
      result: { ...r, owner, load, hours, share: next.share },
    },
  }
}

interface Moved {
  task: PlanTask
  from: string
  to: string
}

/** 담당자가 바뀌는 작업 */
export const movesOf = (before: Quest, after: Quest): Moved[] =>
  before.plan.tasks.flatMap((task) => {
    const [from, to] = [before.plan.works[task.id].doer, after.plan.works[task.id].doer]
    return from === to ? [] : [{ task, from, to }]
  })

/** 통과되면 무엇이 달라지는지 한 줄로 */
export const teamEffect = (c: TeamChange, q: Quest = quest()): string => {
  const next = afterTeam(q, c)
  const moves = movesOf(q, next)
  const what = c.kind === 'leave'
    ? moves.map(({ task, to }) => `${task.title} → ${memberById(to)?.name}`).join(', ') || '넘길 일은 없어요'
    : moves.length ? `${moves.map(({ task }) => task.title).join(', ')} → ${c.name}` : '지금 넘길 일은 없어요'
  return `${what}. 1인 몫은 ${round1(oneShare(q))}점에서 ${round1(oneShare(next))}점이 돼요.`
}

/** 지금 연 프로젝트를 실제로 바꾸고, 누가 무엇을 이어받았는지 돌려준다 */
export const changeTeam = (c: TeamChange): Moved[] => {
  const q = quest()
  const { team, gone, plan } = afterTeam(q, c)
  const moved = movesOf(q, { ...q, plan })
  // 작업 상태표는 다른 곳에서 들고 있는 중일 수 있어서 새것으로 바꾸지 않고 안을 고친다
  Object.assign(q, { team, gone })
  Object.assign(q.plan, plan, { works: Object.assign(q.plan.works, plan.works) })
  return moved
}
