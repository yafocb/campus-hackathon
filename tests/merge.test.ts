// 실행: npx tsx --test tests/*.test.ts
// 두 창이나 두 기기에서 따로 고친 것을 합칠 때 아무것도 사라지지 않는지 본다.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { merge3, pour, same } from '../src/core/merge'

test('같은지: undefined는 없는 칸과 같고, 칸의 순서는 따지지 않는다', () => {
  assert.ok(same({ a: 1, b: undefined }, { a: 1 }))
  assert.ok(same({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }))
  assert.ok(!same([1, 2], [2, 1]))
  assert.ok(!same({ a: null }, { a: {} }))
  assert.ok(!same([], {}))
})

test('한쪽만 바꾼 칸은 바꾼 쪽을, 둘 다 바꾼 칸은 내 것을 따른다', () => {
  const base = { a: 1, b: 1, c: 1, deep: { x: 1, y: 1 } }
  assert.deepEqual(
    merge3(base, { ...base, a: 2, c: 2, deep: { x: 2, y: 1 } }, { ...base, b: 3, c: 3, deep: { x: 1, y: 3 } }),
    { a: 2, b: 3, c: 2, deep: { x: 2, y: 3 } },
  )
  assert.equal(merge3(base, base, base), base)
})

test('칸을 지운 것도 변경이다: 다른 쪽이 손대지 않았으면 지우고, 고쳤으면 고친 것을 남긴다', () => {
  assert.deepEqual(merge3<object>({ a: 1, b: 1 }, { b: 1 }, { a: 1, b: 2 }), { b: 2 })
  assert.deepEqual(merge3<object>({ a: { n: 1 } }, {}, { a: { n: 2 } }), { a: { n: 2 } })
  // 닫은 도움 요청에는 그사이 누가 나섰어도 다시 열지 않는다
  assert.deepEqual(merge3<object>({ help: { offers: [] } }, {}, { help: { offers: ['m2'] } }), {})
})

test('누가 언제 했는지 적은 것을 양쪽에서 함께 만들었으면, 섞지 않고 먼저 한 쪽을 통째로 남긴다', () => {
  const [a, b] = [{ by: 'm1', at: 5, missing: ['가'] }, { by: 'm2', at: 7, missing: ['나'] }]
  for (const [mine, theirs] of [[a, b], [b, a]]) assert.deepEqual(merge3<object>({}, { back: mine }, { back: theirs }), { back: a })
})

test('경험치는 양쪽에서 번 것을 모두 더한다', () => {
  assert.deepEqual(merge3({ xp: 100 }, { xp: 130 }, { xp: 150 }), { xp: 180 })
  assert.deepEqual(merge3({ xp: 100 }, { xp: 130 }, { xp: 100 }), { xp: 130 })
  // 양쪽 값이 같으면 같은 일을 둘 다 이미 아는 것이다. 다시 합쳐도 늘어나지 않는다
  assert.deepEqual(merge3({ xp: 100 }, { xp: 130 }, { xp: 130 }), { xp: 130 })
})

test('id가 있는 목록: 양쪽에서 더한 것을 남기고, 지운 것은 지우고, 순서를 지킨다', () => {
  const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id, n: 0 }))
  const ids = (list: { id: string }[]) => list.map((x) => x.id).join('')
  assert.equal(ids(merge3([a, b], [a, b, c], [a, { id: 'z', n: 0 }, b])), 'azbc', '저쪽에서 a 뒤에 끼운 것은 a 뒤에')
  assert.equal(ids(merge3([a, b, c], [a, c], [a, b, c])), 'ac')
  assert.deepEqual(merge3([a, b], [a], [a, { ...b, n: 5 }]), [a, { id: 'b', n: 5 }], '저쪽이 고친 것은 지우지 않는다')
  assert.deepEqual(merge3([a, b], [{ ...a, n: 1 }, b], [a, { ...b, n: 2 }]), [{ id: 'a', n: 1 }, { id: 'b', n: 2 }])
  // 지운 작업은 안에 든 작업의 id로, 기피 게임은 작업 id로 알아본다
  const gone = (id: string) => ({ task: { id }, day: '' })
  assert.deepEqual(merge3([], [gone('t1')], [gone('t1'), gone('t2')]), [gone('t1'), gone('t2')])
})

test('대화: 서로 다른 기기에서 쓴 말은 시간 순서로 놓인다', () => {
  const say = (id: string, at: number) => ({ id, at })
  const old = [say('c1', 5), say('c2', 3)]
  assert.deepEqual(merge3(old, [...old, say('m', 20)], [...old, say('t', 10)]).map((x) => x.id), ['c1', 'c2', 't', 'm'])
})

