// 실행: npx tsx --test tests/*.test.ts
// 공평하게 나누고 서로 확인한다는 약속이 뚫렸던 자리들. 하나하나 실제로 뚫어 보고 막은 것이라, 지우지 말고 늘려 간다.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { TROPHY } from '../src/core/growth'
import { SAMPLE_BRIEF } from '../src/core/sample'
import { decide, WAIT_DAYS } from '../src/core/vote'
import { demoFinish, demoRelief, makeProject } from '../src/state/demo'
import {
  acceptTask, addMember, addTask, agreeRelief, answerHelp, askHelp, askJudgesFor, askRelief, assignAll, canAskJudges, checks, extendTask,
  newProject, offerHelp, propose, readBrief, reliefAgreed, sendBackTask, setDue, settle, splitWork, startProject, submitTask, takeTask, toggleMember,
  trophyStatus, vote,
} from '../src/state/project'
import {
  allTasks, canHandOver, contribution, dueDay, inbox, lateOf, lookAs, me, overallProgress, planTask, quest, reviewers, state,
  tasksOf, todos, turn,
} from '../src/state/store'

const DAY = 86_400_000
const file = { file: new File(['내용'], '결과.txt') }
const pass = (days: number) => mock.timers.tick(days * DAY)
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
const others = (...ids: string[]) => state.members.map((m) => m.id).filter((id) => !ids.includes(id))
const dayOf = (title: string) => state.plan.days[task(title).id]

beforeEach(() => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-23T18:00:00+09:00') })
  lookAs('m1')
  makeProject('지역 축제', SAMPLE_BRIEF)
})
afterEach(() => mock.timers.reset())

test('투표: 과반이 찬성해야 하고, 제안한 사람 말고도 한 명은 찬성해야 한다', () => {
  const run = (team: string[], votes: Record<string, boolean>, days = 0) => decide({ by: 'a', at: 0, votes }, team, days * DAY)
  const four = ['a', 'b', 'c', 'd']
  assert.equal(run(four, { a: true, b: true }), null)
  assert.equal(run(four, { a: true, b: true, c: true }), true)
  assert.equal(run(four, { a: true, b: false, c: false }), false, '찬반이 같으면 바꾸지 않는다')
  assert.equal(run(['a', 'b', 'c'], { a: true, b: true }), true)
  assert.equal(run(['a', 'b'], { a: true, b: false }), false)
  // 기한이 지나면 답하지 않은 사람은 기권
  assert.equal(run(four, { a: true }, WAIT_DAYS), false, '혼자 제안만 해서는 바뀌지 않는다')
  assert.equal(run(four, { a: true, b: true }, WAIT_DAYS), true)
  assert.equal(run(four, { a: true, b: true }, WAIT_DAYS - 1), null)
  assert.equal(run(['a'], { a: true }), true, '물어볼 사람이 나뿐이면 바로 정해진다')
})

test('내 작업을 모두 지워도 맡은 점수는 그대로라 트로피를 받지 못한다', () => {
  const before = contribution('m1').assigned
  assert.ok(before > 0)
  for (const t of allTasks().filter((x) => x.ownerId === 'm1')) {
    propose({ kind: 'remove', taskId: t.id }, '필요 없는 것 같아요')
    const m = quest().motions.at(-1)!
    assert.ok(task(t.title), '제안만으로는 지워지지 않는다')
    for (const id of others('m1').slice(0, 2)) as(id, () => vote(m.id, true))
    assert.equal(task(t.title), undefined)
  }
  demoFinish()
  assert.equal(overallProgress(), 1)
  assert.equal(contribution('m1').assigned, before)
  assert.ok(trophyStatus('m1').some((c) => !c.ok))
})

