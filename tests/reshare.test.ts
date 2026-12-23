// 실행: npx tsx --test tests/*.test.ts
// 팀원이 중간에 빠지거나 들어왔을 때 남은 일을 다시 나누는 계산과, 그것이 팀 동의를 거쳐 프로젝트에 반영되는 과정.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { suggestRebalance } from '../src/ai/assign'
import { fitOf, TOLERANCE } from '../src/core/fair'
import { XP_PER_POINT } from '../src/core/growth'
import { shareIn, shareOut, type Holder, type ReshareInput } from '../src/core/reshare'
import { SAMPLE_BRIEF } from '../src/core/sample'
import type { PlanTask } from '../src/core/types'
import { WAIT_DAYS } from '../src/core/vote'
import { demoDay, demoFinish, makeProject } from '../src/state/demo'
import { growthOf } from '../src/state/growth'
import {
  acceptTask, addTask, answerHelp, askHelp, assignAll, finishProject, handIn, newProject, offerHelp, propose, readBrief, setDue, settle, splitWork,
  startEmpty, startProject, submitTask, takeTask, TEAM_MAX, toggleMember, vote, winners,
} from '../src/state/project'
import { ROLES } from '../src/state/roles'
import {
  allTasks, contribution, goneOf, inbox, joined, lateOf, lookAs, me, memberById, movers, overallProgress, profileOf, quest, reviewers, startedQuests,
  state, turn, votersIn,
} from '../src/state/store'
import { afterTeam, heldBy, joinOf, leaveOf, movesOf, oneShare, pointsOf, sharesOf, TEAM_MIN, teamEffect } from '../src/state/team'
import { reportText } from '../src/ui/share'

const EPS = 1e-6
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

/** 시드가 있는 난수 */
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 2 ** 32
}

/** 이미 들고 있는 점수가 저마다 다른 팀과, 끝나지 않은 작업 */
const randomCase = (rnd: () => number, n: number, count: number) => {
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1))
  const score = () => Object.fromEntries(ROLES.map((r) => [r.key, int(0, 5)])) as Holder['skill']
  const people: Holder[] = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, skill: score(), taste: score(), load: int(0, 12), weight: rnd() < 0.2 ? 0.5 : 1 }))
  const tasks: PlanTask[] = Array.from({ length: count }, (_, i) => ({
    id: `t${i}`, topic: 'a', sub: 'b', title: `t${i}`, role: ROLES[int(0, ROLES.length - 1)].key, hours: int(1, 7),
    after: i && rnd() < 0.4 ? [`t${int(0, i - 1)}`] : [], doneWhen: [], evidence: 'x',
  }))
  const points = Object.fromEntries(tasks.map((t) => [t.id, Math.round(t.hours * (rnd() < 0.3 ? 1.2 : 1) * 10) / 10]))
  return { people, tasks, points, int }
}

const uneven = (loads: number[], shares: number[]) => sum(loads.map((l, i) => (l - shares[i]) ** 2))
const fits = (tasks: PlanTask[]) => {
  const waited = new Set(tasks.flatMap((t) => t.after))
  return (p: Holder, t: PlanTask) => fitOf(p, t, waited.has(t.id))
}

