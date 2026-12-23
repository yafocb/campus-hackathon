// 실행: npx tsx --test tests/*.test.ts
// 종에 모으는 알림. 활동 기록의 말에서 골라내기 때문에, 실제 버튼과 같은 일을 시켜 보고 맞는 사람에게만 뜨는지 본다.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { NEWS_DAYS, noticesOf, toTell, type Notice } from '../src/core/notice'
import { SAMPLE_BRIEF } from '../src/core/sample'
import { demoFinish, makeProject, seedDemo } from '../src/state/demo'
import {
  acceptTask, addTask, answerHelp, askHelp, finishProject, handIn, offerHelp, propose, sendBackTask, settle, submitTask, takeTask, vote,
} from '../src/state/project'
import { alertsWanted, markSeen, markTold, seenBy, toldTo, wantAlerts } from '../src/state/seen'
import { allTasks, inbox, lookAs, me, memberById, quest, reviewers, startedQuests, state, todos, turn } from '../src/state/store'

const DAY = 86_400_000
const HOUR = 3_600_000
const START = Date.parse('2026-12-23T18:00:00+09:00')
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
/** 이 사람의 종에 모이는 것 */
const bell = (id: string): Notice[] =>
  as(id, () => noticesOf({ id, asks: inbox(), todos: todos(), quests: startedQuests(), nameOf: (x) => memberById(x)?.name ?? '', now: Date.now() }))
const news = (id: string) => bell(id).filter((n) => n.kind === 'news').map((n) => `${n.title}: ${n.text}`)
const about = (id: string, title: string) => bell(id).filter((n) => n.title === title)
const team = () => state.members.map((m) => m.id)
const others = (...ids: string[]) => team().filter((id) => !ids.includes(id))
/** 지금 바로 할 수 있는 작업 하나 */
const ready = () => allTasks().find((t) => turn(t.id).kind === 'doer')!

beforeEach(() => {
  mock.timers.enable({ apis: ['Date'], now: START })
  lookAs('m1')
  makeProject('지역 축제', SAMPLE_BRIEF, { due: 20 })
  state.quests = [quest()]
})
afterEach(() => mock.timers.reset())

test('답할 것: 대시보드와 같은 것이 모이고, 새것부터 놓이고, 같은 알림이 두 번 나오지 않는다', () => {
  seedDemo()
  for (const id of ['m1', 'm2', 'm3', 'm4']) {
    const list = bell(id)
    assert.equal(list.filter((n) => n.kind === 'ask').length, as(id, () => inbox()).length)
    assert.equal(new Set(list.map((n) => n.key)).size, list.length)
    assert.deepEqual(list.map((n) => n.at), list.map((n) => n.at).sort((a, b) => b - a))
    assert.ok(list.every((n) => n.at > 0 && n.at <= Date.now()), '언제 생겼는지 모두 안다')
  }
  assert.deepEqual(bell('m1').filter((n) => n.kind === 'ask').map((n) => n.text), [
    '도윤님의 제안이에요. 찬반을 골라 주세요.', '도윤님이 돕겠다고 했어요. 받을지 골라 주세요.', '하린님이 도움을 요청했어요.', '서우님이 결과물을 올렸어요. 확인해 주세요.',
  ])
})

test('소식: 확인받으면 올린 사람에게만 뜨고, 확인한 사람과 다른 팀원에게는 뜨지 않는다', () => {
  const t = ready()
  const doer = t.ownerId!
  as(doer, () => submitTask(t.id, { memo: '다 했어요' }))
  const checker = reviewers(t.id)[0]
  assert.equal(about(checker, t.title)[0].look, 'review')
  assert.deepEqual(news(doer), [])
  pass(0.1)
  as(checker, () => acceptTask(t.id))
  assert.deepEqual(news(doer), [`${t.title}: ${memberById(checker)!.name}님이 결과물을 확인했어요. 진척도가 올랐어요.`])
  assert.equal(about(doer, t.title).find((n) => n.kind === 'news')!.at, Date.now())
  for (const id of others(doer)) assert.deepEqual(news(id), [])
})

test('소식: 다시 부탁받으면 까닭까지 보여 주고, 고쳐서 다시 올리면 사라진다', () => {
  const t = ready()
  const doer = t.ownerId!
  as(doer, () => submitTask(t.id, { memo: '다 했어요' }))
  as(reviewers(t.id)[0], () => sendBackTask(t.id, ['출처'], '출처를 두 개 더 적어 주세요'))
  assert.equal(news(doer).length, 1)
  assert.match(news(doer)[0], /님이 다시 부탁했어요: 출처를 두 개 더 적어 주세요$/)
  assert.equal(bell(doer).find((n) => n.kind === 'news')!.page, 'mine')
  pass(0.01)
  as(doer, () => submitTask(t.id, { memo: '고쳤어요' }))
  assert.deepEqual(news(doer), [])
})

