// 실행: npx tsx --test tests/*.test.ts
// 두 기기에서 같은 프로젝트를 동시에 고친 상황을 실제 기능으로 만들어, 합친 뒤에도 앱의 약속이 지켜지는지 본다.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { newProfile } from '../src/core/growth'
import { SAMPLE_BRIEF } from '../src/core/sample'
import {
  addSeat, isReal, isScrapped, mergePack, mergeProfile, mergeSaved, newCode, newPersonId, pickPack, putPack, readCode, readPack, renameIn, takeSeat, type Pack, type Saved,
} from '../src/core/shared'
import { WAIT_DAYS } from '../src/core/vote'
import { demoFinish, makeProject } from '../src/state/demo'
import { newMember } from '../src/state/mock'
import {
  acceptTask, addTask, askHelp, assignAll, checks, finishProject, handIn, newProject, offerHelp, propose, readBrief, say, sendBackTask, setDue, settle,
  splitWork, startProject, submitTask, takeTask, vote,
} from '../src/state/project'
import { leaveOf } from '../src/state/team'
import { drawTrophyParts } from '../src/state/trophy'
import { allTasks, lookAs, overallProgress, planTask, quest, reviewers, state, tasksOf, turn } from '../src/state/store'

const DAY = 86_400_000
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x))
const snap = (): Saved => copy({ quests: state.quests, current: state.current, people: state.people, profiles: state.profiles })
const open = (s: Saved) => Object.assign(state, copy(s))
/** 이 상태에서 시작한 기기에서 id가 되어 무언가를 하고, 그 기기의 상태를 돌려준다 */
const device = (s: Saved, id: string, act: () => void): Saved => {
  open(s)
  lookAs(id)
  act()
  return snap()
}
const pack = (s: Saved): Pack => pickPack(s, s.current)!
/** 서버에 theirs가 먼저 올라가 있고, mine이 나중에 합쳐 보낸다. 합친 것을 mine의 기기에 담아 연다 */
const meet = (base: Saved, mine: Saved, theirs: Saved): Pack => {
  const out = mergePack(pack(base), pack(mine), pack(theirs))
  const s = copy(mine)
  putPack(s, out)
  open(s)
  settle()
  // 합친 것은 어느 쪽에서 다시 합쳐도 그대로다
  assert.deepEqual(copy(mergePack(pack(theirs), pack(theirs), out)), copy(out))
  return out
}
const task = (title: string) => allTasks().find((t) => t.title === title)!
const work = (title: string) => state.plan.works[task(title).id]
const memo = { memo: '다 했어요' }
/** 바로 시작할 수 있고, 확인할 사람이 정해져 있는 작업 */
const ready = () => allTasks().find((t) => turn(t.id).kind === 'doer' && reviewers(t.id).length === 1)!

let base: Saved
beforeEach(() => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-23T18:00:00+09:00') })
  lookAs(state.people[0].id)
  makeProject('지역 축제', SAMPLE_BRIEF)
  quest().shared = { seats: {}, files: [] }
  base = snap()
})
afterEach(() => mock.timers.reset())

test('초대 코드: 헷갈리는 글자가 없는 6글자이고, 붙여 넣은 링크에서도 읽는다', () => {
  for (let i = 0; i < 200; i++) assert.equal(readCode(newCode()).length, 6)
  assert.equal(readCode(' abc-234 '), 'ABC234')
  assert.equal(readCode('https://example.com/?join=ABC234'), 'ABC234')
  assert.equal(readCode('https://example.com/?a=1&join=abc234#x'), 'ABC234')
  for (const no of ['', 'ABC23', 'ABC2345', 'ABC230', 'ABCDEO', '축제축제축제']) assert.equal(readCode(no), '', no)
  assert.ok(isReal(newPersonId()) && !isReal('m2'))
})