test('나갈 때: 전부 비교한 것만큼 고르게 나누고, 똑같이 고르면 더 잘 맞는 사람에게 준다', () => {
  const rnd = seeded(5)
  for (let i = 0; i < 250; i++) {
    const { people, tasks, points, int } = randomCase(rnd, 2 + (i % 3), 1 + (i % 6))
    const owner = Object.fromEntries(tasks.map((t) => [t.id, 'left']))
    const blocked = rnd() < 0.5 ? [{ personId: 'p0', taskId: `t${int(0, tasks.length - 1)}` }] : []
    const r = shareOut({ people, tasks, points, owner, blocked }, 'left')
    const fit = fits(tasks)
    const shares = people.map((p) => r.share[p.id])
    assert.ok(Math.abs(sum(shares) - sum(people.map((p) => p.load)) - sum(Object.values(points))) < EPS, '몫의 합은 나눌 점수의 합과 같다')

    let [low, high] = [Infinity, -Infinity]
    for (let code = 0; code < people.length ** tasks.length; code++) {
      const pick = tasks.map((_, k) => Math.floor(code / people.length ** k) % people.length)
      if (tasks.some((t, k) => blocked.some((b) => b.taskId === t.id && b.personId === people[pick[k]].id))) continue
      const bad = uneven(people.map((p, j) => p.load + sum(tasks.map((t, k) => (pick[k] === j ? points[t.id] : 0)))), shares)
      const good = sum(tasks.map((t, k) => fit(people[pick[k]], t)))
      if (bad < low - EPS || (bad < low + EPS && good > high)) [low, high] = [Math.min(low, bad), good]
    }
    const loads = people.map((p) => p.load + sum(tasks.map((t) => (r.owner[t.id] === p.id ? points[t.id] : 0))))
    assert.ok(Math.abs(uneven(loads, shares) - low) < EPS, `${i}: ${uneven(loads, shares)} != ${low}`)
    assert.ok(Math.abs(sum(tasks.map((t) => fit(people.find((p) => p.id === r.owner[t.id])!, t))) - high) < EPS, `${i}: 적합도`)
    for (const b of blocked) assert.notEqual(r.owner[b.taskId], b.personId)
  }
})

test('나갈 때: 나간 사람의 작업만 옮기고, 이미 끝낸 일까지 합쳐 적게 맡은 사람부터 받는다', () => {
  const { tasks } = randomCase(seeded(1), 3, 4)
  const flat = Object.fromEntries(ROLES.map((r) => [r.key, 3])) as Holder['skill']
  const person = (id: string, load: number, weight = 1): Holder => ({ id, skill: flat, taste: flat, load, weight })
  const points = { t0: 5, t1: 4, t2: 3, t3: 2 }
  const owner = { t0: 'left', t1: 'a', t2: 'left', t3: 'b' }
  const r = shareOut({ people: [person('a', 10), person('b', 6), person('c', 11)], tasks, points, owner }, 'left')
  assert.deepEqual(r.owner, { t0: 'b', t2: 'a' })
  assert.deepEqual(r.share, { a: 35 / 3, b: 35 / 3, c: 35 / 3 })
  // 감면받은 사람에게는 줄어든 몫을 기준으로 준다
  assert.deepEqual(shareOut({ people: [person('a', 6), person('b', 5, 0.5)], tasks, points, owner }, 'left').owner, { t0: 'a', t2: 'a' })
  // 넘길 것이 없으면 아무것도 바뀌지 않는다
  assert.deepEqual(shareOut({ people: [person('a', 6)], tasks, points, owner }, '없는 사람').owner, {})
  // 남은 사람이 모두 못 한다고 한 일도 누군가는 맡는다
  const blocked = ['a', 'b'].map((personId) => ({ personId, taskId: 't0' }))
  assert.ok(shareOut({ people: [person('a', 6), person('b', 5)], tasks, points, owner, blocked }, 'left').owner.t0)
})