test('소식: 도움을 받기로 하면 새로 맡은 사람에게만 알린다. 받기로 한 사람은 자기가 누른 것이다', () => {
  const t = ready()
  const from = t.ownerId!
  const [helper, other] = others(from)
  as(from, () => askHelp(t.id, '표를 만들 줄 몰라요'))
  pass(0.1)
  as(helper, () => offerHelp(t.id))
  const [offer] = about(from, t.title).filter((n) => n.kind === 'ask')
  assert.equal(offer.at, Date.now(), '나선 때가 알림의 때다')
  assert.equal(about(other, t.title)[0].text, `${memberById(from)!.name}님이 도움을 요청했어요.`)
  pass(0.1)
  as(from, () => answerHelp(t.id, helper, true))
  assert.deepEqual(news(helper), [`${t.title}: ${memberById(from)!.name}님이 도움을 받기로 했어요. 이제 내가 맡아요.`])
  assert.deepEqual(news(from), [])
  assert.deepEqual(news(other), [])

  // 넘겨받은 뒤의 결과는 처음 맡았던 사람이 아니라 지금 하는 사람의 소식이다
  as(helper, () => submitTask(t.id, { memo: '이어서 했어요' }))
  as(reviewers(t.id)[0], () => acceptTask(t.id))
  assert.ok(news(helper).some((x) => x.includes('결과물을 확인했어요')))
  assert.deepEqual(news(from), [])
})

test('소식: 낸 제안이 통과되거나 부결되면 낸 사람에게만 알린다', () => {
  const t = allTasks().at(-1)!
  propose({ kind: 'due', day: '2027-01-10', time: '18:00' }, '시험과 겹쳐요')
  propose({ kind: 'day', taskId: t.id, day: '2026-12-30' }, '먼저 끝내요')
  const [due, day] = quest().motions
  const [a, b] = others('m1')
  assert.ok(bell(a).some((n) => n.title === '최종 제출을 1/10 18:00으로 바꾸기'))
  for (const id of [a, b]) as(id, () => vote(due.id, true))
  for (const id of [a, b]) as(id, () => vote(day.id, false))
  assert.deepEqual(news('m1').sort(), [`목표일을 12/30로 바꾸기: ${t.title}: 내가 낸 제안이 부결됐어요.`, '최종 제출을 1/10 18:00으로 바꾸기: 내가 낸 제안이 통과됐어요.'])
  for (const id of others('m1')) assert.deepEqual(news(id), [])
})

test('소식: 팀이 내 작업을 넘기면 알리고, 누가 이어서 맡았는지도 알린다', () => {
  const t = ready()
  const doer = t.ownerId!
  const [a, b, c] = others(doer)
  pass(12)
  as(a, () => propose({ kind: 'handover', taskId: t.id }, '연락이 안 돼요'))
  assert.match(about(doer, t.title).find((n) => n.kind === 'ask')!.text, /계속할지 답해 주세요/)
  as(b, () => vote(quest().motions.at(-1)!.id, true))
  assert.deepEqual(news(doer), [`${t.title}: 팀이 다른 사람에게 넘기기로 했어요.`])
  assert.ok(bell(c).some((n) => n.title === t.title && n.look === 'open'))
  assert.ok(!about(a, t.title).length && news(a).length === 1, '넘기자고 한 사람은 통과됐다는 소식만 받는다')
  pass(0.1)
  as(c, () => takeTask(t.id))
  assert.deepEqual(news(doer), [`${t.title}: ${memberById(c)!.name}님이 이어서 맡았어요.`, `${t.title}: 팀이 다른 사람에게 넘기기로 했어요.`])
  assert.deepEqual(news(c), [])
})

test('소식: 새로 더한 작업은 더한 사람을 뺀 모두에게 알리고, 누가 맡아도 남의 일이라 알리지 않는다', () => {
  addTask(state.project.topics[0].subs[0].id, '현장 답사', 3)
  assert.deepEqual(team().map((id) => about(id, '현장 답사').length), [0, 1, 1, 1])
  as('m2', () => takeTask(allTasks().find((t) => t.title === '현장 답사')!.id))
  for (const id of team()) assert.deepEqual(news(id), [])
})

