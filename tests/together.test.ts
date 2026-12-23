// 실행: npx tsx --test tests/*.test.ts
// 따로 만든 기능들이 한 프로젝트에서 만나는 곳을 본다: 함께 쓰기 × 팀원 바뀜 × 확인 취소 × 마치기 × 트로피 × 개인정보 가리기.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { readAiAnswer } from '../src/core/brief'
import { SAMPLE_BRIEF } from '../src/core/sample'
import { mergePack, pickPack, putPack, type Pack, type Saved } from '../src/core/shared'
import { demoFinish, makeProject } from '../src/state/demo'
import { newMember } from '../src/state/mock'
import {
  acceptTask, addMember, addTask, assignAll, canCancelAccept, cancelAccept, finishProject, handIn, newProject, propose, REMOVED, sendBackTask, settle, startProject,
  submitTask, takeTask, vote,
} from '../src/state/project'
import { joinOf, leaveOf } from '../src/state/team'
import { markRevealed, pendingReveal } from '../src/state/trophy'
import { allTasks, contribution, lookAs, overallProgress, profileOf, quest, reviewers, state, turn } from '../src/state/store'

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x))
const snap = (): Saved => copy({ quests: state.quests, current: state.current, people: state.people, profiles: state.profiles })
const open = (s: Saved) => Object.assign(state, copy(s))
const pack = (s: Saved): Pack => pickPack(s, s.current)!
/** 이 상태에서 시작한 기기에서 id가 되어 무언가를 하고, 그 기기의 상태를 돌려준다 */
const device = (s: Saved, id: string, act: () => void): Saved => {
  open(s)
  lookAs(id)
  act()
  return snap()
}
/** mine 기기가 먼저 저장된 theirs를 받아 합친 뒤의 모습 */
const meet = (base: Saved, mine: Saved, theirs: Saved) => {
  const s = copy(mine)
  putPack(s, mergePack(pack(base), pack(mine), pack(theirs)))
  open(s)
  settle()
}
const memo = { memo: '다 했어요' }
const others = (id: string) => quest().team.filter((x) => x !== id)
/** 나머지 팀원이 모두 찬성해서 바꾼다 */
const agree = (by: string, change: Parameters<typeof propose>[0]) => {
  lookAs(by)
  propose(change, '팀에서 정했어요')
  const { id } = quest().motions.at(-1)!
  for (const x of others(by)) {
    if (quest().motions.find((m) => m.id === id)!.end || ('who' in change && change.who === x)) continue
    lookAs(x)
    vote(id, true)
  }
  assert.ok(quest().motions.find((m) => m.id === id)!.end?.passed)
}

/** 앞의 시험에서 팀원이 바뀌었을 수 있어서, 늘 처음 상태에서 시작한다 */
const clean = snap()
let base: Saved
beforeEach(() => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-23T18:00:00+09:00') })
  open(clean)
  lookAs('m1')
  makeProject('지역 축제', SAMPLE_BRIEF)
  quest().shared = { seats: {}, files: [] }
  base = snap()
})
afterEach(() => mock.timers.reset())

test('이미 시작한 프로젝트는 옛 화면에서 다시 시작해도 올라온 결과물이 남는다', () => {
  const t = allTasks().find((x) => turn(x.id).kind === 'doer')!
  lookAs(t.ownerId!)
  submitTask(t.id, memo)
  const was = copy(quest().plan)
  lookAs('m1')
  assignAll()
  startProject()
  assert.deepEqual(copy(quest().plan), was)
  assert.equal(state.screen, 'project')
})

test('나간 사람의 결과물을 되돌리면 맡을 사람을 새로 찾는다', () => {
  const t = allTasks().find((x) => turn(x.id).kind === 'doer' && x.ownerId !== 'm1' && reviewers(x.id).length === 1)!
  const [gone, by] = [t.ownerId!, reviewers(t.id)[0]]
  lookAs(gone)
  submitTask(t.id, memo)
  lookAs(by)
  acceptTask(t.id)
  agree(others(gone)[0], leaveOf(gone))
  lookAs(by)
  cancelAccept(t.id)
  sendBackTask(t.id, ['완료 조건'], '표를 넣어 주세요')
  assert.equal(quest().plan.works[t.id].doer, '')
  assert.equal(turn(t.id).kind, 'open')
  // 남은 사람이 이어받아 끝낼 수 있다
  lookAs(others(by)[0])
  takeTask(t.id)
  submitTask(t.id, memo)
  assert.equal(quest().plan.works[t.id].status, 'submitted')
})

