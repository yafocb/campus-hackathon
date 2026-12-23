// 실행: npx tsx --test tests/*.test.ts
// 화면 없이 store만으로 프로젝트 한 바퀴를 돌린다. 저장소가 없는 환경에서도 멈추지 않아야 한다.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { suggestRebalance } from '../src/ai/assign'
import { BASE_SUITS, FINISH_BONUS, ITEMS, SUITS, XP_PER_POINT } from '../src/core/growth'
import { SAMPLE_BRIEF } from '../src/core/sample'
import { DEFAULT_WORLD, WORLDS } from '../src/core/worlds'
import { demoDay, demoFinish, makeProject, seedDemo } from '../src/state/demo'
import {
  belongings, canUse, DONE_TEXT, dress, emote, emotes, growthOf, levelNews, lookFor, placeItem, setRoomWorld, suitOf, wear,
} from '../src/state/growth'
import { makeMini, miniPick } from '../src/core/mini'
import {
  acceptTask, addTask, answerHelp, askHelp, assignAll, finishProject, handIn, losesTrophy, newProject, offerHelp, propose, readBrief, removeProject, setWorld, startEmpty,
  submitTask,
} from '../src/state/project'
import {
  allTasks, contribution, enterSpace, goHome, inbox, locked, lookAs, me, openProject, overallProgress, profileOf, quest, recent,
  reviewers, startedQuests, state, todos, worldHere,
} from '../src/state/store'

const openSample = () => makeProject('지역 축제', SAMPLE_BRIEF)
/** 지금 보는 사람의 작업을 to가 대신하게 한다 */
const handTo = (taskId: string, to: string) => {
  const from = me().id
  askHelp(taskId)
  lookAs(to)
  offerHelp(taskId)
  lookAs(from)
  answerHelp(taskId, to, true)
}
const file = (name = '결과.txt') => ({ file: new File(['내용'], name) })
/** 다른 팀원이 최종 제출을 알리고, 내가 확인해 마친다 */
const finish = (title: string) => {
  const id = me().id
  lookAs(state.members.find((m) => m.id !== id)!.id)
  handIn('과제 게시판')
  lookAs(id)
  finishProject(title)
}
/** 시험에 쓴 프로젝트를 치운다. 진행 중인 프로젝트는 혼자 지울 수 없어서 목록에서 바로 뺀다 */
const throwAway = () => {
  state.quests = state.quests.filter((q) => q !== quest())
  state.current = state.quests[0].id
}
const mine = () => allTasks().filter((t) => t.ownerId === me().id)
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) <= 0.5, `${a} ≈ ${b}`)

test('경험치: 올리기만 하면 그대로, 이어받는 사람이 확인하면 오른다', () => {
  openSample()
  const id = me().id
  const t = mine()[0]
  submitTask(t.id, file())
  assert.equal(growthOf(id).xp, 0)
  assert.throws(() => acceptTask(t.id), /스스로 확인할 수 없어요/)
  assert.equal(canUse('elf'), false)
  wear('elf')
  assert.equal(suitOf(id), BASE_SUITS[0])

  lookAs(reviewers(t.id)[0])
  acceptTask(t.id)
  assert.equal(emotes.get(id)?.text, DONE_TEXT)
  lookAs(id)
  near(growthOf(id).xp, state.plan.result!.points[t.id] * XP_PER_POINT)
  assert.equal(levelNews()?.level, 2)
  wear('elf')
  assert.equal(suitOf(id), 'elf')
  wear('elf')
  assert.equal(suitOf(id), 'elf', '옷은 다시 눌러도 벗지 않는다')
  wear('sky')
  assert.equal(profileOf(id).wear.color, 'sky')
  wear('sky')
  assert.equal(profileOf(id).wear.color, undefined)
  assert.equal(profileOf(id).wear.hat, undefined)
  emote('👋')
  assert.equal(emotes.get(id)?.text, '👋')
})