test('이름 목록: 더한 것과 뺀 것이 모두 반영된다', () => {
  assert.deepEqual(merge3(['m1', 'm2', 'm3'], ['m1', 'm3', 'm5'], ['m1', 'm2', 'm3', 'm4']), ['m1', 'm3', 'm4', 'm5'])
  assert.deepEqual(merge3({ votes: { a: true } }, { votes: { a: true, b: false } }, { votes: { a: true, c: true } }), { votes: { a: true, b: false, c: true } })
  // 몇 번째 문제의 답인지가 뜻인 목록은 섞지 않는다
  assert.deepEqual(merge3([null, null, null], [1, null, null], [null, 2, null]), [1, null, null])
})

test('활동 기록: 함께 알던 앞부분 뒤에 양쪽의 새 기록을 시간 순서로 잇는다', () => {
  const log = (at: number, what: string) => ({ at, who: 'm1', what })
  const base = [log(1, '시작')]
  const mine = [...base, log(4, '올림'), log(6, '도움')]
  const theirs = [...base, log(5, '확인')]
  assert.deepEqual(merge3(base, mine, theirs).map((x) => x.what), ['시작', '올림', '확인', '도움'])
  // 기한이 지난 제안은 양쪽에서 똑같이 정해진다. 기록은 한 줄만 남긴다. 한쪽에서 두 번 한 일은 두 줄이다
  assert.deepEqual(merge3(base, [...base, log(7, '부결')], [...base, log(8, '부결')]), [log(1, '시작'), log(7, '부결')])
  assert.equal(merge3(base, [...base, log(7, '도움'), log(9, '도움')], [...base, log(8, '확인')]).length, 4)
})

test('활동 기록: 합치면서 사이에 끼어든 줄이 있어도 다음에 합칠 때 사라지거나 겹치지 않는다', () => {
  const log = (at: number, who = 'm1') => ({ at, who, what: `${who} ${at}` })
  const old = [log(1)]
  // 서버에 9가 먼저 가고, 나는 그 앞에 7을 끼운 채로 아직 보내지 못했다. 그사이 서버에는 다른 사람이 5를 끼웠다
  const server = [...old, log(9, 'm2')]
  const mine = merge3(old, [...old, log(7)], server)
  const later = [log(1), log(5, 'm3'), log(9, 'm2'), log(12, 'm3')]
  const out = merge3(server, mine, later)
  assert.deepEqual(out.map((x) => x.at).sort((a, b) => a - b), [1, 5, 7, 9, 12])
  assert.deepEqual(merge3(later, later, out), out)
  // 같은 때에 한 똑같은 일이 두 번 있어도 하나로 줄지 않는다
  assert.equal(merge3([log(1), log(1)], [log(1), log(1), log(2)], [log(1), log(1), log(3)]).length, 4)
})

test('올린 결과물: 이미 있던 것에 달린 확인과 새로 올린 것이 함께 남는다', () => {
  const round = (at: number, more = {}) => ({ by: 'm1', at, memo: `${at}`, ...more })
  const base = [round(1)]
  assert.deepEqual(merge3<object[]>(base, [round(1, { ok: { by: 'm2', at: 2 } })], [round(1), round(3)]), [round(1, { ok: { by: 'm2', at: 2 } }), round(3)])
})

/* ---------------- 아무렇게나 고쳐도 사라지지 않는다 ---------------- */

interface Doc {
  name: string
  days: Record<string, string>
  votes: Record<string, boolean>
  team: string[]
  tasks: { id: string; title: string; hours: number }[]
  log: { at: number; what: string }[]
  people: Record<string, { xp: number }>
}

/** 늘 같은 순서로 나오는 난수. 틀렸을 때 다시 해 볼 수 있게 */
const dice = (seed: number) => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648

const start = (): Doc => ({
  name: '처음', days: { t1: '1', t2: '1', t3: '1' }, votes: {}, team: ['a', 'b', 'c'],
  tasks: ['t1', 't2', 't3'].map((id) => ({ id, title: id, hours: 2 })), log: [{ at: 0, what: '시작' }], people: { a: { xp: 10 }, b: { xp: 20 } },
})