test('새 팀원 제안은 다른 기기가 같은 별명을 알고 있어도 투표로 정한다', () => {
  const asked = device(base, 'm2', () => propose(joinOf('민수'), '새로 왔어요'))
  const c = copy(base)
  c.people.push({ ...newMember('u-far', '민수', 1) })
  meet(base, c, asked)
  assert.equal(quest().motions.at(-1)!.end, undefined)
  const { id, change } = quest().motions.at(-1)!
  for (const x of ['m1', 'm3', 'm4']) {
    if (quest().motions.at(-1)!.end) break
    lookAs(x)
    vote(id, true)
  }
  const who = 'who' in change ? change.who : ''
  assert.ok(quest().team.includes(who))
  assert.equal(state.people.find((p) => p.id === who)!.name, '민수')
})

test('마치는 사이에 다른 기기에서 확인을 취소하거나 작업을 더해도 마친 모습 그대로다', () => {
  lookAs('m1')
  demoFinish()
  const before = snap()
  const done = device(before, 'm1', () => {
    handIn('게시판')
    lookAs('m3')
    finishProject('첫 축제')
  })
  const check = () => {
    assert.ok(quest().finishedAt)
    assert.equal(overallProgress(), 1)
    for (const id of quest().team) assert.equal(profileOf(id).earned![quest().id] >= contribution(id).finished, true)
  }
  open(before)
  const [who, taskId] = quest().team.flatMap((id) => {
    lookAs(id)
    return allTasks().filter((t) => canCancelAccept(t.id)).map((t) => [id, t.id])
  })[0]
  meet(before, device(before, who, () => cancelAccept(taskId)), done)
  check()
  const sub = quest().project.topics[0].subs[0].id
  const added = device(before, 'm2', () => addTask(sub, '빠진 일', 3))
  meet(before, added, done)
  check()
  assert.equal(quest().plan.removed.at(-1)!.task.title, '빠진 일', '더한 작업은 지운 작업에 남는다')
  // 반대로, 마친 쪽이 나중에 합쳐도 같다
  meet(before, done, added)
  check()
})

test('둘이 거의 같이 마쳐도 이미 본 트로피의 모양이 바뀌거나 다시 뜨지 않는다', () => {
  lookAs('m1')
  demoFinish()
  lookAs('m1')
  handIn('게시판')
  const before = snap()
  const theirs = device(before, 'm3', () => finishProject('첫 축제'))
  mock.timers.tick(1000)
  const mine = device(before, 'm2', () => {
    finishProject('첫 축제')
    markRevealed(quest().id)
  })
  meet(before, mine, theirs)
  lookAs('m2')
  assert.deepEqual(profileOf('m2').trophies.at(-1)!.parts, mine.profiles.m2.trophies.at(-1)!.parts)
  assert.equal(pendingReveal(), undefined)
  assert.equal(profileOf('m2').xp, mine.profiles.m2.xp, '경험치도 한 번만 받는다')
  assert.equal(profileOf('m2').trophies.filter((x) => x.id === quest().id).length, 1)
})

test('개인정보: 파일 이름, 별명, 붙여 넣은 AI 답변의 학번과 연락처도 가린다', () => {
  const t = allTasks().find((x) => turn(x.id).kind === 'doer')!
  lookAs(t.ownerId!)
  submitTask(t.id, { file: new File(['가'], '20231234_자료조사.txt', { type: 'text/plain' }) })
  assert.equal(quest().plan.works[t.id].rounds.at(-1)!.file!.name, '[학번]_자료조사.txt')
  assert.ok(!('name' in joinOf('20231234')) || !/\d/.test(joinOf('20231234').name))

  lookAs('m1')
  newProject()
  addMember('20231234')
  assert.ok(!state.people.some((p) => /\d{6}/.test(p.name)))

  const a = readAiAnswer(JSON.stringify({
    tasks: [{ kind: 'slides' }, { title: '섭외 010-1234-5678 연락', sub: '섭외', role: 'pm' }],
    terms: [{ name: '제출', text: '파일 이름은 20231234_발표, 문의 a@b.ac.kr' }],
  }), SAMPLE_BRIEF)
  const text = JSON.stringify([a.tasks, a.terms])
  assert.ok(text.includes('[전화번호]') && text.includes('[이메일]') && !/010-1234|20231234|a@b/.test(text), text)
})

test('그사이 팀이 지운 작업을 누르면 무슨 일인지 우리말로 알린다', () => {
  const t = allTasks().find((x) => turn(x.id).kind === 'doer')!
  agree('m1', { kind: 'remove', taskId: t.id })
  for (const act of [() => submitTask(t.id, memo), () => acceptTask(t.id), () => sendBackTask(t.id, [], '다시'), () => cancelAccept(t.id)]) assert.throws(act, { message: REMOVED })
})