test('마치기: 다 끝나기 전에는 안 되고, 두 번 눌러도 한 번만 받는다', () => {
  const id = me().id
  finishProject('아직')
  assert.equal(quest().finishedAt, undefined)
  assert.equal(profileOf(id).trophies.length, 0)

  demoFinish()
  assert.equal(overallProgress(), 1)
  const before = growthOf(id).xp
  near(before, contribution(id).finished * XP_PER_POINT)
  finishProject('제출도 안 했는데')
  assert.equal(quest().finishedAt, undefined)
  assert.throws(() => handIn('게시판', ['파일 이름']), /모두 확인한 뒤/)
  handIn('게시판')
  finishProject('내가 내고 내가 확인')
  assert.equal(quest().finishedAt, undefined, '낸 사람은 스스로 확인할 수 없다')
  finish('열여섯 글자를 훌쩍 넘기는 아주 긴 트로피 제목')
  finishProject('또 받기')
  near(growthOf(id).xp, before + FINISH_BONUS)
  assert.equal(profileOf(id).trophies.length, 1)
  assert.ok(profileOf(id).trophies[0].title.length <= 16)

  // 마친 뒤에는 고칠 수 없다
  const n = allTasks().length
  assert.ok(locked())
  propose({ kind: 'remove', taskId: allTasks()[0].id }, '몰래 지우기')
  assert.equal(quest().motions.length, 0)
  addTask(state.project.topics[0].subs[0].id, '몰래 추가', 2)
  askHelp(allTasks()[0].id)
  assert.equal(state.plan.works[allTasks()[0].id].help, undefined)
  assert.equal(allTasks().length, n)
  assert.equal(overallProgress(), 1)
})

test('무임승차: 일을 모두 넘긴 사람은 경험치도 트로피도 받지 못한다', () => {
  lookAs('m4')
  openSample()
  const id = me().id
  const had = { xp: growthOf(id).xp, trophies: profileOf(id).trophies.length, helper: growthOf('m2').xp }
  for (const t of mine()) handTo(t.id, 'm2')
  assert.equal(mine().length, 0)
  demoFinish()
  assert.equal(contribution(id).finished, 0)
  assert.ok(contribution('m2').helped > 0)
  finish('완주')
  assert.equal(growthOf(id).xp, had.xp)
  assert.equal(profileOf(id).trophies.length, had.trophies)
  assert.equal(profileOf('m2').trophies.length, had.trophies + 1)
  near(growthOf('m2').xp, had.helper + contribution('m2').finished * XP_PER_POINT + FINISH_BONUS)
  lookAs('m1')
})

test('프로젝트 여러 개: 서로 섞이지 않고, 진행 중인 것을 지우면 그 몫의 경험치만 빠진다', () => {
  const [a] = startedQuests()
  const before = growthOf('m2').xp
  openSample()
  const b = quest()
  assert.equal(overallProgress(), 0)
  while (demoDay());
  assert.ok(growthOf('m2').xp > before)
  openProject(a.id)
  assert.equal(overallProgress(), 1)
  openProject(b.id)
  assert.ok(overallProgress() > 0 && overallProgress() < 1)
  // 내 작업은 내가 해야 한다. 가상 팀원이 대신 끝내지 않는다
  assert.ok(mine().every((t) => !t.done))
  removeProject()
  assert.ok(startedQuests().includes(b), '진행 중인 프로젝트는 혼자 지울 수 없다')
  throwAway()
  assert.equal(growthOf('m2').xp, before)
})

test('내 방: 가지지 않은 물건은 놓지 못한다', () => {
  const id = me().id
  placeItem('piano', 0, 0)
  placeItem('trophy:없는것', 0, 0)
  assert.equal(profileOf(id).room.length, 0)
  const trophy = belongings().find((b) => b.id.startsWith('trophy:'))!
  placeItem(trophy.id, 1, 1)
  assert.equal(profileOf(id).room[0].id, trophy.id)
})

test('재분배 제안: 한 사람에게 몰렸을 때만 나온다', () => {
  const people = state.members
  const t = (taskId: string, ownerId: string, points: number, done = false) => ({ taskId, title: taskId, ownerId, points, done })
  assert.equal(suggestRebalance(people, people.map((m, i) => t(`t${i}`, m.id, 10))), null)
  const heavy = [t('a', 'm1', 6), t('b', 'm1', 6), t('c', 'm1', 6), t('d', 'm2', 6), t('e', 'm3', 6), t('f', 'm4', 3)]
  assert.equal(suggestRebalance(people, heavy)?.toId, 'm4')
  // 자기 몫을 먼저 끝낸 사람에게 일을 더 얹지 않는다
  const early = [t('a', 'm1', 10, true), t('b', 'm2', 10), t('c', 'm3', 10), t('d', 'm4', 10)]
  assert.equal(suggestRebalance(people, early), null)
})