test(`소식: 마친 것은 마친 사람을 뺀 모두에게, ${NEWS_DAYS}일이 지나면 목록에서 빠진다`, () => {
  demoFinish()
  as('m2', () => handIn('과제 게시판'))
  assert.equal(about('m1', '최종 제출')[0].text, '도윤님이 냈다고 했어요. 정말 냈는지 확인해 주세요.')
  as('m1', () => finishProject(''))
  const done = '지역 축제: 나님이 제출을 확인해서 프로젝트를 마쳤어요.'
  for (const id of others('m1')) assert.ok(news(id).includes(done))
  assert.ok(!news('m1').includes(done))
  pass(NEWS_DAYS - 0.01)
  assert.ok(news('m2').includes(done))
  pass(0.02)
  assert.deepEqual(news('m2'), [])
})

test('목표일: 내일까지 → 오늘까지 → 늦음으로 하루마다 새 알림이 된다. 해가 바뀌어도 맞다', () => {
  const t = ready()
  const doer = t.ownerId!
  state.plan.days[t.id] = '2027-01-01'
  const due = () => about(doer, t.title).filter((n) => n.kind === 'due')
  pass(7) // 12월 30일
  assert.deepEqual(due(), [])
  const seen: string[] = []
  for (const text of ['내일까지예요.', '오늘까지예요.', '목표일이 1일 지났어요.']) {
    pass(1)
    assert.equal(due().length, 1)
    assert.equal(due()[0].text, text)
    assert.ok(!seen.includes(due()[0].key))
    seen.push(due()[0].key)
  }
  pass(1)
  assert.equal(due()[0].key, seen[2], '늦은 것을 날마다 새로 알려 다그치지 않는다')
  assert.equal(due()[0].text, '목표일이 2일 지났어요.')
  as(doer, () => submitTask(t.id, { memo: '다 했어요' }))
  assert.deepEqual(due(), [], '올리면 사라진다')
})

test('목표일: 앞 작업을 기다리는 일은 내일까지라고만 하고, 지나도 늦었다고 하지 않는다', () => {
  const t = allTasks().find((x) => turn(x.id).kind === 'before')!
  state.plan.days[t.id] = '2026-12-24'
  const due = () => about(t.ownerId!, t.title).filter((n) => n.kind === 'due')
  assert.equal(due()[0].text, '내일까지예요. 앞 작업을 기다리고 있어요.')
  pass(2)
  assert.deepEqual(due(), [])
})

test('브라우저 알림: 새것만 한 번 띄우고, 목표일은 본 뒤에도 아침 9시가 지나면 한 번 띄운다', () => {
  const mid = ready()
  const doer = mid.ownerId!
  state.plan.days[mid.id] = '2026-12-25'
  as(others(doer)[0], () => propose({ kind: 'due', day: '2027-01-10', time: '18:00' }, '시험과 겹쳐요'))
  mock.timers.setTime(Date.parse('2026-12-24T00:10:00'))
  const list = bell(doer)
  const keys = list.map((n) => n.key)
  const tell = (seen: string[], told: string[]) => toTell(list, seen, told, Date.now()).map((n) => n.kind)
  assert.deepEqual(list.map((n) => n.kind), ['due', 'ask'])
  assert.deepEqual(tell([], []), ['ask'], '자정에 목표일로 깨우지 않는다')
  assert.deepEqual(tell(keys, []), [])
  mock.timers.tick(9 * HOUR)
  assert.deepEqual(tell([], []), ['due', 'ask'])
  assert.deepEqual(tell(keys, []), ['due'], '종에서 이미 본 소식은 빼고, 목표일은 그날 한 번 더 알린다')
  assert.deepEqual(tell(keys, keys), [])
})

test('본 알림: 사람마다 따로 기억하고, 저장할 수 없는 곳에서도 멈추지 않는다', () => {
  markSeen('m1', ['a', 'b'])
  markSeen('m2', ['c'])
  markTold('m1', ['a'])
  wantAlerts(true)
  assert.deepEqual([seenBy('m1'), seenBy('m2'), seenBy('m3')], [['a', 'b'], ['c'], []])
  assert.deepEqual([toldTo('m1'), toldTo('m2'), alertsWanted()], [['a'], [], true])
  markSeen('m1', ['b'])
  assert.deepEqual([seenBy('m1'), toldTo('m1')], [['b'], ['a']], '지금 목록에 있는 것만 남는다')
  wantAlerts(false)
})

test('기다리다 지난 제안도 정해진 때를 알림의 때로 쓴다', () => {
  propose({ kind: 'due', day: '2027-01-10', time: '18:00' }, '시험과 겹쳐요')
  as(others('m1')[0], () => vote(quest().motions[0].id, true))
  pass(3)
  settle()
  assert.equal(bell('m1').find((n) => n.kind === 'news')!.at, Date.now())
})