test('들어올 때: 시작하지 않은 작업만, 남은 일의 1인분만큼, 가장 적은 개수로 옮긴다', () => {
  const rnd = seeded(9)
  let moved = 0
  for (let i = 0; i < 250; i++) {
    const { people: old, tasks, points, int } = randomCase(rnd, 2 + (i % 3), 3 + (i % 7))
    const owner = Object.fromEntries(tasks.map((t) => [t.id, `p${int(0, old.length - 1)}`]))
    // 들고 있는 점수에는 끝나지 않은 작업도 들어 있다
    for (const p of old) p.load += sum(tasks.map((t) => (owner[t.id] === p.id ? points[t.id] : 0)))
    const people = [...old, { ...old[0], id: 'new', load: 0, weight: 1 }]
    const loose = tasks.filter(() => rnd() < 0.8).map((t) => t.id)
    const r = shareIn({ people, tasks, points, owner }, 'new', loose)

    const want = sum(Object.values(points)) / sum(people.map((p) => p.weight))
    assert.ok(Math.abs(r.share.new - want) < EPS)
    assert.ok(Math.abs(sum(Object.values(r.share)) - sum(people.map((p) => p.load))) < EPS)
    const ids = Object.keys(r.owner)
    assert.ok(ids.every((id) => loose.includes(id) && r.owner[id] === 'new'))
    moved += ids.length

    // 가능한 묶음을 모두 만들어, 같은 기준(차이 → 개수 → 고르기)으로 고른 것과 견준다
    const give = tasks.filter((t) => loose.includes(t.id))
    const score = (set: PlanTask[]) => {
      const got = sum(set.map((t) => points[t.id]))
      const after = old.map((p) => p.load - sum(set.map((t) => (owner[t.id] === p.id ? points[t.id] : 0))))
      const short = old.map((p, j) => (after[j] < p.load ? r.share[p.id] - after[j] : 0))
      const gap = Math.max(Math.abs(got - want), ...short)
      return { tol: TOLERANCE.find((t) => gap <= t + 1e-9) ?? Infinity, count: set.length, bad: uneven([...after, got], [...old.map((p) => r.share[p.id]), want]) }
    }
    const all = Array.from({ length: 2 ** give.length - 1 }, (_, code) => score(give.filter((_, k) => ((code + 1) >> k) & 1)))
    const best = all.sort((a, b) => a.tol - b.tol || a.count - b.count || a.bad - b.bad)[0]
    if (!ids.length) assert.ok(!best || best.tol > TOLERANCE.find((t) => want <= t)!, `${i}: 옮길 것이 있었다`)
    else {
      const mine = score(give.filter((t) => ids.includes(t.id)))
      assert.deepEqual([mine.tol, mine.count], [best.tol, best.count], `${i}`)
      assert.ok(Math.abs(mine.bad - best.bad) < EPS, `${i}: ${mine.bad} != ${best.bad}`)
    }
  }
  assert.ok(moved > 200)
})

test('다시 나누기: 작업이 아주 많아도 멈추지 않는다', () => {
  const rnd = seeded(3)
  const big = randomCase(rnd, 6, 40)
  const from = Date.now()
  const input: ReshareInput = { ...big, owner: Object.fromEntries(big.tasks.map((t, i) => [t.id, i % 2 ? 'left' : 'p1'])) }
  const out = shareOut(input, 'left')
  assert.equal(Object.keys(out.owner).length, 20)
  const same = { ...big, points: Object.fromEntries(big.tasks.map((t) => [t.id, 1])), owner: Object.fromEntries(big.tasks.map((t, i) => [t.id, `p${i % 5}`])) }
  const people = big.people.map((p, i) => ({ ...p, load: i < 5 ? 8 : 0, weight: 1 }))
  const got = Object.keys(shareIn({ ...same, people }, 'p5', big.tasks.map((t) => t.id)).owner).length
  assert.ok(got >= 6 && got <= 7, `${got}개`)
  assert.ok(Date.now() - from < 3000, `${Date.now() - from}ms`)
})

/* ---------------- 프로젝트에 반영되는지 ---------------- */

const DAY = 86_400_000
const file = { file: new File(['내용'], '결과.txt') }
const as = <T>(id: string, fn: () => T): T => {
  const was = me().id
  lookAs(id)
  try {
    return fn()
  } finally {
    lookAs(was)
  }
}
const task = (title: string) => allTasks().find((t) => t.title === title)!
const work = (title: string) => state.plan.works[task(title).id]
const others = (...ids: string[]) => quest().team.filter((id) => !ids.includes(id))
const near = (a: number, b: number, why = '') => assert.ok(Math.abs(a - b) < EPS, `${why} ${a} ≈ ${b}`)
/** 담당자가 올리고 이어받는 사람이 확인한다 */
const complete = (title: string) => {
  as(work(title).doer, () => submitTask(task(title).id, file))
  as(reviewers(task(title).id)[0], () => acceptTask(task(title).id))
}
/** 제안하고, 투표할 수 있는 사람이 차례로 찬성한다 */
const agree = (by: string, c: Parameters<typeof propose>[0]) => {
  as(by, () => propose(c, '연락이 되지 않아요'))
  const m = quest().motions.at(-1)!
  for (const id of votersIn(m)) if (!m.end && !(id in m.votes)) as(id, () => vote(m.id, true))
  assert.equal(m.end?.passed, true)
}
/** 마지막 제출까지 남은 사람끼리 끝낸다 */
const finish = () => {
  demoFinish()
  assert.equal(overallProgress(), 1)
  const [a, b] = quest().team
  as(a, () => handIn('과제 게시판'))
  as(b, () => finishProject('끝까지'))
  assert.ok(quest().finishedAt)
}