test('사람 id 바꾸기: 값과 칸 이름을 모두 바꾸고, 사람이 적은 글은 건드리지 않는다', () => {
  const s = device(base, 'm2', () => {
    say('m2')
    askHelp(allTasks().find((t) => t.ownerId === 'm2')!.id, 'm2')
    propose({ kind: 'due', day: '2027-01-20', time: '18:00' }, 'm2')
  })
  renameIn(s, 'm2', 'u-1')
  const q = pack(s).quest
  assert.deepEqual(q.team, ['m1', 'u-1', 'm3', 'm4'])
  assert.deepEqual([q.chat[0].authorId, q.chat[0].text], ['u-1', 'm2'])
  assert.deepEqual([q.motions[0].by, q.motions[0].why, q.motions[0].votes], ['u-1', 'm2', { 'u-1': true }])
  assert.ok(Object.values(q.plan.works).some((w) => w.doer === 'u-1' && w.help?.note === 'm2'))
  assert.ok(q.plan.result!.load['u-1'] > 0 && !('m2' in q.plan.result!.load))
  assert.ok(s.people.some((p) => p.id === 'u-1' && p.name === '도윤') && s.profiles['u-1'] && !s.profiles.m2)
  const left = JSON.stringify(s, (k, v) => (['text', 'why', 'note', 'what'].includes(k) ? '' : v))
  assert.ok(!left.includes('"m2"'), '옛 id가 남아 있지 않다')
})

test('서로 다른 일: 두 기기에서 동시에 올리고, 말하고, 투표한 것이 모두 남는다', () => {
  open(base)
  const [a, b] = allTasks().filter((t) => turn(t.id).kind === 'doer').filter((t, i, all) => all.findIndex((x) => x.ownerId === t.ownerId) === i)
  propose({ kind: 'due', day: '2027-01-20', time: '18:00' }, '미뤄졌어요')
  const both = snap()
  const mine = device(both, a.ownerId!, () => (submitTask(a.id, memo), say('올렸어요')))
  const theirs = device(both, b.ownerId!, () => (submitTask(b.id, memo), say('저도요'), vote(quest().motions[0].id, false)))
  meet(both, mine, theirs)
  assert.deepEqual([work(a.title).status, work(b.title).status], ['submitted', 'submitted'])
  assert.deepEqual(state.chat.map((c) => c.text).sort(), ['올렸어요', '저도요'])
  assert.equal(quest().motions[0].votes[b.ownerId!], false)
  assert.equal(quest().log.filter((x) => x.what.startsWith('결과물을 올렸어요')).length, 2)
})

test('흩어진 표: 기기마다 한 표씩이라 모자랐던 제안이 합치면 통과되고 한 번만 반영된다', () => {
  open(base)
  propose({ kind: 'due', day: '2027-01-20', time: '18:00' }, '미뤄졌어요')
  const both = snap()
  const id = quest().motions[0].id
  const mine = device(both, 'm2', () => vote(id, true))
  const theirs = device(both, 'm3', () => vote(id, true))
  assert.ok(!pack(mine).quest.motions[0].end && !pack(theirs).quest.motions[0].end)
  meet(both, mine, theirs)
  assert.equal(quest().motions[0].end?.passed, true)
  assert.equal(quest().project.dates.find((d) => d.kind === 'final')!.day, '2027-01-20')
  assert.equal(quest().log.filter((x) => x.what.includes('통과')).length, 1)
})

test('기한이 지난 제안을 두 기기가 따로 정해도 기록은 한 줄이다', () => {
  open(base)
  propose({ kind: 'due', day: '2027-01-20', time: '18:00' }, '미뤄졌어요')
  const both = snap()
  mock.timers.tick(WAIT_DAYS * DAY)
  const mine = device(both, 'm2', () => settle())
  mock.timers.tick(1000)
  meet(both, mine, device(both, 'm3', () => settle()))
  assert.equal(quest().motions[0].end?.passed, false)
  assert.equal(quest().log.filter((x) => x.what.includes('부결')).length, 1)
})

test('확인과 다시 부탁이 엇갈리면 먼저 답한 쪽을 따르고, 상태와 결과물이 어긋나지 않는다', () => {
  open(base)
  const t = ready()
  submitTaskAs(t.ownerId!, t.id)
  mock.timers.tick(WAIT_DAYS * DAY)
  const both = snap()
  const [a, b] = reviewers(t.id)
  const yes = device(both, a, () => acceptTask(t.id))
  mock.timers.tick(1000)
  const no = device(both, b, () => sendBackTask(t.id, [checks(t.id)[0]], '빠졌어요'))
  for (const [mine, theirs] of [[yes, no], [no, yes]]) {
    meet(both, mine, theirs)
    assert.equal(work(t.title).status, 'done')
    assert.equal(work(t.title).rounds[0].back, undefined)
    assert.ok(work(t.title).rounds[0].ok)
    assert.equal(task(t.title).done, true, '목록과 진척도에도 반영된다')
  }
})
const submitTaskAs = (id: string, taskId: string) => {
  lookAs(id)
  submitTask(taskId, memo)
}

