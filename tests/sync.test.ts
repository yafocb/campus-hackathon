// 실행: npx tsx --test tests/*.test.ts
// 같은 브라우저의 두 창. sync.ts를 창마다 따로 불러오고, 두 창이 저장소 하나를 함께 쓰게 한다.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Saved } from '../src/core/shared'
import { mockMembers } from '../src/state/mock'
import type { Quest } from '../src/state/types'

type Sync = typeof import('../src/state/sync')
type Live = Pick<Saved, 'quests' | 'current' | 'people' | 'profiles'>

const KEY = 'teamquest:3'
const box = new Map<string, string>()
/** 다른 창이 막 저장한 것이 아직 보이지 않는 순간을 흉내 낸다. 창마다 다른 프로세스라 실제로 이런 틈이 있다 */
let stale: string | null = null
const hears: (() => void)[] = []
Object.assign(globalThis, {
  window: globalThis,
  location: { protocol: 'file:', reload: () => assert.fail('새로 열면 안 된다') },
  localStorage: { getItem: (k: string) => (k === KEY && stale !== null ? stale : (box.get(k) ?? null)), setItem: (k: string, v: string) => box.set(k, v), removeItem: (k: string) => box.delete(k) },
  sessionStorage: { getItem: () => null, setItem: () => undefined },
  addEventListener: (type: string, fn: (e: { key: string }) => void) => type === 'storage' && hears.push(() => fn({ key: KEY })),
})

const quest = (): Quest => ({
  id: 'q1', mode: 'ai', team: ['m1', 'm2'], chat: [], motions: [], log: [], project: { name: '시험', inviteCode: 'ABC234', dates: [], topics: [] },
  plan: { brief: '', notes: [], tasks: [], terms: [], vetoes: {}, auctions: [], refusals: [], result: null, works: {}, days: {}, removed: [] },
})

/** 창 하나를 연다. 저장된 것이 있으면 그것으로 시작한다 */
const open = async (name: string) => {
  const sync = (await import(`../src/state/sync.ts?${name}`)) as Sync
  const saved = sync.openSaved()
  const live: Live = saved ?? { quests: [quest()], current: 'q1', people: mockMembers(), profiles: {} }
  let came = 0
  sync.follow(live, () => (came++, false))
  const hear = hears.at(-1)!
  return { sync, live, hear, came: () => came, save: () => sync.keep(live), say: (text: string) => live.quests[0].chat.push({ id: text, authorId: 'm1', text, at: ++clock }) }
}
let clock = 0
const said = (x: Pick<Saved, 'quests'>) => x.quests[0].chat.map((c) => c.text)
const kept = (): Saved => JSON.parse(box.get(KEY)!)

test('두 창: 저장하기 전에 다른 창이 바꾼 것을 먼저 합치고, 알림을 받으면 따라간다', async () => {
  const a = await open('a1')
  a.save()
  const b = await open('b1')
  assert.deepEqual(b.live.quests, a.live.quests)

  a.say('하나')
  a.save()
  // 알림이 오기 전에 저장해도 덮어쓰지 않는다
  b.say('둘')
  b.save()
  assert.deepEqual(said(kept()), ['하나', '둘'])
  a.hear()
  b.hear()
  assert.deepEqual([said(a.live), said(b.live)], [['하나', '둘'], ['하나', '둘']])

  const text = box.get(KEY)
  for (let i = 0; i < 3; i++) for (const w of [a, b]) w.hear(), w.save()
  assert.equal(box.get(KEY), text, '바뀐 것이 없으면 서로 주고받으며 다시 저장하지 않는다')
})

test('두 창이 같은 순간에 저장해 한쪽이 덮였어도, 덮인 쪽이 알아채고 합쳐서 되돌려 놓는다', async () => {
  box.clear()
  const a = await open('a2')
  a.save()
  const b = await open('b2')
  const before = box.get(KEY)!

  a.say('왼쪽')
  a.save()
  stale = before
  b.say('오른쪽')
  b.save()
  stale = null
  assert.deepEqual(said(kept()), ['오른쪽'], '이때는 왼쪽 창의 것이 저장소에서 사라져 있다')
  a.hear()
  assert.deepEqual(said(kept()).sort(), ['오른쪽', '왼쪽'])
  b.hear()
  assert.deepEqual(said(b.live).sort(), ['오른쪽', '왼쪽'])
  assert.deepEqual(said(a.live), said(b.live))
})

test('화면이 들고 있는 객체는 그대로고, 누가 나인지와 보던 프로젝트는 창마다 다르다', async () => {
  box.clear()
  const a = await open('a3')
  a.live.quests.push({ ...quest(), id: 'q2' })
  a.save()
  const b = await open('b3')
  const [q, me] = [b.live.quests[0], b.live.people[1]]
  for (const p of b.live.people) p.isMe = p === me
  b.live.current = 'q2'
  b.save()
  a.say('안녕')
  a.live.people[1].name = '새 이름'
  a.save()
  b.hear()
  assert.equal(b.live.quests[0], q)
  assert.equal(b.live.people[1], me)
  assert.deepEqual([me.isMe, me.name, b.live.current, a.live.current], [true, '새 이름', 'q2', 'q1'])
  assert.ok(!box.get(KEY)!.includes('isMe'))
  a.hear()
  assert.equal(a.live.people.find((p) => p.isMe)?.id, 'm1')
})

test('처음부터 다시 시작하면 다른 창이 옛 내용을 저장해도 되살아나지 않는다', async () => {
  box.clear()
  const a = await open('a4')
  a.say('옛말')
  a.save()
  const b = await open('b4')
  a.sync.startOver()
  a.live.quests[0].chat = []
  a.save()
  b.say('아직 모르는 창의 말')
  b.save()
  assert.deepEqual(said(kept()), [])
  a.hear()
  assert.deepEqual([said(a.live), said(b.live)], [[], []])
})

test('저장된 것을 고치면(서버에서 온 것) 이 창에도 옮겨지고, 적다 만 것은 저장되지 않은 채로 남는다', async () => {
  box.clear()
  const a = await open('a5')
  a.save()
  a.live.people[3].hours = 3
  a.sync.edit((s) => s.quests[0].chat.push({ id: 'c', authorId: 'm2', text: '서버에서', at: 1 }))
  assert.deepEqual(said(a.live), ['서버에서'])
  assert.equal(a.live.people[3].hours, 3)
  assert.notEqual(kept().people[3].hours, 3)
  assert.equal(a.came(), 1)
})

test('전에 저장한 기록을 열면 가상 팀원만 지금 이름으로 바뀌고, 같은 별명을 쓰는 진짜 사람은 그대로다', async () => {
  box.clear()
  const [me, m2, m3, m4] = mockMembers()
  const people = [{ ...me, name: '지원' }, { ...m2, name: '환' }, { ...m3, name: '지원' }, { ...m4, name: '알라노' }, { ...m2, id: 'u-1', name: '환' }]
  box.set(KEY, JSON.stringify({ quests: [quest()], current: 'q1', people, profiles: {} }))
  const a = await open('a6')
  const names = ['지원', m2.name, m3.name, m4.name, '환']
  assert.deepEqual(a.live.people.map((p) => p.name), names)
  a.save()
  assert.deepEqual(kept().people.map((p) => p.name), names)
})