test('도움 요청: 본인이 수락해야 넘어가고, 끝낸 점수는 도와준 사람에게 간다', () => {
  lookAs('m1')
  openSample()
  const t = mine()[0]
  assert.throws(() => offerHelp(t.id), /요청한 작업이 아니에요/)
  askHelp(t.id, '데이터 정리가 어려워요')
  assert.equal(state.members[0].status, `🙋 도움이 필요해요 · ${t.title}`)

  lookAs('m2')
  assert.deepEqual(inbox().filter((a) => a.quest === quest()).map((a) => [a.kind, a.who]), [['help', 'm1']])
  offerHelp(t.id)
  assert.equal(t.ownerId, 'm1')
  assert.throws(() => answerHelp(t.id, 'm2', true), /담당자만/)
  lookAs('m4')
  offerHelp(t.id)

  lookAs('m1')
  assert.deepEqual(inbox().filter((a) => a.quest === quest()).map((a) => a.who), ['m2', 'm4'])
  answerHelp(t.id, 'm2', false)
  assert.equal(t.ownerId, 'm1')
  answerHelp(t.id, 'm4', true)
  assert.equal(t.ownerId, 'm4')
  assert.equal(contribution('m1').passed, state.plan.result!.points[t.id])
  assert.equal(recent(1)[0].what, '이어서 맡았어요')
  // 남은 하나까지 넘기면 트로피 조건을 못 채운다고 미리 알린다
  assert.ok(losesTrophy(mine()[0].id))
  throwAway()
})

test('가상 팀원: 도움 요청에 나서지만, 수락은 내가 한다', () => {
  openSample()
  const t = mine()[0]
  askHelp(t.id)
  demoDay()
  const { help } = state.plan.works[t.id]
  assert.equal(help?.offers.length, 1)
  demoDay()
  assert.equal(t.ownerId, 'm1')
  answerHelp(t.id, help!.offers[0], false)
  demoDay()
  assert.equal(state.plan.works[t.id].help?.offers.length, 1)
  assert.notEqual(state.plan.works[t.id].help?.offers[0], help!.offers[0])
  throwAway()
})

test('시연 대시보드: 실제 기능으로 만든 상태라 숫자가 서로 맞는다', () => {
  startEmpty()
  assert.equal(startedQuests().length, 0)
  seedDemo()
  assert.equal(state.screen, 'home')
  assert.equal(me().id, 'm1')
  assert.deepEqual(startedQuests().map((q) => !!q.finishedAt), [true, false, false])
  assert.deepEqual(inbox().map((a) => a.kind), ['offer', 'review', 'vote', 'help'])
  assert.equal(todos().length, 3)
  assert.ok(todos()[0].waiting.length === 0)
  assert.equal(profileOf('m1').trophies.length, 1)
  assert.equal(levelNews(), null)
  for (const q of startedQuests()) {
    const done = q.plan.tasks.filter((t) => q.plan.works[t.id].status === 'done').reduce((a, t) => a + t.hours, 0)
    assert.ok(Math.abs(overallProgress(q) - done / q.plan.tasks.reduce((a, t) => a + t.hours, 0)) < 1e-9)
  }
  const times = recent(50).map((a) => a.at)
  assert.deepEqual(times, [...times].sort((a, b) => b - a))
  assert.ok(times[0] <= Date.now())
})