test('판단을 맡긴 작업: 되돌렸던 의견이 남아 있어도 확인이 끝난 것으로 본다', () => {
  open(base)
  const t = ready()
  const [reviewer] = reviewers(t.id)
  for (let i = 0; i < 2; i++) {
    submitTaskAs(t.ownerId!, t.id)
    lookAs(reviewer)
    sendBackTask(t.id, [checks(t.id)[0]], `${i}`)
  }
  mock.timers.tick(1000)
  const w = state.plan.works[t.id]
  state.plan.works[t.id] = { ...w, status: 'submitted', judges: { ids: ['m3'], at: Date.now() } }
  const both = snap()
  mock.timers.tick(1000)
  const judge = state.members.find((m) => m.id !== t.ownerId && m.id !== reviewer)!.id
  const done = device(both, judge, () => (state.plan.works[t.id].judges!.ids = [judge], acceptTask(t.id)))
  meet(both, done, device(both, reviewer, () => say('저는 다르게 봤어요')))
  assert.equal(work(t.title).status, 'done')
  assert.ok(work(t.title).rounds.at(-1)!.back, '되돌렸던 의견도 기록에 남는다')
})

test('도움 요청: 결과물을 올린 순간에 나선 사람이 있어도 요청은 닫힌다', () => {
  open(base)
  const t = ready()
  lookAs(t.ownerId!)
  askHelp(t.id)
  const both = snap()
  const other = reviewers(t.id)[0]
  meet(both, device(both, other, () => offerHelp(t.id)), device(both, t.ownerId!, () => submitTask(t.id, memo)))
  assert.equal(work(t.title).status, 'submitted')
  assert.equal(work(t.title).help, undefined)
})

test('맡을 사람 찾기: 둘이 함께 나서면 먼저 나선 사람이 맡고, 나선 기록은 둘 다 남는다', () => {
  open(base)
  addTask(state.project.topics[0].subs[0].id, '현장 답사', 3)
  const both = snap()
  const id = task('현장 답사').id
  meet(both, device(both, 'm3', () => takeTask(id)), device(both, 'm2', () => takeTask(id)))
  assert.equal(work('현장 답사').doer, 'm2')
  assert.equal(task('현장 답사').ownerId, 'm2')
  assert.deepEqual(quest().log.filter((x) => x.what === '이 작업을 맡았어요').map((x) => x.who).sort(), ['m2', 'm3'])
})

test('맡을 사람 찾기: 함께 나섰는데 한 사람이 벌써 올렸으면 올린 사람의 일이고, 스스로 확인할 수 없다', () => {
  open(base)
  addTask(state.project.topics[0].subs[0].id, '현장 답사', 3)
  const both = snap()
  const id = task('현장 답사').id
  const sent = device(both, 'm3', () => (takeTask(id), submitTask(id, memo)))
  const only = device(both, 'm2', () => takeTask(id))
  for (const [mine, theirs] of [[sent, only], [only, sent]]) {
    meet(both, mine, theirs)
    assert.equal(work('현장 답사').doer, 'm3')
    assert.ok(!reviewers(id).includes('m3'))
    lookAs('m3')
    assert.throws(() => acceptTask(id), /스스로 확인할 수 없어요/)
  }
})

test('넘기기로 정하는 사이에 올라온 결과물은 올린 사람의 일로 남고, 스스로 확인할 수 없다', () => {
  open(base)
  const t = ready()
  const [a, b] = state.members.map((m) => m.id).filter((id) => id !== t.ownerId)
  mock.timers.setTime(new Date(`${state.plan.days[t.id]}T18:00:00+09:00`).getTime() + WAIT_DAYS * DAY)
  lookAs(a)
  propose({ kind: 'handover', taskId: t.id }, '답이 없어요')
  const both = snap()
  const passed = device(both, b, () => vote(quest().motions[0].id, true))
  assert.equal(passed.quests.find((q) => q.id === passed.current)!.plan.works[t.id].doer, '')
  meet(both, passed, device(both, t.ownerId!, () => submitTask(t.id, memo)))
  assert.equal(work(t.title).doer, t.ownerId)
  assert.equal(work(t.title).left, undefined)
  assert.ok(!reviewers(t.id).includes(t.ownerId!))
})