/** 한 사람이 여러 번 고치고, 고친 것마다 합친 뒤에도 남았는지 보는 검사를 돌려준다. side는 양쪽이 서로 다른 것을 만들게 한다 */
const edit = (doc: Doc, side: string, roll: () => number, touched: Set<string>) => {
  const checks: ((d: Doc, other: Set<string>) => void)[] = []
  const pick = <T>(list: T[]): T => list[Math.floor(roll() * list.length)]
  let xp = 0
  for (let i = 0; i < 1 + roll() * 8; i++) {
    const tag = `${side}${i}`
    const kind = Math.floor(roll() * 8)
    if (kind === 0) {
      doc.tasks.splice(Math.floor(roll() * (doc.tasks.length + 1)), 0, { id: tag, title: tag, hours: 1 })
      // 더했다가 스스로 다시 지운 것은 뺀다
      checks.push((d) => assert.equal(d.tasks.some((t) => t.id === tag), doc.tasks.some((t) => t.id === tag), `더한 작업 ${tag}`))
    } else if (kind === 1 && doc.tasks.length) {
      const t = pick(doc.tasks)
      t.title = tag
      touched.add(`title ${t.id}`).add(`task ${t.id}`)
      const last = () => doc.tasks.find((x) => x.id === t.id)?.title
      checks.push((d, other) => other.has(`title ${t.id}`) || last() === undefined || assert.equal(d.tasks.find((x) => x.id === t.id)?.title, last()))
    } else if (kind === 2 && doc.tasks.length) {
      const t = pick(doc.tasks)
      doc.tasks.splice(doc.tasks.indexOf(t), 1)
      checks.push((d, other) => other.has(`task ${t.id}`) || assert.ok(!d.tasks.some((x) => x.id === t.id), `지운 작업 ${t.id}`))
    } else if (kind === 3) {
      doc.log.push({ at: Math.floor(roll() * 1000), what: tag })
      checks.push((d) => assert.ok(d.log.some((x) => x.what === tag), `기록 ${tag}`))
    } else if (kind === 4) {
      doc.votes[tag] = roll() > 0.5
      checks.push((d) => assert.equal(d.votes[tag], doc.votes[tag]))
    } else if (kind === 5) {
      doc.team.push(tag)
      checks.push((d) => assert.ok(d.team.includes(tag)))
    } else if (kind === 6) {
      const id = pick(['t1', 't2', 't3'])
      doc.days[id] = tag
      touched.add(`day ${id}`)
      checks.push((d, other) => other.has(`day ${id}`) || assert.equal(d.days[id], doc.days[id]))
    } else {
      const n = 1 + Math.floor(roll() * 50)
      doc.people.a.xp += n
      xp += n
    }
  }
  return { checks, xp }
}

test('아무렇게나 고친 것 2,000번: 한쪽에서만 바꾼 것은 하나도 사라지지 않고, 누가 합쳐도 같은 내용이 남는다', () => {
  for (let seed = 1; seed <= 2000; seed++) {
    const roll = dice(seed)
    const [mine, theirs] = [start(), start()]
    const [t1, t2] = [new Set<string>(), new Set<string>()]
    const a = edit(mine, 'A', roll, t1)
    const b = edit(theirs, 'B', roll, t2)
    const out = merge3(start(), mine, theirs)
    for (const c of a.checks) c(out, t2)
    for (const c of b.checks) c(out, t1)
    assert.equal(out.people.a.xp, 10 + (a.xp === b.xp ? a.xp : a.xp + b.xp))
    assert.equal(new Set(out.tasks.map((t) => t.id)).size, out.tasks.length)
    // 서버가 먼저 온 쪽을 받고 나중 온 쪽이 합쳐 보내면, 먼저 온 쪽은 그것을 그대로 받는다
    assert.deepEqual(merge3(theirs, theirs, out), out)
    // 이미 합친 것을 다시 합쳐도 늘어나지 않는다
    assert.deepEqual(merge3(out, out, out), out)
  }
})

/* ---------------- 옮겨 담기 ---------------- */

test('옮겨 담기: 내용은 같아지고, 화면이 들고 있던 객체는 그대로 살아 있다', () => {
  const now = { tasks: [{ id: 'a', n: 1 }, { id: 'b', n: 1 }], help: { note: '도와주세요' } as object | undefined, log: [{ at: 1 }] }
  const [a, b] = now.tasks
  const next = { tasks: [{ id: 'z', n: 9 }, { id: 'b', n: 2 }, { id: 'a', n: 1 }], help: undefined, log: [{ at: 1 }, { at: 2 }] }
  const list = now.tasks
  pour(now, next)
  assert.ok(same(now, next))
  assert.equal(now.tasks, list)
  assert.equal(now.tasks[1], b)
  assert.equal(now.tasks[2], a)
  assert.ok(!('help' in now))
})

test('옮겨 담기: 객체 하나를 두 곳에서 함께 쓰고 있어도 서로 덮어쓰지 않는다', () => {
  // 둘로 나눈 작업은 앞 작업 목록을 함께 쓴다
  const after = ['t1']
  const now = [{ id: 'a', after }, { id: 'b', after }]
  pour(now, [{ id: 'a', after: ['t1', 't9'] }, { id: 'b', after: ['t1'] }])
  assert.deepEqual(now, [{ id: 'a', after: ['t1', 't9'] }, { id: 'b', after: ['t1'] }])
})