test('확인까지 끝난 작업은 지울 수 없고, 지운 작업은 결과물까지 되살릴 수 있다', () => {
  const title = '자료 조사 1'
  const doer = task(title).ownerId!
  as(doer, () => submitTask(task(title).id, file))
  as(reviewers(task(title).id)[0], () => acceptTask(task(title).id))
  const points = contribution(doer).finished
  assert.throws(() => propose({ kind: 'remove', taskId: task(title).id }, '안 쓸래요'), /끝난 작업은 지울 수 없어요/)
  assert.equal(contribution(doer).finished, points)

  const draft = task('보고서 초안')
  const next = state.plan.tasks.filter((t) => t.after.includes(draft.id)).map((t) => t.id)
  propose({ kind: 'remove', taskId: draft.id }, '분량이 줄었어요')
  for (const id of others('m1').slice(0, 2)) as(id, () => vote(quest().motions.at(-1)!.id, true))
  assert.equal(task('보고서 초안'), undefined)
  propose({ kind: 'restore', taskId: draft.id }, '다시 필요해요')
  for (const id of others('m1').slice(0, 2)) as(id, () => vote(quest().motions.at(-1)!.id, true))
  assert.equal(task('보고서 초안').hours, draft.hours)
  assert.equal(task('보고서 초안').ownerId, draft.ownerId)
  assert.deepEqual(state.plan.tasks.filter((t) => t.after.includes(draft.id)).map((t) => t.id), next)
  // 누가 왜 제안했고 어떻게 정해졌는지 남는다
  assert.deepEqual(quest().log.slice(-4).map((a) => a.what.split(':')[0]), ['제안했어요', '낸 제안이 통과됐어요', '제안했어요', '낸 제안이 통과됐어요'])
})

test('더한 작업은 담당자 없이 열리고, 적은 시간 그대로 나선 사람이 맡는다', () => {
  addTask(state.project.topics[0].subs[0].id, '현장 답사', 6)
  assert.equal(task('현장 답사').hours, 6)
  assert.equal(task('현장 답사').ownerId, '')
  assert.equal(turn(task('현장 답사').id).kind, 'open')
  assert.ok(as('m3', () => inbox()).some((a) => a.kind === 'open' && a.task?.title === '현장 답사'))
  as('m3', () => takeTask(task('현장 답사').id))
  assert.equal(task('현장 답사').ownerId, 'm3')
  assert.throws(() => takeTask(task('현장 답사').id), /이미 맡은 사람/)
  as('m3', () => submitTask(task('현장 답사').id, { link: 'https://example.com/현장' }))
  as(reviewers(task('현장 답사').id)[0], () => acceptTask(task('현장 답사').id))
  assert.equal(contribution('m3').helped, 6)
})

test('날짜는 혼자 바꿀 수 없고, 정해진 결과가 기록에 남는다', () => {
  const day = dayOf('보고서 초안')
  propose({ kind: 'day', taskId: task('보고서 초안').id, day: '2026-12-24' }, '먼저 끝내면 좋겠어요')
  assert.equal(dayOf('보고서 초안'), day)
  assert.throws(() => propose({ kind: 'day', taskId: task('보고서 초안').id, day: '2026-12-25' }, '또'), /같은 제안이 이미/)
  assert.throws(() => propose({ kind: 'day', taskId: task('발표 원고').id, day: '2028-01-01' }, '천천히'), /늦을 수 없어요/)
  assert.throws(() => propose({ kind: 'due', day: '2027-01-20', time: '18:00' }, ' '), /이유를 적어/)
  for (const id of others('m1').slice(0, 2)) as(id, () => vote(quest().motions[0].id, false))
  assert.equal(quest().motions[0].end?.passed, false)
  assert.equal(dayOf('보고서 초안'), day)

  propose({ kind: 'due', day: '2027-01-20', time: '18:00' }, '교수님이 미뤄 주셨어요')
  for (const id of others('m1').slice(0, 2)) as(id, () => vote(quest().motions[1].id, true))
  assert.equal(dueDay(), '2027-01-20')
})

test('지난 날짜로 바꿔서 남을 늦은 사람으로 만들 수 없다', () => {
  const t = allTasks().find((x) => turn(x.id).kind === 'doer' && x.ownerId !== 'm1')!
  assert.throws(() => propose({ kind: 'day', taskId: t.id, day: '2026-12-18' }, '빨리요'), /지난 날짜/)
  assert.throws(() => propose({ kind: 'due', day: '2026-12-22', time: '18:00' }, '빨리요'), /지난 날짜/)
  // 답을 모으는 사이에 그날이 지나도 바뀌지 않는다
  const day = state.plan.days[t.id]
  propose({ kind: 'day', taskId: t.id, day: '2026-12-24' }, '하루 만에 끝내요')
  as(others('m1', t.ownerId!)[0], () => vote(quest().motions[0].id, true))
  pass(WAIT_DAYS)
  settle()
  assert.equal(quest().motions[0].end?.passed, false)
  assert.equal(state.plan.days[t.id], day)
})