test('지우기로 정한 작업에 그사이 올라온 결과물은 되살릴 때 함께 돌아온다', () => {
  open(base)
  const t = ready()
  const [a, b, c] = state.members.map((m) => m.id).filter((id) => id !== t.ownerId)
  lookAs(a)
  propose({ kind: 'remove', taskId: t.id }, '필요 없어요')
  lookAs(b)
  vote(quest().motions[0].id, true)
  const both = snap()
  const gone = device(both, c, () => vote(quest().motions[0].id, true))
  meet(both, device(both, t.ownerId!, () => submitTask(t.id, memo)), gone)
  assert.equal(planTask(t.id), undefined)
  assert.equal(state.plan.works[t.id], undefined)
  assert.equal(state.plan.removed[0].work.rounds.length, 1)
  assert.ok(Number.isFinite(overallProgress()))
  lookAs(a)
  propose({ kind: 'restore', taskId: t.id }, '다시 필요해요')
  for (const id of [b, c]) {
    lookAs(id)
    vote(quest().motions.at(-1)!.id, true)
  }
  assert.equal(work(t.title).rounds[0].memo, memo.memo)
})

test('둘로 나누기와 더하기를 동시에 해도 모든 작업에 상태와 점수가 있다', () => {
  open(base)
  const t = allTasks().find((x) => x.ownerId === 'm1' && x.hours > 2)!
  meet(base, device(base, 'm1', () => splitWork(t.id, '앞', { title: '뒤', hours: 1 })), device(base, 'm2', () => addTask(state.project.topics[0].subs[0].id, '답사', 2)))
  for (const x of state.plan.tasks) {
    assert.ok(state.plan.works[x.id], x.title)
    assert.ok(state.plan.result!.points[x.id] > 0, x.title)
    assert.equal(typeof state.plan.days[x.id], 'string')
  }
  assert.deepEqual(tasksOf(quest()).map((x) => x.id).sort(), state.plan.tasks.map((x) => x.id).sort())
})

test('시작: 둘이 동시에 눌러도 먼저 시작한 쪽의 배정 하나만 남는다', () => {
  newProject()
  readBrief(SAMPLE_BRIEF)
  setDue('2027-01-08')
  assignAll()
  quest().shared = { seats: {}, files: [] }
  const both = snap()
  const go = (mine: boolean) => device(both, 'm1', () => {
    if (mine) state.plan.auctions = [{ taskId: 't1', mult: 1.3, winner: 'm4', by: 'hand' }]
    assignAll()
    startProject()
  })
  const theirs = go(false)
  meet(both, go(true), theirs)
  assert.deepEqual(state.plan.result, theirs.quests.find((q) => q.id === theirs.current)!.plan.result)
  for (const t of state.plan.tasks) assert.equal(state.plan.works[t.id].doer, state.plan.result!.owner[t.id])
})

test('마치기: 두 기기에서 함께 눌러도 경험치와 트로피는 한 번만 받는다', () => {
  open(base)
  demoFinish()
  lookAs('m1')
  handIn('과제 게시판')
  const both = snap()
  const before = both.profiles.m2?.xp ?? 0
  const alone = device(both, 'm2', () => finishProject('완주'))
  const got = alone.profiles.m2.xp - before
  assert.ok(got > 0)
  mock.timers.tick(500)
  const out = meet(both, device(both, 'm3', () => finishProject('완주')), alone)
  assert.equal(out.profiles.m2.xp, before + got)
  assert.equal(out.profiles.m2.trophies.length, alone.profiles.m2.trophies.length)
})