/** 팀원이 바뀌어도 늘 맞아야 하는 것 */
const sound = () => {
  const { tasks, works } = state.plan
  const { team } = quest()
  for (const t of tasks) {
    const w = works[t.id]
    if (w.status !== 'done') assert.ok(!w.doer || team.includes(w.doer), `${t.title}: 팀에 있는 사람이 맡고 있다`)
    assert.ok(!reviewers(t.id).includes(w.doer), `${t.title}: 자기 일을 스스로 확인하지 않는다`)
    assert.ok(reviewers(t.id).length && reviewers(t.id).every((id) => team.includes(id)), `${t.title}: 확인할 사람이 있다`)
    assert.ok(turn(t.id).who.every((id) => team.includes(id)), `${t.title}: 나간 사람 차례가 아니다`)
    assert.ok(w.status === 'done' || state.plan.days[t.id], `${t.title}: 목표일이 있다`)
  }
  near(sum(Object.values(sharesOf())), pointsOf(tasks) - sum(goneOf(quest()).map((m) => pointsOf(heldBy(m.id)))), '몫의 합')
}

beforeEach(() => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-23T18:00:00+09:00') })
  // 앞 시험에서 나간 사람이 다음 시험까지 빠져 있지 않게 처음부터 시작한다
  startEmpty()
  makeProject('지역 축제', SAMPLE_BRIEF)
})
afterEach(() => mock.timers.reset())

test('나가기: 나머지 과반이 찬성하면 남은 일만 옮겨 가고, 점수의 합과 진척도는 그대로다', () => {
  complete('자료 조사 1')
  const who = work('자료 조사 1').doer
  const [points, rate] = [pointsOf(state.plan.tasks), overallProgress()]
  const mine = Object.fromEntries(others(who).map((id) => [id, heldBy(id).map((t) => t.id)]))
  const seen = afterTeam(quest(), leaveOf(who))
  const moves = movesOf(quest(), seen)
  assert.match(teamEffect(leaveOf(who)), /^자료 조사 2 → .+, .+ → .+\. 1인 몫은 11\.2점에서 13\.6점이 돼요\.$/)
  assert.deepEqual(moves.map((x) => x.task.title), ['자료 조사 2', '설문 문항 만들기'])
  const [a, b] = others(who)

  as(a, () => propose(leaveOf(who), '사흘째 답이 없어요'))
  const m = quest().motions.at(-1)!
  assert.deepEqual(votersIn(m), others(who), '빠질 사람에게는 묻지 않는다')
  assert.throws(() => as(who, () => vote(m.id, false)), /나머지 팀원이 정해요/)
  assert.ok(!as(who, () => inbox()).some((x) => x.kind === 'vote' && x.motion === m))
  assert.equal(quest().team.length, 4, '제안만으로는 바뀌지 않는다')
  as(b, () => vote(m.id, true))

  assert.deepEqual(quest().team, others(who))
  assert.deepEqual(goneOf(quest()).map((x) => x.id), [who])
  near(pointsOf(state.plan.tasks), points, '점수의 합')
  near(overallProgress(), rate, '진척도')
  // 끝낸 일은 나간 사람의 것으로 남고, 남은 사람이 하던 일은 그대로다
  assert.deepEqual(heldBy(who).map((t) => t.title), ['자료 조사 1'])
  for (const id of quest().team) assert.ok(mine[id].every((t) => state.plan.works[t].doer === id))
  for (const t of allTasks()) assert.equal(t.ownerId, seen.plan.works[t.id].doer, `${t.title}: 미리 본 대로 바뀐다`)
  assert.deepEqual(state.plan.result!.share, seen.plan.result!.share)
  near(oneShare(), (points - pointsOf(heldBy(who))) / 3, '새 1인 몫')
  for (const id of quest().team) assert.ok(Math.abs(pointsOf(heldBy(id)) - oneShare()) < 3, '남은 사람끼리 비슷하게 맡는다')
  sound()

  // 맡은 점수와 대표 역할이 따라가고, 나간 사람의 기록은 그대로 남는다
  for (const id of quest().team) near(contribution(id).assigned, pointsOf(heldBy(id)))
  assert.ok(contribution(who).assigned > contribution(who).finished && contribution(who).finished > 0)
  assert.ok(quest().team.every((id) => !!memberById(id)!.role))
  assert.ok(reportText(quest()).includes(`${memberById(who)!.name} (나간 팀원): 맡은`))
  // 활동 기록만 보고도 무슨 일이 있었는지 안다
  assert.deepEqual(quest().log.slice(-2 - moves.length).map((x) => [x.who, x.what, x.task]), [
    [a, `낸 제안이 통과됐어요: ${memberById(who)!.name}님이 빠지고 남은 일 다시 나누기 (찬성 2, 반대 0)`, undefined],
    [who, '팀에서 나갔어요', undefined],
    ...moves.map((x) => [x.to, '이어서 맡았어요', x.task.title]),
  ])
})