test('다른 프로젝트를 보는 동안 기한이 지난 제안도 답한 사람끼리 정해 반영된다', () => {
  const q = quest()
  const id = task('보고서 초안').id
  propose({ kind: 'remove', taskId: id }, '분량이 줄었어요')
  as('m2', () => vote(q.motions[0].id, true))
  makeProject('다른 과제', SAMPLE_BRIEF)
  pass(WAIT_DAYS)
  settle()
  assert.equal(q.motions[0].end?.passed, true)
  assert.ok(quest() !== q)
  assert.ok(!tasksOf(q).some((t) => t.id === id), '대시보드의 작업 수와 진척도에도 바로 반영된다')
})

test('활동 기록은 오래돼도 지워지지 않는다', () => {
  for (let i = 0; i < 80; i++) addTask(state.project.topics[0].subs[0].id, `작업 ${i}`, 1)
  assert.equal(quest().log.length, 81)
  assert.equal(quest().log[0].what, '프로젝트를 시작했어요')
})

test('몫 감면: 신청한 사람을 뺀 나머지가 모두 동의해야 하고, 스스로 승인할 수 없다', () => {
  newProject()
  readBrief(SAMPLE_BRIEF)
  setDue('2027-01-08')
  assignAll()
  const before = state.plan.result!.load.m1
  askRelief()
  agreeRelief('m1')
  assert.deepEqual(me().relief?.yes, [])
  as('m2', () => agreeRelief('m1'))
  as('m3', () => agreeRelief('m1'))
  assert.equal(reliefAgreed(me()), false)
  assignAll()
  assert.equal(state.plan.result!.load.m1, before)
  demoRelief('m1')
  assert.equal(reliefAgreed(me()), true)
  assignAll()
  assert.ok(state.plan.result!.load.m1 < before)
})

test('연락 끊긴 팀원: 이틀 넘게 늦으면 나머지가 정해 다른 사람이 이어받는다', () => {
  const title = '설문 문항 만들기'
  const id = task(title).id
  const doer = task(title).ownerId!
  const [a, b, c] = others(doer)
  assert.throws(() => as(a, () => propose({ kind: 'handover', taskId: id }, '답이 없어요')), /넘게 지난 작업만/)
  mock.timers.setTime(new Date(`${dayOf(title)}T18:00:00+09:00`).getTime() + WAIT_DAYS * DAY)
  assert.ok(canHandOver(id))
  // 사라진 사람은 투표에서 빠진다. 셋 중 둘이면 과반이다
  as(a, () => propose({ kind: 'handover', taskId: id }, '사흘째 답이 없어요'))
  const m = quest().motions.at(-1)!
  assert.throws(() => as(doer, () => vote(m.id, false)), /나머지 팀원이 정해요/)
  assert.ok(as(doer, () => inbox()).some((x) => x.kind === 'keep'))
  as(b, () => vote(m.id, true))
  assert.equal(task(title).ownerId, '')
  as(c, () => takeTask(id))
  assert.equal(task(title).ownerId, c)
  assert.equal(lateOf(id), null, '새로 맡은 사람은 앞사람의 늦음을 떠안지 않는다')
  assert.ok(contribution(doer).passed > 0)
})

test('연락 끊긴 팀원: 돌아와서 계속하겠다고 하면 이틀을 더 받지만, 한 번뿐이다', () => {
  const title = '설문 문항 만들기'
  const id = task(title).id
  const doer = task(title).ownerId!
  const [a, b] = others(doer)
  mock.timers.setTime(new Date(`${dayOf(title)}T18:00:00+09:00`).getTime() + WAIT_DAYS * DAY)
  as(a, () => propose({ kind: 'handover', taskId: id }, '답이 없어요'))
  as(doer, () => extendTask(id))
  assert.equal(quest().motions.at(-1)!.end?.passed, false)
  assert.equal(task(title).ownerId, doer)
  assert.equal(lateOf(id), null)
  assert.throws(() => as(doer, () => extendTask(id)), /한 번만/)
  pass(WAIT_DAYS * 2)
  as(a, () => propose({ kind: 'handover', taskId: id }, '또 늦었어요'))
  as(b, () => vote(quest().motions.at(-1)!.id, true))
  assert.equal(task(title).ownerId, '')
})