test('경험치: 서로 다른 프로젝트에서 번 것은 더하고, 같은 프로젝트는 어느 길로 와도 한 번만 센다', () => {
  const p = (xp: number, earned: Record<string, number>) => ({ ...newProfile(), xp, earned })
  assert.equal(mergeProfile(p(100, {}), p(160, { q1: 60 }), p(150, { q2: 50 })).xp, 210)
  assert.equal(mergeProfile(p(100, {}), p(160, { q1: 60 }), p(160, { q1: 60 })).xp, 160)
  assert.equal(mergeProfile(p(100, {}), p(210, { q1: 60, q2: 50 }), p(150, { q2: 50 })).xp, 210)
  // 예전에 저장된 기록에는 어디서 받았는지가 없다
  assert.equal(mergeProfile({ ...newProfile(), xp: 100 }, { ...newProfile(), xp: 100, seen: 3 }, p(160, { q1: 60 })).xp, 160)
})

/* ---------------- 자리 ---------------- */

const guest = { ...newMember('u-guest', '민트', 0), isMe: true }

test('자리: 가상 팀원의 일을 이어받고, 아무도 남의 자리를 빼앗지 못한다', () => {
  const s = device(base, 'm2', () => say('도윤이 쓴 말'))
  const [before, after] = [pack(s), takeSeat(pack(s), 'm2', guest, newProfile())]
  assert.deepEqual(after.quest.team, ['m1', 'u-guest', 'm3', 'm4'])
  assert.equal(after.people['u-guest'].name, '민트')
  assert.ok(!('isMe' in after.people['u-guest']) && !after.people.m2)
  assert.equal(after.quest.chat.at(-1)!.authorId, 'u-guest')
  assert.equal(after.quest.log.at(-1)!.what, '도윤 자리로 들어왔어요')
  assert.deepEqual(Object.values(after.quest.plan.works).filter((w) => w.doer === 'u-guest').length, Object.values(before.quest.plan.works).filter((w) => w.doer === 'm2').length)
  assert.equal(before.people.m2.name, '도윤', '받은 묶음은 그대로 둔다')

  const late = { ...newMember('u-late', '하늘', 0) }
  assert.throws(() => takeSeat(after, 'm2', late, newProfile()), /방금 다른 사람이/)
  assert.throws(() => takeSeat(after, 'u-guest', late, newProfile()), /방금 다른 사람이/)
  assert.throws(() => addSeat(after, late, newProfile(), 7), /이미 시작한/)
})

test('자리: 나갔던 사람이 초대 코드로 돌아오면 나간 사람에서 빠진다', () => {
  const left = copy(pack(base))
  left.quest.gone = [{ id: 'u-guest', at: 1 }, { id: 'u-other', at: 2 }]
  left.people['u-guest'] = { ...left.people.m2, id: 'u-guest', name: '민트' }
  const back = takeSeat(left, 'm2', guest, newProfile())
  assert.deepEqual(back.quest.gone, [{ id: 'u-other', at: 2 }])
  assert.equal(back.quest.team.filter((id) => id === 'u-guest').length, 1)
  // 그사이 다른 기기가 고친 것과 합쳐도 되살아나지 않는다
  const other = copy(left)
  other.quest.log.push({ at: 9, who: 'm1', what: '이름을 바꿨어요' })
  assert.deepEqual(mergePack(left, back, other).quest.gone, [{ id: 'u-other', at: 2 }])
})

test('자리: 들어오는 순간 다른 기기에서 그 가상 팀원으로 한 일도 들어온 사람의 것이 된다', () => {
  open(base)
  const t = allTasks().find((x) => x.ownerId === 'm2' && turn(x.id).kind === 'doer') ?? allTasks().find((x) => x.ownerId === 'm2')!
  const mine = device(base, 'm2', () => {
    submitTask(t.id, memo)
    propose({ kind: 'due', day: '2027-01-20', time: '18:00' }, '미뤄졌어요')
  })
  const out = mergePack(pack(base), pack(mine), takeSeat(pack(base), 'm2', guest, newProfile()))
  const w = out.quest.plan.works[t.id]
  assert.deepEqual([w.doer, w.rounds.at(-1)!.by, w.status], ['u-guest', 'u-guest', 'submitted'])
  assert.deepEqual(out.quest.motions[0].votes, { 'u-guest': true })
  assert.deepEqual(out.quest.team, ['m1', 'u-guest', 'm3', 'm4'])
  assert.deepEqual(Object.keys(out.people).sort(), ['m1', 'm3', 'm4', 'u-guest'])
  assert.deepEqual(out.quest.shared!.seats, { m2: 'u-guest' })
})