test('나가기: 누가 언제 나가도 남은 사람끼리 끝까지 마치고, 나간 사람은 트로피 없이 경험치만 가져간다', () => {
  for (const [who, days] of [['m1', 0], ['m2', 1], ['m3', 2], ['m4', 3]] as const) {
    startEmpty()
    makeProject(`과제 ${who}`, SAMPLE_BRIEF)
    for (let i = 0; i < days; i++) demoDay()
    lookAs(others(who)[0])
    agree(me().id, leaveOf(who))
    sound()
    const had = Object.fromEntries(state.people.map((m) => [m.id, [growthOf(m.id).xp, profileOf(m.id).trophies.length]]))
    finish()
    assert.deepEqual(winners().map((m) => m.id), quest().team, '남은 사람은 모두 트로피를 받는다')
    assert.deepEqual([growthOf(who).xp, profileOf(who).trophies.length], had[who], '나간 사람은 끝낸 일의 경험치만 그대로 남는다')
    assert.equal(growthOf(who).xp, Math.round(pointsOf(heldBy(who)) * XP_PER_POINT))
  }
})

test('나가기: 확인을 기다리던 결과물은 이어받은 사람이 살펴보고 다시 올린다', () => {
  const title = '설문 문항 만들기'
  const who = work(title).doer
  as(who, () => submitTask(task(title).id, file))
  agree(others(who)[0], leaveOf(who))
  assert.equal(work(title).status, 'todo')
  assert.notEqual(work(title).doer, who)
  assert.deepEqual(work(title).rounds.map((r) => r.by), [who], '앞사람이 올린 것은 남아 있다')
  assert.throws(() => as(others(work(title).doer)[0], () => acceptTask(task(title).id)), /올라온 결과물이 없어요/)
  complete(title)
  assert.equal(work(title).rounds.length, 2)
  sound()
})

test('나가기: 확인할 차례, 낸 제안, 돕겠다는 말, 맡은 판단이 남아 있어도 아무도 멈추지 않는다', () => {
  // m2가 확인할 수 있는 결과물, m2에게만 판단을 맡긴 결과물, m2가 돕겠다고 한 요청, m2가 낸 제안
  const [waited, judged, asked] = [task('일정·회의록 관리'), task('조사 내용 정리'), task('보고서 초안')]
  as(waited.ownerId!, () => submitTask(waited.id, file))
  as(judged.ownerId!, () => submitTask(judged.id, file))
  state.plan.works[judged.id].judges = { ids: ['m2'], at: Date.now() }
  assert.deepEqual([reviewers(waited.id).includes('m2'), reviewers(judged.id)], [true, ['m2']])
  askHelp(asked.id)
  as('m2', () => offerHelp(asked.id))
  as('m3', () => offerHelp(asked.id))
  as('m2', () => propose({ kind: 'due', day: '2027-01-05', time: '18:00' }, '먼저 내고 싶어요'))
  const his = quest().motions.at(-1)!

  agree('m1', leaveOf('m2'))
  assert.deepEqual(state.plan.works[asked.id].help?.offers, ['m3'], '돕겠다던 말은 거둔다')
  assert.equal(his.end?.passed, false)
  assert.ok(quest().log.some((x) => x.who === 'm2' && x.what.startsWith('나가면서 제안을 거뒀어요: 최종 제출을 1/5')))
  assert.ok(!inbox().some((x) => x.who === 'm2'), '나간 사람에게 답할 것이 남지 않는다')
  as('m1', () => propose({ kind: 'due', day: '2027-01-06', time: '18:00' }, '하루 당겨요'))
  as(reviewers(waited.id)[0], () => acceptTask(waited.id))
  as(reviewers(judged.id)[0], () => acceptTask(judged.id))
  sound()
  assert.ok(movers().every((m) => m.who !== 'm2'))
  finish()
})