test('연락 끊긴 팀원: 넘긴 작업을 바로 다시 맡아 시간을 벌 수 없고, 새 담당자를 도와서만 돌아온다', () => {
  const title = '설문 문항 만들기'
  const id = task(title).id
  const doer = task(title).ownerId!
  const [a, b] = others(doer)
  mock.timers.setTime(new Date(`${dayOf(title)}T18:00:00+09:00`).getTime() + WAIT_DAYS * DAY)
  as(a, () => propose({ kind: 'handover', taskId: id }, '답이 없어요'))
  as(b, () => vote(quest().motions.at(-1)!.id, true))
  assert.throws(() => as(doer, () => takeTask(id)), /넘기기로 한 작업/)
  const asked = (who: string) => as(who, () => inbox()).some((x) => x.kind === 'open' && x.quest === quest())
  assert.ok(asked(b) && !asked(doer))
  as(b, () => {
    takeTask(id)
    askHelp(id)
  })
  as(doer, () => offerHelp(id))
  as(b, () => answerHelp(id, doer, true))
  assert.equal(task(title).ownerId, doer)
})

test('확인할 사람이 사라져도 멈추지 않는다', () => {
  const t = allTasks().find((x) => turn(x.id).kind === 'doer' && reviewers(x.id).length === 1)!
  as(t.ownerId!, () => submitTask(t.id, file))
  const [only] = reviewers(t.id)
  const other = others(t.ownerId!, only)[0]
  assert.throws(() => as(other, () => acceptTask(t.id)), /이어받는 사람이 확인/)
  pass(WAIT_DAYS)
  assert.deepEqual(reviewers(t.id).sort(), others(t.ownerId!).sort())
  as(other, () => acceptTask(t.id))
  assert.equal(state.plan.works[t.id].status, 'done')
})

test('늦음은 차례인 사람에게만 센다', () => {
  const first = '설문 문항 만들기'
  const next = '설문 돌리고 모으기'
  const doer = task(first).ownerId!
  // 앞 작업이 늦으면 뒤 담당자는 늦은 것이 아니다
  mock.timers.setTime(new Date(`${dayOf(next)}T18:00:00+09:00`).getTime() + 3 * DAY)
  assert.deepEqual(lateOf(task(first).id)?.who, [doer])
  assert.equal(turn(task(next).id).kind, 'before')
  assert.equal(lateOf(task(next).id), null)

  // 올린 뒤에는 확인하는 사람 차례다
  as(doer, () => submitTask(task(first).id, file))
  assert.equal(turn(task(first).id).kind, 'review')
  assert.equal(lateOf(task(first).id), null)
  const reviewer = reviewers(task(first).id)[0]
  pass(WAIT_DAYS)
  assert.ok(lateOf(task(first).id)?.who.includes(reviewer))
  assert.ok(!lateOf(task(first).id)?.who.includes(doer))

  // 앞에서 늦게 낸 만큼 뒤 작업의 목표일이 밀린다. 확인이 늦은 이틀은 더 주지 않는다
  const [planned, late] = [dayOf(next), lateDays(first)]
  as(reviewer, () => acceptTask(task(first).id))
  assert.equal(Math.round((Date.parse(dayOf(next)) - Date.parse(planned)) / DAY), late)
})
const lateDays = (title: string) => Math.round((Date.parse(new Date(work(title).rounds.at(-1)!.at + 9 * 3_600_000).toISOString().slice(0, 10)) - Date.parse(dayOf(title))) / DAY)