test('자리: 시작하기 전에는 새 팀원으로 들어간다', () => {
  newProject()
  quest().shared = { seats: {}, files: [] }
  const from = pickPack(snap(), state.current)!
  assert.deepEqual(addSeat(from, guest, newProfile(), 7).quest.team, [...from.quest.team, 'u-guest'])
  assert.throws(() => addSeat(from, guest, newProfile(), from.quest.team.length), /명까지/)
})

test('묶음을 담아도 이 기기의 주인은 첫 사람으로 남고, 다른 프로젝트는 그대로다', () => {
  const s = copy(base)
  s.people[0].quiz = { answers: [1], did: [], wants: [] }
  const other = s.quests.find((q) => q.id !== s.current)
  putPack(s, takeSeat(pack(s), 'm2', guest, newProfile()))
  assert.equal(s.people[0].id, 'm1')
  assert.deepEqual(s.people[0].quiz, { answers: [1], did: [], wants: [] }, '보내지 않는 칸은 지워지지 않는다')
  assert.ok(s.people.some((p) => p.id === 'm2') && s.people.at(-1)!.id === 'u-guest')
  assert.deepEqual(s.quests.find((q) => q.id !== s.current), other)
})

test('팀이 지우기로 한 프로젝트인지 안다', () => {
  open(base)
  assert.ok(!isScrapped(quest()))
  propose({ kind: 'scrap' }, '연습용이었어요')
  assert.ok(!isScrapped(quest()))
  quest().motions[0].end = { at: 1, passed: true }
  assert.ok(isScrapped(quest()))
})

/* ---------------- 같은 브라우저의 두 창 ---------------- */

test('두 창: 보던 프로젝트는 창마다 다르고, 고친 것은 모두 남는다', () => {
  open(base)
  makeProject('다른 과제', SAMPLE_BRIEF)
  const both = snap()
  const [a, b] = [both.quests.at(-2)!, both.quests.at(-1)!]
  const mine = device({ ...both, current: a.id }, 'm1', () => say('왼쪽 창'))
  const theirs = device({ ...both, current: b.id }, 'm2', () => say('오른쪽 창'))
  const out = mergeSaved(both, mine, theirs)
  assert.equal(out.current, a.id)
  assert.equal(out.quests.find((q) => q.id === a.id)!.chat.at(-1)!.text, '왼쪽 창')
  assert.equal(out.quests.find((q) => q.id === b.id)!.chat.at(-1)!.text, '오른쪽 창')
})

test('두 창: 한 창에서 처음 상태로 되돌리면 다른 창의 옛 내용이 되살리지 못한다', () => {
  const old: Saved = { ...copy(base), era: 1 }
  const mine = device(old, 'm1', () => say('아직 모르는 창'))
  const fresh: Saved = { ...copy(base), quests: [], era: 2 }
  assert.deepEqual(mergeSaved(old, { ...mine, era: 1 }, fresh).quests, [])
  assert.deepEqual(mergeSaved(old, fresh, { ...mine, era: 1 }).quests, [])
})

test('두 창: 한 창에서 내 id가 바뀌면 다른 창에서 하던 일도 새 id로 옮겨진다', () => {
  const mine = device(base, 'm1', () => say('쓰던 말'))
  const theirs = copy(base)
  renameIn(theirs, 'm1', 'u-me')
  for (const out of [mergeSaved(base, mine, theirs), mergeSaved(base, theirs, mine)]) {
    assert.deepEqual(out.people.map((p) => p.id), ['u-me', 'm2', 'm3', 'm4'])
    assert.equal(out.quests.at(-1)!.chat.at(-1)!.authorId, 'u-me')
    assert.ok(!JSON.stringify(out).includes('"m1"'))
  }
})