test('나가기: 넘길 일이 없으면 남은 사람의 담당과 목표일은 그대로다', () => {
  for (const title of ['자료 조사 1', '자료 조사 2', '설문 문항 만들기']) complete(title)
  assert.ok(heldBy('m2').every((t) => state.plan.works[t.id].status === 'done'))
  assert.match(teamEffect(leaveOf('m2')), /^넘길 일은 없어요\. 1인 몫은 11\.2점에서 11\.3점이 돼요\.$/)
  mock.timers.tick(DAY)
  const [days, owners] = [{ ...state.plan.days }, allTasks().map((t) => t.ownerId)]
  agree('m1', leaveOf('m2'))
  assert.deepEqual([state.plan.days, allTasks().map((t) => t.ownerId)], [days, owners])
  sound()
  finish()
})

test('나가기: 본인이 빠지겠다고 할 수 있지만 정하는 것은 나머지고, 두 명보다 적어질 수 없다', () => {
  const m = () => quest().motions.at(-1)!
  propose(leaveOf('m1'), '휴학하게 됐어요')
  assert.deepEqual(m().votes, {}, '내 말은 표로 세지 않는다')
  assert.throws(() => propose(leaveOf('m1'), '또'), /같은 제안이 이미/)
  as('m2', () => propose(leaveOf('m3'), '다른 사람 제안은 따로 낼 수 있어요'))
  const first = quest().motions[0]
  as('m2', () => vote(first.id, true))
  assert.equal(first.end, undefined)
  as('m3', () => vote(first.id, true))
  assert.equal(first.end?.passed, true)
  assert.ok(!joined() && !startedQuests().includes(quest()), '나간 사람에게는 더 보이지 않는다')
  lookAs('m2')
  // 셋이 됐으니 한 명은 더 나갈 수 있지만, 둘이 되면 그만이다
  as('m4', () => vote(m().id, true))
  assert.deepEqual(quest().team, ['m2', 'm4'])
  assert.equal(quest().team.length, TEAM_MIN)
  assert.throws(() => propose(leaveOf('m4'), '혼자 할래요'), /2명보다 적어질 수 없어요/)
  assert.throws(() => propose(leaveOf('m3'), '이미 나간 사람'), /이미 팀에 없는/)
  sound()
  finish()
  assert.equal(winners().length, 2, '남은 두 사람은 처음에 넷이었던 것으로 트로피 조건을 채운다')
})

test('나가기: 답이 없으면 기한 뒤 답한 사람끼리 정하고, 다 끝낸 뒤에는 뺄 수 없다', () => {
  as('m2', () => propose(leaveOf('m4'), '답이 없어요'))
  as('m3', () => vote(quest().motions[0].id, true))
  assert.deepEqual(quest().team, ['m1', 'm2', 'm3'])
  as('m2', () => propose(leaveOf('m3'), '이번에는 반대'))
  as('m1', () => vote(quest().motions[1].id, false))
  assert.equal(quest().motions[1].end?.passed, false)
  as('m1', () => propose(joinOf('새별'), '일손이 모자라요'))
  mock.timers.tick(WAIT_DAYS * DAY)
  settle()
  assert.equal(quest().motions[2].end?.passed, false, '혼자 제안만 해서는 바뀌지 않는다')
  demoFinish()
  assert.throws(() => propose(leaveOf('m3'), '트로피는 우리끼리'), /다시 나눌 일이 없어요/)
  assert.throws(() => propose(joinOf('새별'), '이름만 올려 주기'), /다시 나눌 일이 없어요/)
})