test('의견이 갈리면 두 번 되돌아온 뒤 다른 팀원이 판단하고, 올린 것과 의견은 모두 남는다', () => {
  const t = allTasks().find((x) => turn(x.id).kind === 'doer' && reviewers(x.id).length === 1)!
  const doer = t.ownerId!
  const [reviewer] = reviewers(t.id)
  const back = (n: number) => {
    as(doer, () => submitTask(t.id, { file: new File(['x'], `${n}판.txt`) }))
    as(reviewer, () => sendBackTask(t.id, [checks(t.id)[0]], `${n}번째 의견`))
  }
  back(1)
  assert.equal(canAskJudges(t.id), false)
  back(2)
  assert.equal(canAskJudges(t.id), true)
  assert.throws(() => as(others(doer, reviewer)[0], () => askJudgesFor(t.id)), /담당자나 확인하던 사람/)
  as(doer, () => askJudgesFor(t.id))
  assert.deepEqual(reviewers(t.id), others(doer, reviewer))
  assert.throws(() => as(reviewer, () => sendBackTask(t.id, [checks(t.id)[0]], '또 되돌리기')), /이어받는 사람이 확인/)
  const { rounds } = state.plan.works[t.id]
  assert.deepEqual(rounds.map((r) => [r.file?.name, r.back?.note]), [['1판.txt', '1번째 의견'], ['2판.txt', '2번째 의견']])
  // 판단을 맡은 사람도 며칠째 답이 없으면 나머지가 확인할 수 있다. 다시 올리면 그때부터 새로 센다
  assert.equal(lateOf(t.id), null)
  pass(WAIT_DAYS)
  assert.ok(reviewers(t.id).includes(reviewer))
  as(others(doer, reviewer)[0], () => sendBackTask(t.id, [checks(t.id)[0]], '이 조건은 정말 빠졌어요'))
  as(doer, () => submitTask(t.id, file))
  assert.deepEqual(reviewers(t.id), others(doer, reviewer))
  as(others(doer, reviewer)[0], () => acceptTask(t.id))
  assert.equal(state.plan.works[t.id].status, 'done')
})

test('작업 나누기: 시간과 점수의 합은 그대로고, 트로피 조건의 개수는 늘지 않는다', () => {
  const t = allTasks().find((x) => x.ownerId === 'm1' && x.hours >= 4)!
  const [hours, points, count] = [t.hours, state.plan.result!.points[t.id], allTasks().length]
  const waiting = state.plan.tasks.filter((x) => x.after.includes(t.id)).length
  assert.throws(() => splitWork(t.id, '앞', { title: '뒤', hours }), /합쳐/)
  splitWork(t.id, '앞부분', { title: '뒷부분', hours: 1 })
  assert.equal(allTasks().length, count + 1)
  assert.equal(task('앞부분').hours + task('뒷부분').hours, hours)
  const { result, tasks } = state.plan
  assert.ok(Math.abs(result!.points[task('앞부분').id] + result!.points[task('뒷부분').id] - points) < 1e-9)
  assert.equal(tasks.filter((x) => x.after.includes(task('뒷부분').id)).length, waiting)
  // 한 조각만 넘길 수 있다
  askHelp(task('뒷부분').id)
  as('m2', () => offerHelp(task('뒷부분').id))
  answerHelp(task('뒷부분').id, 'm2', true)
  assert.deepEqual([task('앞부분').ownerId, task('뒷부분').ownerId], ['m1', 'm2'])
  assert.throws(() => as('m3', () => splitWork(task('앞부분').id, 'a', { title: 'b', hours: 1 })), /내 작업만/)

  // 두 개짜리 과제를 열 조각으로 나눠도 트로피 조건의 '작업 5개'를 채우지 못한다
  state.plan.tasks = state.plan.tasks.filter((x) => ['앞부분', '뒷부분'].includes(x.title))
  assert.equal(trophyStatus('m1').find((c) => c.text.includes(`${TROPHY.tasks}개`))!.ok, false)
})

test('프로젝트마다 팀원이 다르고, 셋이서도 끝까지 간다', () => {
  newProject()
  toggleMember('m4')
  toggleMember('m1')
  addMember('새별')
  toggleMember('m3')
  assert.deepEqual(state.members.map((m) => m.name), ['나', '도윤', '새별'])
  readBrief(SAMPLE_BRIEF)
  setDue('2027-01-08')
  assignAll()
  startProject()
  assert.deepEqual([...new Set(allTasks().map((t) => t.ownerId))].sort(), state.members.map((m) => m.id).sort())
  demoFinish()
  assert.equal(overallProgress(), 1)
  // 함께하지 않는 사람에게는 보이지 않는다
  assert.ok(as('m4', () => [...inbox(), ...todos()]).every((x) => x.quest !== quest()))
  assert.ok(planTask(allTasks()[0].id))
})