test('두 창: 서버와 맞춘 것은 나중 판을 통째로 쓴다', () => {
  const room = (v: number) => ({ v, base: { ...pack(base), quest: { ...pack(base).quest, mode: v > 1 ? 'game' as const : 'ai' as const } } })
  const s = (v?: number): Saved => ({ ...copy(base), rooms: v ? { ABC234: room(v) } : {} })
  assert.equal(mergeSaved(s(1), s(2), s(3)).rooms!.ABC234.v, 3)
  assert.equal(mergeSaved(s(1), s(3), s(2)).rooms!.ABC234.base.quest.mode, 'game')
  assert.deepEqual(mergeSaved(s(1), s(1), s()).rooms, {}, '다른 창에서 그만둔 것은 되살리지 않는다')
})

/* ---------------- 받은 것 거르기 ---------------- */

test('받은 묶음: 화면에 그대로 들어가는 칸에는 태그나 따옴표가 섞여 오지 못한다', () => {
  const p = copy(pack(base)) as Pack
  assert.deepEqual(readPack(copy(p)), p, '멀쩡한 것은 그대로 받는다')
  p.people.m2.avatarColor = '"><img src=x onerror=alert(1)>'
  p.quest.project.inviteCode = '<b>ABC'
  p.quest.plan.tasks[0].hours = '<img src=x>' as unknown as number
  const t = p.quest.plan.tasks[0].id
  p.quest.plan.works[t].status = 'done"><b>' as 'done'
  p.quest.plan.works[t].rounds = [{ by: 'm2"', at: 1, link: 'javascript:alert(1)', memo: '1 < 2 "그대로"' }]
  const got = readPack(p)!
  assert.equal(got.people.m2.avatarColor, '#8ab4ff')
  assert.equal(got.quest.project.inviteCode, 'bABC')
  assert.equal(String(got.quest.plan.tasks[0].hours), 'img src=x')
  assert.equal(String(got.quest.plan.works[t].status), 'doneb')
  assert.deepEqual(got.quest.plan.works[t].rounds[0], { by: 'm2', at: 1, link: undefined, memo: '1 < 2 "그대로"' })
})

test('받은 묶음: 모양이 다르면 받지 않는다', () => {
  assert.equal(readPack(null), null)
  assert.equal(readPack({ quest: {} }), null)
  const broken = (fn: (p: Pack) => void) => {
    const p = copy(pack(base)) as Pack
    fn(p)
    return readPack(p)
  }
  assert.equal(broken((p) => delete p.quest.shared), null)
  assert.equal(broken((p) => delete (p.people as Record<string, unknown>).m2), null)
  assert.equal(broken((p) => delete p.quest.plan.works[p.quest.plan.tasks[0].id]), null)
  assert.equal(broken((p) => (p.quest.log = 'x' as never)), null)
})

test('함께 쓰기: 중간에 나간 사람의 이름과 끝낸 일은 새로 들어온 기기에도 남는다', () => {
  const gone = state.members.find((m) => m.id !== state.people[0].id)!
  propose(leaveOf(gone.id), '연락이 안 돼요')
  for (const m of state.members.filter((x) => x.id !== gone.id && x.id !== state.people[0].id)) {
    lookAs(m.id)
    vote(quest().motions.at(-1)!.id, true)
  }
  assert.ok(!quest().team.includes(gone.id))
  const sent = readPack(copy(pack(snap())))!
  assert.equal(sent.people[gone.id].name, gone.name)
  // 두 기기의 것을 합쳐도 사라지지 않는다
  const now = snap()
  const later = device(now, state.people[0].id, () => say('이어서 해요'))
  assert.equal(mergePack(pack(now), pack(later), pack(now)).people[gone.id].name, gone.name)
})

test('함께 쓰기: 트로피의 부위와 봤다는 표시도 그대로 오간다', () => {
  const p = copy(pack(base))
  const trophy = { id: 'q9', title: '첫 완주', project: '축제', at: 5, ...drawTrophyParts(), revealed: false }
  p.profiles.m1.trophies.push(trophy)
  assert.deepEqual(readPack(copy(p))!.profiles.m1.trophies.at(-1), trophy)
  // 한 기기에서 획득 장면을 봤으면, 그사이 다른 기기에서 고친 것과 합쳐도 다시 뜨지 않는다
  const seen = copy(p)
  seen.profiles.m1.trophies.at(-1)!.revealed = true
  const other = copy(p)
  other.profiles.m1.xp += 10
  const out = mergePack(p, seen, other).profiles.m1
  assert.deepEqual(out.trophies.at(-1), { ...trophy, revealed: true })
})