test('나가기: 지운 작업을 되살려도 나간 사람에게 돌아가지 않고, 넘겨받아 하던 일은 처음 맡은 사람의 기록을 지킨다', () => {
  const gone = allTasks().find((t) => t.ownerId === 'm2')!
  agree('m1', { kind: 'remove', taskId: gone.id })
  // m1의 일을 m2가 이어받아 하던 중이었다
  const passed = task('보고서 초안')
  askHelp(passed.id)
  as('m2', () => offerHelp(passed.id))
  answerHelp(passed.id, 'm2', true)
  const [kept, had] = [contribution('m1'), heldBy('m1').map((t) => t.id)]
  agree('m1', leaveOf('m2'))
  agree('m1', { kind: 'restore', taskId: gone.id })
  assert.equal(turn(gone.id).kind, 'open', '되살린 작업은 맡을 사람을 새로 찾는다')
  assert.equal(state.plan.works[gone.id].doer, '')
  assert.ok(as('m3', () => inbox()).some((x) => x.kind === 'open' && x.task?.id === gone.id))
  as('m3', () => takeTask(gone.id))
  // 새로 맡은 만큼만 늘고, 넘긴 일은 넘긴 일로 남는다
  const got = heldBy('m1').filter((t) => state.plan.result!.owner[t.id] === 'm1' && t.id !== passed.id && !had.includes(t.id))
  near(contribution('m1').assigned, kept.assigned + pointsOf(got))
  assert.equal(state.plan.result!.owner[passed.id], 'm1')
  sound()
  finish()
})

test('나가기: 늦어 있던 일은 이어받은 사람에게 새 목표일을 준다', () => {
  const title = '설문 문항 만들기'
  const who = work(title).doer
  mock.timers.setTime(new Date(`${state.plan.days[task(title).id]}T18:00:00+09:00`).getTime() + 3 * DAY)
  assert.ok(lateOf(task(title).id))
  agree(others(who)[0], leaveOf(who))
  assert.equal(lateOf(task(title).id), null)
  assert.ok(state.plan.days[task(title).id] >= '2026-12-23')
  sound()
})

test('들어오기: 시작하지 않은 일만 조금 넘겨받고, 나머지의 몫이 그만큼 줄어든다', () => {
  complete('자료 조사 1')
  as(work('설문 문항 만들기').doer, () => submitTask(task('설문 문항 만들기').id, file))
  const [points, rate, was] = [pointsOf(state.plan.tasks), overallProgress(), oneShare()]
  const started = allTasks().filter((t) => state.plan.works[t.id].status !== 'todo').map((t) => [t.id, t.ownerId])
  const left = sum(allTasks().filter((t) => !t.done).map((t) => state.plan.result!.points[t.id]))
  const people = state.people.length
  propose(joinOf(' 새별 '), '수강 정정으로 들어왔어요')
  assert.equal(state.people.length, people, '찬성하기 전에는 사람을 만들지 않는다')
  as('m2', () => vote(quest().motions[0].id, true))
  as('m3', () => vote(quest().motions[0].id, true))

  const id = quest().team.at(-1)!
  assert.equal(memberById(id)?.name, '새별')
  assert.equal(quest().team.length, 5)
  near(pointsOf(state.plan.tasks), points)
  near(overallProgress(), rate)
  for (const [t, owner] of started) assert.equal(state.plan.works[t!].doer, owner, '이미 올린 일은 하던 사람이 그대로 한다')
  assert.ok(heldBy(id).length > 0 && heldBy(id).every((t) => state.plan.works[t.id].status === 'todo'))
  near(sharesOf()[id], left / 5, '새 팀원의 몫은 남은 일의 5분의 1')
  near(oneShare(), (points - left / 5) / 4, '나머지의 몫')
  assert.ok(oneShare() < was)
  assert.ok(Math.abs(pointsOf(heldBy(id)) - left / 5) <= 1.5 + EPS)
  assert.equal(contribution(id).assigned, pointsOf(heldBy(id)))
  assert.ok(memberById(id)!.role)
  // 가산점을 받고 맡은 기피 업무는 손든 사람이 그대로 한다
  assert.deepEqual([work('PPT 디자인').doer, work('발표하기').doer], ['m3', 'm4'])
  assert.ok(quest().log.some((x) => x.who === id && x.what === '팀에 들어왔어요'))
  assert.equal(quest().log.filter((x) => x.who === id && x.what === '이어서 맡았어요').length, heldBy(id).length)
  sound()
  // 새로 온 사람도 투표하고, 확인하고, 끝까지 함께한다
  finish()
  assert.ok(winners().some((m) => m.id === id))
})