test('세계관: 시안의 6종, 프로젝트와 내 방에 따로 고른다', () => {
  assert.equal(new Set(WORLDS.map((w) => w.id)).size, 6)
  for (const w of WORLDS) for (const c of [w.main, w.point, ...w.colors]) assert.match(c, /^#[0-9A-F]{6}$/)
  assert.ok(WORLDS.every((w) => w.colors.length === 8))
  openSample()
  assert.equal(worldHere().id, DEFAULT_WORLD)
  setWorld('cyber')
  assert.equal(worldHere().id, 'cyber')
  assert.equal(quest().project.world, 'cyber')
  enterSpace('room')
  assert.equal(worldHere().id, DEFAULT_WORLD)
  setRoomWorld('sf')
  assert.equal(worldHere().id, 'sf')
  assert.equal(quest().project.world, 'cyber')
  goHome()
  throwAway()
})

test('옷: 해금표와 그림 순서가 맞고, 팀원 네 명이 서로 다른 옷으로 시작한다', () => {
  const suits = ITEMS.filter((i) => i.kind === 'suit')
  assert.deepEqual(suits.map((i) => i.id).sort(), [...SUITS].sort())
  assert.ok(BASE_SUITS.every((id) => suits.find((i) => i.id === id)?.level === 1))
  assert.equal(new Set(state.members.map((m) => suitOf(m.id))).size, state.members.length)
})

test('꾸미기 차림: dress로 입고 lookFor로 읽고, 옷을 고르면 벗되 색은 안 벗는다', () => {
  startEmpty()
  const id = me().id
  // 꾸민 차림이 없으면 옷 id 그대로 보여 준다
  assert.equal(lookFor(id), suitOf(id))
  const ids = ['base-01-peach-human', 'campus-varsity-top-01']
  dress(ids)
  assert.deepEqual(profileOf(id).doll, ids)
  assert.equal(lookFor(id), `doll:${ids.join(',')}`)
  // 발밑 고리 색을 바꿔도 꾸민 차림은 그대로
  wear('sky')
  assert.deepEqual(profileOf(id).doll, ids)
  // 옷을 고르면 꾸민 차림을 벗는다
  wear('varsity')
  assert.equal(profileOf(id).doll, undefined)
  assert.equal(lookFor(id), 'varsity')
  // 빈 목록으로 입히면 원래 옷으로 돌아간다
  dress(ids)
  dress([])
  assert.equal(profileOf(id).doll, undefined)
})

test('게임 모드: 다 뽑기 전에는 배정도 시작도 안 하고, 다 뽑으면 뽑은 그대로만 배정한다', () => {
  newProject() // 아직 시작하지 않은 초안 (makeProject와 달리 startProject를 부르지 않는다)
  readBrief(SAMPLE_BRIEF)
  state.mode = 'game'
  const ms = state.members
  // 몫 감면을 켜 두어도(거부권 게임 흔적) 게임 배정은 이를 쓰지 않아야 한다
  ms[0].relief = { percent: 50, yes: ms.map((m) => m.id) }
  const g = makeMini(state.plan.tasks, ms, 'wheel')
  state.plan.mini = g
  state.plan.miniChoice = 'wheel'
  state.plan.result = null
  // 아직 덜 뽑았으면(=결과 화면에서 사람이 들어와 추첨이 안 맞을 때) 자동 배정으로 때우지 않는다
  miniPick(g, ms[0].id, 0)
  assert.equal(assignAll(), false, '덜 뽑았으면 배정하지 않는다 (게임 화면으로 돌려보내 다시 뽑게 한다)')
  assert.equal(state.plan.result, null, '자동 배정이 끼어들지 않는다')
  // 끝까지 뽑으면 뽑은 그대로 배정된다
  ms.slice(1).forEach((m, i) => miniPick(g, m.id, i + 1))
  assert.ok(g.done)
  assert.equal(assignAll(), true)
  for (const pick of g.picks)
    for (const id of g.bundles[pick.bundle].tasks)
      assert.equal(state.plan.result!.owner[id], pick.member, '뽑은 사람이 그대로 담당이다 (몫 감면이 끼어들지 않는다)')
})

test('고른 게임은 안내문을 다시 읽어도 지켜진다 (뽑기 결과만 비운다)', () => {
  openSample()
  // '게임처럼 나누기'에서 룰렛을 골랐다
  state.plan.miniChoice = 'wheel'
  // 안내문을 바꿔 다시 읽으면 할 일은 새로 뽑히지만 고른 게임은 그대로여야 한다
  readBrief(SAMPLE_BRIEF + '\n추가 작업: 포스터 제작')
  assert.equal(state.plan.miniChoice, 'wheel')
  assert.equal(state.plan.mini, undefined)
})
