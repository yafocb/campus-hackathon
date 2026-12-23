// 실행: npx tsx --test tests/*.test.ts
// 잘못 누른 확인 되돌리기, 시작한 뒤에 작업 고치기, 팀원이 적은 글에서 연락처 가리기.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { addDays } from '../src/core/dates'
import { XP_PER_POINT } from '../src/core/growth'
import { scrubShort } from '../src/core/safety'
import { SAMPLE_BRIEF } from '../src/core/sample'
import type { Edit } from '../src/core/vote'
import { demoDay, demoFinish, makeProject } from '../src/state/demo'
import { emotes, growthOf } from '../src/state/growth'
import { hiddenNote } from '../src/state/hide'
import {
  acceptTask, addSubTopic, addTask, addTopic, askHelp, canCancelAccept, cancelAccept, checks, editTask, finishProject, handIn, propose,
  say, sendBackTask, setStatus, splitWork, submitTask, vote,
} from '../src/state/project'
import {
  allDone, allTasks, contribution, lookAs, me, overallProgress, planTask, profileOf, quest, reviewers, state, subProgress, turn,
} from '../src/state/store'

const DAY = 86_400_000
const PHONE = '010-1234-5678'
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
const others = (...ids: string[]) => state.members.map((m) => m.id).filter((id) => !ids.includes(id))
const upload = (title: string) => as(task(title).ownerId!, () => submitTask(task(title).id, { memo: '다 했어요' }))
/** 이어받는 사람이 확인하고, 확인한 사람의 id를 돌려준다 */
const accept = (title: string): string => {
  const [by] = reviewers(task(title).id)
  as(by, () => acceptTask(task(title).id))
  return by
}
/** 나와 제안한 사람을 뺀 둘이 마지막 제안에 답한다 */
const answer = (yes: boolean) => {
  const m = quest().motions.at(-1)!
  others('m1', m.by).slice(0, 2).forEach((id) => as(id, () => vote(m.id, yes)))
}
const edit = (title: string, to: Partial<Edit>): Edit => {
  const { id, hours, doneWhen } = planTask(task(title).id)!
  return { kind: 'edit', taskId: id, title, hours, doneWhen, ...to }
}
/** 걸리는 시간으로 다시 센 진척도. 화면의 퍼센트와 늘 같아야 한다 */
const counted = () => {
  const { tasks, works } = state.plan
  const sum = (xs: typeof tasks) => xs.reduce((a, t) => a + t.hours, 0)
  return sum(tasks.filter((t) => works[t.id].status === 'done')) / sum(tasks)
}
const same = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} = ${b}`)

beforeEach(() => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-23T18:00:00+09:00') })
  lookAs('m1')
  makeProject('지역 축제', SAMPLE_BRIEF)
})
afterEach(() => mock.timers.reset())

test('확인 취소: 올랐던 경험치와 진척도, 밀렸던 목표일이 그대로 돌아온다', () => {
  const title = '설문 문항 만들기'
  const { id, ownerId } = task(title)
  const doer = ownerId!
  mock.timers.setTime(new Date(`${state.plan.days[id]}T18:00:00+09:00`).getTime() + 3 * DAY) // 사흘 늦게 올린다
  upload(title)
  const shot = () => structuredClone({
    xp: growthOf(doer), saved: profileOf(doer).xp, works: state.plan.works, days: state.plan.days, rate: overallProgress(), score: contribution(doer),
  })
  const before = shot()
  const by = accept(title)
  const after = shot()
  same(after.xp.xp - before.xp.xp, Math.round(state.plan.result!.points[id] * XP_PER_POINT))
  assert.ok(after.rate > before.rate && emotes.has(doer))
  assert.notDeepEqual(after.days, before.days)

  assert.ok(as(by, () => canCancelAccept(id)))
  as(by, () => cancelAccept(id))
  assert.deepEqual(shot(), before)
  assert.equal(emotes.has(doer), false)
  assert.equal(turn(id).kind, 'review')
  assert.deepEqual([quest().log.at(-1)!.what, quest().log.at(-1)!.who, quest().log.at(-1)!.task], ['확인을 취소했어요', by, title])

  // 다시 확인하면 처음 확인했을 때와 같다
  accept(title)
  assert.deepEqual({ ...shot(), works: 0 }, { ...after, works: 0 })
})

test('확인 취소: 그 사이에 팀이 바꾼 목표일은 건드리지 않는다', () => {
  const [first, next] = ['설문 문항 만들기', '설문 돌리고 모으기']
  mock.timers.setTime(new Date(`${state.plan.days[task(first).id]}T18:00:00+09:00`).getTime() + 3 * DAY)
  upload(first)
  const by = accept(first)
  const day = addDays(state.plan.days[task(next).id], 1)
  propose({ kind: 'day', taskId: task(next).id, day }, '하루만 더 필요해요')
  answer(true)
  as(by, () => cancelAccept(task(first).id))
  assert.equal(state.plan.days[task(next).id], day)
})

test('확인 취소: 남이 누르거나, 이어받은 작업에 결과물이 올라오면 안 된다', () => {
  const title = '설문 문항 만들기'
  const { id, ownerId } = task(title)
  assert.throws(() => cancelAccept(id), /확인이 끝난 작업이 아니에요/)
  upload(title)
  const by = accept(title)
  for (const who of others(by)) {
    assert.equal(as(who, () => canCancelAccept(id)), false)
    assert.throws(() => as(who, () => cancelAccept(id)), /확인한 사람만/)
  }
  const xp = growthOf(ownerId!).xp
  upload('설문 돌리고 모으기')
  assert.equal(as(by, () => canCancelAccept(id)), false)
  assert.throws(() => as(by, () => cancelAccept(id)), /결과물이 올라와서/)
  assert.equal(state.plan.works[id].status, 'done')
  assert.equal(growthOf(ownerId!).xp, xp)
})

test('확인 취소: 제출했다고 알리거나 마친 뒤에는 안 된다', () => {
  demoFinish()
  assert.ok(allDone())
  const last = allTasks().find((t) => !state.plan.tasks.some((x) => x.after.includes(t.id)))!
  const { by } = state.plan.works[last.id].rounds.at(-1)!.ok!
  assert.ok(as(by, () => canCancelAccept(last.id)), '모두 끝났어도 내기 전에는 취소할 수 있다')
  as('m2', () => handIn('과제 게시판'))
  const refused = () => {
    assert.equal(as(by, () => canCancelAccept(last.id)), false)
    assert.throws(() => as(by, () => cancelAccept(last.id)), /제출했다고 알린 뒤/)
    assert.equal(overallProgress(), 1)
  }
  refused()
  finishProject('')
  assert.ok(quest().finishedAt)
  const xp = growthOf(last.ownerId!).xp
  refused()
  assert.equal(growthOf(last.ownerId!).xp, xp)
})

test('작업 고치기: 담당자가 이름만 바꾸면 바로 바뀌고, 목록과 상태창도 따라 바뀐다', () => {
  const { id, ownerId } = task('자료 조사 1')
  const doer = ownerId!
  as(doer, () => editTask(edit('자료 조사 1', { title: '  축제 사례 조사 ' })))
  assert.equal(planTask(id)!.title, '축제 사례 조사')
  assert.equal(task('축제 사례 조사').id, id)
  assert.equal(quest().motions.length, 0)
  assert.equal(quest().log.at(-1)!.what, '작업 이름을 바꿨어요: 자료 조사 1 → 축제 사례 조사')
  assert.ok(state.members.find((m) => m.id === doer)!.status.includes('축제 사례 조사'))

  // 담당자가 아니면 이름도 팀에 묻는다
  as(others(doer)[0], () => {
    assert.throws(() => editTask(edit('축제 사례 조사', { title: '내 마음대로' })), /이유를 적어/)
    editTask(edit('축제 사례 조사', { title: '사례 조사' }), '짧은 이름이 좋아요')
  })
  assert.equal(planTask(id)!.title, '축제 사례 조사')
  assert.equal(quest().motions.length, 1)
})

test('작업 고치기: 시간과 완료 조건은 과반이 찬성해야 바뀌고, 점수는 가산점 배율을 지킨다', () => {
  upload('자료 조사 1')
  accept('자료 조사 1')
  const { id, ownerId, hours } = task('PPT 디자인')
  const { result, days } = state.plan
  const [points, day, share] = [result!.points[id], { ...days }, contribution(ownerId!).assigned]
  same(points, hours * 1.2)
  const [rate, sub] = [overallProgress(), state.project.topics.flatMap((t) => t.subs).find((s) => s.tasks.some((t) => t.id === id))!]

  editTask(edit('PPT 디자인', { hours: hours + 4, doneWhen: ['15장 이내', ' ', '발표자 메모', '발표자 메모'] }), '발표가 길어졌어요')
  assert.equal(task('PPT 디자인').hours, hours, '제안만으로는 바뀌지 않는다')
  assert.match(quest().log.at(-1)!.what, new RegExp(`작업 고치기, ${hours}시간 → ${hours + 4}시간 · 조건 더하기: 발표자 메모 · 조건 빼기: .*발표가 길어졌어요`))
  answer(true)
  assert.equal(quest().motions.at(-1)!.end?.passed, true)
  assert.equal(task('PPT 디자인').hours, hours + 4)
  assert.deepEqual(checks(id).slice(0, 2), ['15장 이내', '발표자 메모'])
  same(result!.points[id], (hours + 4) * 1.2)
  assert.deepEqual(state.plan.days, day, '목표일은 그대로다')
  assert.equal(contribution(ownerId!).assigned, share, '맡은 점수는 시작할 때 정해진다')

  // 할 일이 늘었으니 진척도는 내려가고, 다시 센 값과 같다
  assert.ok(overallProgress() < rate)
  same(overallProgress(), counted())
  assert.equal(subProgress(sub.id), 0)
  demoFinish()
  assert.equal(overallProgress(), 1)
  same(contribution(ownerId!).finished, state.plan.tasks.filter((t) => state.plan.works[t.id].doer === ownerId).reduce((a, t) => a + result!.points[t.id], 0))
})

test('작업 고치기: 말이 되지 않는 값은 제안할 수 없다', () => {
  const no = (to: Partial<Edit>, why: RegExp) => assert.throws(() => editTask(edit('발표 원고', to), '바꿔요'), why)
  no({ hours: 0 }, /1부터 20/)
  no({ hours: 21 }, /1부터 20/)
  no({ hours: 2.5 }, /1부터 20/)
  no({ hours: Number('두 시간') }, /1부터 20/)
  no({ title: ' ', hours: 5 }, /이름을 적어/)
  no({ doneWhen: [' ', ''] }, /하나 이상/)
  no({}, /바뀐 내용이 없어요/)
  assert.throws(() => as(task('발표 원고').ownerId!, () => editTask(edit('발표 원고', { title: '' }))), /이름을 적어/)
  assert.equal(quest().motions.length, 0)
})

test('작업 고치기: 끝난 작업은 고칠 수 없고, 답을 모으는 사이에 끝나면 반영하지 않는다', () => {
  const title = '자료 조사 1'
  const { id, hours } = task(title)
  editTask(edit(title, { hours: 9 }), '사례가 늘었어요')
  as(others('m1')[0], () => vote(quest().motions[0].id, true))
  upload(title)
  assert.equal(quest().motions[0].end, undefined, '올리기만 했으면 아직 고칠 수 있다')
  accept(title)
  assert.equal(quest().motions[0].end?.passed, false)
  assert.equal(planTask(id)!.hours, hours)
  assert.throws(() => editTask(edit(title, { hours: 9 }), '다시'), /끝난 작업은 고칠 수 없어요/)
  assert.throws(() => as(task(title).ownerId!, () => editTask(edit(title, { title: '몰래' }))), /끝난 작업은 고칠 수 없어요/)
})

test('작업 고치기: 제안에 답을 모으는 동안 작업이 달라지지 않아서, 옛 내용으로 덮어쓰지 않는다', () => {
  const t = allTasks().find((x) => x.ownerId === 'm1' && x.hours >= 4)!
  const { hours } = t
  as('m2', () => editTask(edit(t.title, { hours: hours + 2 }), '일이 더 많아요'))
  assert.throws(() => splitWork(t.id, '앞', { title: '뒤', hours: 1 }), /제안이 끝난 뒤/)
  assert.throws(() => editTask(edit(t.title, { title: '새 이름' })), /제안이 끝난 뒤/)
  assert.throws(() => editTask(edit(t.title, { hours: 1 }), '줄여요'), /같은 제안이 이미/)
  answer(false)
  assert.equal(quest().motions[0].end?.passed, false)
  splitWork(t.id, '앞', { title: '뒤', hours: 1 })
  assert.equal(task('앞').hours + task('뒤').hours, hours)
})

test('가상 팀원은 고치자는 제안에도 답하고, 고친 뒤에도 끝까지 간다', () => {
  editTask(edit('발표 원고', { hours: 5 }), '원고가 길어요')
  demoDay()
  demoDay()
  assert.equal(task('발표 원고').hours, 5)
  demoFinish()
  assert.equal(overallProgress(), 1)
})

test('가리기: 채팅, 메모, 이유, 이름에 적은 연락처를 저장하기 전에 가린다', () => {
  const told = () => hiddenNote()
  const safe = `[전화번호]로 연락 주세요`
  const raw = `${PHONE}로 연락 주세요`
  say(raw)
  assert.equal(state.chat.at(-1)!.text, safe)
  assert.equal(told(), '전화번호를 가리고 올렸어요')
  assert.equal(told(), '', '한 번만 알린다')
  say('메일은 hong@univ.ac.kr, 학번 20231234, 900101-1234567이에요')
  assert.equal(state.chat.at(-1)!.text, '메일은 [이메일], 학번 [학번], [주민등록번호]이에요')
  assert.equal(told(), '주민등록번호, 이메일, 학번을 가리고 올렸어요')

  const mine = allTasks().find((t) => t.ownerId === 'm1' && t.hours > 1)!
  askHelp(mine.id, raw)
  assert.equal(state.plan.works[mine.id].help!.note, safe)
  propose({ kind: 'remove', taskId: mine.id }, raw)
  assert.equal(quest().motions.at(-1)!.why, safe)
  editTask({ ...edit(mine.title, {}), title: `문의 ${PHONE}` })
  assert.equal(planTask(mine.id)!.title, '문의 [전화번호]')
  splitWork(mine.id, `앞 ${PHONE}`, { title: `뒤 ${PHONE}`, hours: 1 })
  addTask(state.project.topics[0].subs[0].id, `답사 ${PHONE}`, 2)
  addTopic(`주제 ${PHONE}`)
  addSubTopic(state.project.topics.at(-1)!.id, `소주제 ${PHONE}`, 'pm')
  setStatus(raw)
  assert.equal(me().status, safe)

  const first = allTasks().find((t) => turn(t.id).kind === 'doer')!
  as(first.ownerId!, () => submitTask(first.id, { memo: raw }))
  as(reviewers(first.id)[0], () => sendBackTask(first.id, [checks(first.id)[0]], raw))
  assert.equal(state.plan.works[first.id].rounds[0].memo, safe)
  assert.equal(state.plan.works[first.id].rounds[0].back!.note, safe)
  demoFinish()
  handIn(raw)
  assert.equal(quest().handed!.where, safe)
  assert.ok(!JSON.stringify(quest()).includes(PHONE), '기록을 포함해 어디에도 번호가 남지 않는다')
})

test('가리기: 규칙에 어긋나 저장하지 못했으면 가렸다고 알리지 않는다', async () => {
  propose({ kind: 'remove', taskId: task('발표 원고').id }, '필요 없어요')
  hiddenNote()
  assert.throws(() => propose({ kind: 'remove', taskId: task('발표 원고').id }, PHONE), /같은 제안/)
  assert.throws(() => sendBackTask(task('발표 원고').id, [], PHONE))
  await Promise.resolve()
  assert.equal(hiddenNote(), '')
})

test('가리기: 주소, 날짜, 분량, 별명은 그대로 둔다', () => {
  for (const text of [
    'https://news.example.com/article/2026123456/0212345678 참고',
    '회의는 https://example.com/j/20123456789?tel=010-1234-5678 로 오세요',
    '설문지 docs.example.com/forms/d/2026123456/edit',
    '12/30(수) 오후 3시 30분에 만나요. 19:00~21:00도 좋아요',
    '마감 20270108, 2026-2027학년도, 2026년 2학기, 상금 20000000원',
    '설문은 30명 이상, 보고서는 2000자 이상, 표는 3개예요',
    '조장 지원님, 담당자 지원님이랑 환님이 확인해 주세요',
    '조원: 지원, 환, 알라노',
    '지원 교수님께 여쭤보고 조사 20261230까지 끝내요',
    'p값은 0.0213456789, 상관계수는 0.198765432예요',
  ]) assert.deepEqual(scrubShort(text), { text, found: [] })
  // 띄어쓰기 없는 긴 글을 붙여 넣어도 화면이 멈추지 않는다
  const from = performance.now()
  scrubShort('iVBORw0KGgo'.repeat(10_000))
  assert.ok(performance.now() - from < 1000)
  // 주소 옆에 적은 번호는 가린다
  assert.equal(scrubShort(`https://example.com/a (${PHONE})`).text, 'https://example.com/a ([전화번호])')
  assert.equal(scrubShort(`hong@univ.ac.kr/${PHONE}`).text, '[이메일]/[전화번호]')

  const id = allTasks().find((t) => turn(t.id).kind === 'doer')!.id
  const link = 'https://example.com/board/2026123456'
  as(task(planTask(id)!.title).ownerId!, () => submitTask(id, { link, memo: `${link} 에 올렸어요` }))
  assert.deepEqual([state.plan.works[id].rounds[0].link, state.plan.works[id].rounds[0].memo], [link, `${link} 에 올렸어요`])
})
