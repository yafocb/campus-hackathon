// 실행: npx tsx --test tests/*.test.ts
// 진척도 화면이 쓰는 값. 화면에 보이는 칸과 퍼센트가 어긋나지 않는지, 누구 탓도 잘못하지 않는지 본다.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { plannedRatio, type Phase } from '../src/core/progress'
import { SAMPLE_BRIEF } from '../src/core/sample'
import { demoDay, makeProject, seedDemo } from '../src/state/demo'
import { addTask, submitTask } from '../src/state/project'
import { allTasks, lookAs, movers, overallProgress, phase, planned, quest, startedQuests, state, turn } from '../src/state/store'
import type { Quest } from '../src/state/types'

const DAY = 86_400_000
const pass = (days: number) => mock.timers.tick(days * DAY)
const task = (title: string) => allTasks().find((t) => t.title === title)!
const hours = (q: Quest, ...only: Phase[]) =>
  q.plan.tasks.filter((t) => !only.length || only.includes(phase(t.id, q))).reduce((a, t) => a + t.hours, 0)

beforeEach(() => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-23T18:00:00+09:00') })
  lookAs('m1')
  makeProject('지역 축제', SAMPLE_BRIEF)
})
afterEach(() => mock.timers.reset())

test('진척도 화면: 꽉 찬 칸의 너비가 퍼센트와 같다', () => {
  const same = (q: Quest) => assert.ok(Math.abs(hours(q, 'done') / hours(q) - overallProgress(q)) < 1e-9, q.project.name)
  same(quest())
  while (demoDay()) same(quest())
  addTask(state.project.topics[0].subs[0].id, '현장 답사', 5)
  same(quest())
  assert.equal(phase(task('현장 답사').id), 'open')
  seedDemo()
  startedQuests().forEach(same)
})

test('진척도 화면: 확인을 기다리는 작업은 아직 끝난 것으로 세지 않는다', () => {
  const t = allTasks().find((x) => turn(x.id).kind === 'doer')!
  lookAs(t.ownerId!)
  submitTask(t.id, { memo: '다 했어요' })
  assert.equal(phase(t.id), 'review')
  assert.equal(overallProgress(), 0)
})

test('계획: 목표일이 지난 작업의 몫만 센다', () => {
  assert.equal(plannedRatio([], {}, '2026-12-23'), 0)
  const two = [{ id: 'a', hours: 3 }, { id: 'b', hours: 1 }]
  assert.equal(plannedRatio(two, { a: '2026-12-22', b: '2026-12-23' }, '2026-12-23'), 0.75) // 목표일 당일은 아직 늦지 않았다
  assert.equal(plannedRatio(two, { a: '2026-12-22' }, '2026-12-23'), 0.75) // 목표일이 없으면 세지 않는다

  assert.equal(planned(), 0)
  let last = 0
  for (let i = 0; i < 30; i++) {
    pass(1)
    assert.ok(planned() >= last)
    last = planned()
  }
  assert.equal(last, 1)
})

test('늦음: 차례인 사람의 작업만 늦었다고 하고, 앞 작업을 기다리는 칸은 다음 차례로 둔다', () => {
  pass(40)
  for (const t of allTasks()) assert.equal(phase(t.id), turn(t.id).kind === 'before' ? 'next' : 'late', t.title)
})

test('지금 차례: 할 일과 확인할 것을 사람마다 센다', () => {
  const count = (id: string) => movers().find((m) => m.who === id) ?? { who: id, review: 0, work: 0 }
  const mine = (id: string) => allTasks().filter((t) => turn(t.id).kind === 'doer' && t.ownerId === id).length
  for (const m of state.members) assert.equal(count(m.id).work, mine(m.id))

  const t = allTasks().find((x) => turn(x.id).kind === 'doer')!
  const before = count(t.ownerId!).work
  lookAs(t.ownerId!)
  submitTask(t.id, { memo: '다 했어요' })
  assert.equal(count(t.ownerId!).work, before - 1)
  for (const id of turn(t.id).who) assert.ok(count(id).review >= 1)
  assert.equal(count(t.ownerId!).review, 0) // 자기 것을 스스로 확인하지 않는다
})