test('들어오기: 늦게 와서 몫이 적은 사람을 일이 적은 사람으로 보고 일을 더 권하지 않는다', () => {
  const people = [{ id: 'a', name: '가' }, { id: 'b', name: '나' }]
  const t = (taskId: string, ownerId: string, points: number) => ({ taskId, title: taskId, ownerId, points, done: false })
  const tasks = [t('x', 'a', 3), t('y', 'a', 4), t('z', 'a', 4), t('w', 'b', 4)]
  assert.equal(suggestRebalance(people, tasks)?.toId, 'b')
  assert.equal(suggestRebalance([people[0], { ...people[1], less: 7 }], tasks), null)
  // 권할 때 보여 주는 점수는 실제로 맡은 점수다
  assert.match(suggestRebalance([people[0], { ...people[1], less: 1 }], tasks)!.reason, /가님은 11점, 나님은 4점/)
})

test('들어오기: 7명까지, 같은 별명은 한 번만. 나갔던 사람은 제 기록으로 돌아온다', () => {
  assert.throws(() => propose(joinOf('  '), '누군가'), /별명을 적어/)
  assert.throws(() => propose(joinOf('도윤'), '도윤'), /이미 함께하는/)
  propose(joinOf('새별'), '들어왔어요')
  assert.throws(() => propose(joinOf('새별'), '들어왔어요'), /같은 제안이 이미/)
  while (demoDay() && quest().team.length < 5);
  assert.equal(quest().team.length, 5, '가상 팀원이 찬성하면 들어온다')

  const done = heldBy('m2').filter((t) => state.plan.works[t.id].status === 'done').map((t) => t.id)
  assert.ok(done.length)
  propose(leaveOf('m2'), '연락이 끊겼어요')
  while (demoDay());
  assert.deepEqual(goneOf(quest()).map((m) => m.id), ['m2'], '가상 팀원이 찬성하면 나가고, 남은 가상 팀원은 하던 일을 이어 간다')
  assert.equal(joinOf('도윤').who, 'm2')
  agree('m1', joinOf('도윤'))
  assert.equal(goneOf(quest()).length, 0)
  assert.ok(done.every((id) => heldBy('m2').some((t) => t.id === id)))
  near(contribution('m2').assigned, pointsOf(heldBy('m2')))
  sound()

  for (const n of ['하나', '두리']) agree('m1', joinOf(n))
  assert.equal(quest().team.length, TEAM_MAX)
  assert.throws(() => propose(joinOf('세찌'), '한 명 더'), /7명까지/)
  sound()
  finish()
})

test('팀원이 바뀌어도: 더한 작업, 나눈 작업, 세 명짜리 팀이 모두 끝까지 간다', () => {
  addTask(state.project.topics[0].subs[0].id, '현장 답사', 5)
  const big = allTasks().find((t) => t.ownerId === 'm1' && t.hours >= 4)!
  splitWork(big.id, '앞부분', { title: '뒷부분', hours: 1 })
  agree('m2', leaveOf('m1'))
  lookAs('m2')
  assert.equal(turn(task('현장 답사').id).kind, 'open', '맡을 사람을 찾던 작업은 그대로 열려 있다')
  assert.ok(others().includes(task('앞부분').ownerId!) && others().includes(task('뒷부분').ownerId!))
  sound()
  agree('m2', joinOf('새별'))
  sound()
  finish()

  // 셋이 시작했다가 하나가 나가도 남은 두 사람은 트로피를 받을 수 있다
  startEmpty()
  newProject()
  toggleMember('m2')
  readBrief(SAMPLE_BRIEF)
  setDue('2027-01-08')
  assignAll()
  startProject()
  agree('m1', leaveOf('m4'))
  assert.deepEqual(quest().team, ['m1', 'm3'])
  sound()
  finish()
  assert.deepEqual(winners().map((m) => m.id), ['m1', 'm3'])
})
