// 실행: npx tsx --test tests/*.test.ts
// 역할 고르기 게임(운명의 카드·룰렛·타로)이 뽑은 대로 배정이 되는지, 자리 교체와 두 기기 합치기에서
// 추첨이 사라지거나 섞이지 않는지 본다. 화면 없이 순수 계산만으로 돌린다.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assignFairly } from '../src/core/fair'
import { merge3 } from '../src/core/merge'
import {
  astralLabels, fateChoose, fateNext, fateReveal, fateRole, fateStart, fateSwap, makeMini, miniFixed, miniPick, miniPickedRoles, miniStale,
  type MiniGame, type MiniType,
} from '../src/core/mini'
import { planFrom, type Plan } from '../src/core/plan'
import { renameIn } from '../src/core/shared'
import type { Member, RoleKey } from '../src/state/types'

const task = (id: string, hours: number, role: RoleKey): import('../src/core/types').PlanTask => ({
  id, topic: '주제', sub: '소주제', title: id, role, hours, after: [], doneWhen: [], evidence: '',
})
const members = (n: number): Member[] => Array.from({ length: n }, (_, i) => ({ id: `m${i + 1}` }) as Member)
const person = (m: Member) => ({ id: m.id, name: m.id, skill: {} as Record<RoleKey, number>, taste: {} as Record<RoleKey, number>, hours: 10 })
const plan = (tasks: import('../src/core/types').PlanTask[], mini?: MiniGame): Plan => ({ ...planFrom(), tasks, mini })

/** 룰렛·타로처럼 한 사람씩 서로 다른 묶음을 뽑아 끝까지 간다 */
const playAll = (g: MiniGame, ms: Member[]) => ms.forEach((m, i) => miniPick(g, m.id, i))

test('묶음이 시간으로 고르게 나뉜다: 같은 크기의 작업은 사람 수만큼 똑같이 쪼갠다', () => {
  const tasks = Array.from({ length: 6 }, (_, i) => task(`t${i}`, 2, 'planning'))
  for (let i = 0; i < 40; i++) {
    const g = makeMini(tasks, members(3), 'card')
    assert.equal(g.bundles.length, 3)
    for (const b of g.bundles) assert.equal(b.hours, 4) // 2개씩, 4시간씩
    assert.equal(g.bundles.flatMap((b) => b.tasks).length, 6)
    assert.equal(new Set(g.bundles.flatMap((b) => b.tasks)).size, 6)
  }
})

test('룰렛·타로는 묶음마다 다른 역할이 먼저 들어간다', () => {
  const roles: RoleKey[] = ['planning', 'design', 'frontend']
  const tasks = [...roles, ...roles].map((r, i) => task(`t${i}`, 3, r))
  for (const type of ['wheel', 'tarot'] as MiniType[])
    for (let i = 0; i < 40; i++) {
      const g = makeMini(tasks, members(3), type)
      const firstRoles = g.bundles.map((b) => tasks.find((t) => t.id === b.tasks[0])!.role)
      assert.equal(new Set(firstRoles).size, 3, '세 묶음의 첫 역할이 모두 다르다')
    }
})

test('한 묶음은 한 사람만, 한 사람은 한 묶음만 뽑는다', () => {
  const g = makeMini([task('t1', 3, 'planning'), task('t2', 3, 'design'), task('t3', 3, 'deck')], members(3), 'wheel')
  assert.ok(miniPick(g, 'm1', 0))
  assert.ok(!miniPick(g, 'm2', 0), '이미 뽑힌 묶음은 못 뽑는다')
  assert.ok(!miniPick(g, 'm1', 1), '한 번 뽑은 사람은 또 못 뽑는다')
  assert.ok(miniPick(g, 'm2', 1))
  assert.ok(miniPick(g, 'm3', 2))
  assert.ok(g.done)
  assert.ok(!miniPick(g, 'm3', 2), '끝난 뒤에는 못 뽑는다')
})

test('운명의 카드: 역할 차례는 K부터 A, 그다음 조커 순이다', () => {
  const ms = members(4)
  const g = makeMini([task('t1', 3, 'planning'), task('t2', 3, 'design'), task('t3', 2, 'deck'), task('t4', 2, 'pm')], ms, 'card')
  fateStart(g, ms)
  // 난수 대신 자리별 카드와 순서를 정해 둔다: m1=K(12), m2=A(0), m3=조커(13), m4=5
  g.fate!.deck = [12, 0, 13, 5, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11]
  g.fate!.order = ['m1', 'm2', 'm3', 'm4']
  g.fate!.draws = []
  g.fate!.selected = null
  g.fate!.phase = 'pick'
  for (let slot = 0; slot < 4; slot++) {
    assert.ok(fateChoose(g, slot))
    assert.ok(fateReveal(g))
    fateNext(g)
  }
  assert.deepEqual(g.fate!.queue, ['m1', 'm4', 'm2', 'm3'], 'K, 5, A, 조커 순')
  assert.equal(g.fate!.phase, 'roles')
})

test('운명의 카드: 마지막 한 사람은 남은 묶음을 자동으로 받는다', () => {
  const ms = members(3)
  const g = makeMini([task('t1', 3, 'planning'), task('t2', 3, 'design'), task('t3', 3, 'deck')], ms, 'card')
  fateStart(g, ms)
  g.fate!.deck = [12, 6, 0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 13] // 조커 없음
  g.fate!.order = ['m1', 'm2', 'm3']
  g.fate!.draws = []
  g.fate!.selected = null
  g.fate!.phase = 'pick'
  for (let slot = 0; slot < 3; slot++) {
    assert.ok(fateChoose(g, slot))
    assert.ok(fateReveal(g))
    fateNext(g)
  }
  // 두 사람이 고르면 마지막 한 사람은 남은 묶음을 자동 배정받고 끝난다 (조커 없음 → end)
  fateRole(g, 0)
  fateRole(g, 1)
  assert.equal(g.picks.length, 3, '마지막 사람까지 자동으로 채워진다')
  assert.ok(g.done)
  assert.equal(g.bundles.filter((_, i) => !g.picks.some((p) => p.bundle === i)).length, 0)
})

test('운명의 카드: 조커는 한 명과 교환하거나 그대로 확정한다', () => {
  const build = (): MiniGame => {
    const ms = members(3)
    const g = makeMini([task('t1', 3, 'planning'), task('t2', 3, 'design'), task('t3', 3, 'deck')], ms, 'card')
    fateStart(g, ms)
    g.fate!.deck = [12, 6, 13, 0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11] // m3가 조커
    g.fate!.order = ['m1', 'm2', 'm3']
    g.fate!.draws = []
    g.fate!.selected = null
    g.fate!.phase = 'pick'
    for (let slot = 0; slot < 3; slot++) {
      fateChoose(g, slot)
      fateReveal(g)
      fateNext(g)
    }
    fateRole(g, 0) // m1
    fateRole(g, 1) // m2 → m3 자동 배정, 조커라 swap 단계
    return g
  }
  const keep = build()
  assert.equal(keep.fate!.phase, 'swap')
  const before = keep.picks.map((p) => p.bundle)
  fateSwap(keep, -1) // 그대로 확정
  assert.ok(keep.done)
  assert.deepEqual(keep.picks.map((p) => p.bundle), before, '그대로 확정하면 묶음이 안 바뀐다')

  const swap = build()
  const joker = swap.picks.at(-1)! // m3
  const target = swap.picks[0] // m1
  const [jb, tb] = [joker.bundle, target.bundle]
  fateSwap(swap, 0)
  assert.ok(swap.done)
  assert.equal(joker.bundle, tb)
  assert.equal(target.bundle, jb)
  assert.equal(swap.fate!.swapped, target.member)
})

test('뽑은 결과가 배정에 그대로 들어간다', () => {
  const tasks = [task('t1', 3, 'planning'), task('t2', 4, 'design'), task('t3', 2, 'deck')]
  const ms = members(3)
  const g = makeMini(tasks, ms, 'wheel')
  playAll(g, ms)
  const p = plan(tasks, g)
  const fixed = miniFixed(p, ms)
  assert.ok(fixed, '끝난 게임은 모든 작업의 담당을 돌려준다')
  const r = assignFairly({ people: ms.map(person), tasks, fixed: fixed! })
  for (const pick of g.picks) for (const id of g.bundles[pick.bundle].tasks) assert.equal(r.owner[id], pick.member)
})

test('뽑은 역할은 그 일을 맡고 있는 동안 결과에서도 그 역할로 보인다', () => {
  const tasks = [task('t1', 3, 'planning'), task('t2', 3, 'deck'), task('t3', 3, 'present')]
  const ms = members(3)
  const g = makeMini(tasks, ms, 'tarot')
  playAll(g, ms)
  const p = plan(tasks, g)
  const picked = miniPickedRoles(p)!
  // 각 사람이 뽑은 묶음의 첫 작업 역할이 담긴다
  for (const pick of g.picks) {
    const role = tasks.find((t) => t.id === g.bundles[pick.bundle].tasks[0])!.role
    assert.equal(picked.get(pick.member), role)
  }
})

test('자리에 앉아 id가 바뀌어도 추첨 결과는 그대로 남는다', () => {
  const tasks = [task('t1', 3, 'planning'), task('t2', 3, 'design'), task('t3', 3, 'deck')]
  const ms = members(3)
  const g = makeMini(tasks, ms, 'wheel')
  playAll(g, ms)
  const p = plan(tasks, g)
  const before = miniFixed(p, ms)!['t1'].personId
  // m2가 초대 코드로 들어온 사람의 자리로 바뀐다 (shared.renameIn이 하는 일)
  renameIn(p, 'm2', 'u-abc')
  const ms2 = [members(3)[0], { id: 'u-abc' } as Member, members(3)[2]]
  assert.ok(!miniStale(p, ms2), '자리만 바뀐 것으로는 추첨이 사라지지 않는다')
  const after = miniFixed(p, ms2)
  assert.ok(after, '여전히 배정으로 이어진다')
  // m2가 뽑았던 묶음의 담당은 새 id로 바뀌어 있다
  assert.equal(after!['t1'].personId, before === 'm2' ? 'u-abc' : before)
})

test('차례 순서(order)는 게임에 적혀 모든 기기에서 같고, 자리 교체가 함께 바꾼다', () => {
  const tasks = [task('t1', 3, 'planning'), task('t2', 3, 'design'), task('t3', 3, 'deck')]
  const ms = members(3)
  const g = makeMini(tasks, ms, 'wheel')
  assert.deepEqual(g.order, ['m1', 'm2', 'm3'], '만들 때 팀원 순서를 그대로 적어 둔다 (기기마다 다른 people 순서에 안 흔들린다)')
  // 자리를 이어받으면(renameIn) order의 id도 함께 바뀐다
  const p = plan(tasks, g)
  renameIn(p, 'm2', 'u-x')
  assert.deepEqual(g.order, ['m1', 'u-x', 'm3'], 'order도 새 id로 바뀐다')
  assert.ok(!miniStale(p, [ms[0], { id: 'u-x' } as Member, ms[2]]), '자리 교체는 그대로 맞는다')
})

test('뽑는 중에도 게임 속 사람이 지금 팀과 어긋나면(자리 교체가 아니라 교체) 다시 뽑는다', () => {
  const tasks = [task('t1', 3, 'planning'), task('t2', 3, 'design'), task('t3', 3, 'deck')]
  const ms = members(3)
  const g = makeMini(tasks, ms, 'wheel')
  miniPick(g, 'm1', 0) // 한 명만 뽑은 진행 중 상태 (아직 안 끝남)
  assert.ok(!g.done)
  assert.ok(!miniStale(plan(tasks, g), ms), '그대로면 끝나기 전에도 멀쩡하다')
  // m2가 id가 함께 바뀌지 않은 채 다른 사람(m9)으로 교체된다
  assert.ok(miniStale(plan(tasks, g), [ms[0], { id: 'm9' } as Member, ms[2]]), 'order에 있던 m2가 사라지면 끝나기 전에도 다시 뽑는다')
})

test('두 기기의 게임은 칸마다 섞지 않고 통째로 한쪽만 남긴다 (끝난 것이 이긴다, 두 기기가 같은 것을 고른다)', () => {
  const tasks = [task('t1', 3, 'planning'), task('t2', 3, 'design')]
  const ms = members(2)
  const base = makeMini(tasks, ms, 'card')
  // A: 끝까지 뽑음, B: 아직 진행 중
  const a = makeMini(tasks, ms, 'wheel')
  playAll(a, ms)
  const b = makeMini(tasks, ms, 'wheel')
  miniPick(b, 'm1', 0)
  const left = merge3({ mini: base }, { mini: a }, { mini: b }) as { mini: MiniGame }
  const right = merge3({ mini: base }, { mini: b }, { mini: a }) as { mini: MiniGame }
  assert.ok(left.mini.done, '끝난 쪽(A)이 덜 끝난 쪽(B)에 지지 않는다')
  assert.deepEqual(left.mini, right.mini, '두 기기가 같은 게임을 고른다')
  // 섞이지 않았는지: 합친 묶음이 A의 것과 똑같다
  assert.deepEqual(left.mini.picks, a.picks)
})

test('할 일이나 팀원이 바뀌면 그 추첨은 더 쓸 수 없다', () => {
  const tasks = [task('t1', 3, 'planning'), task('t2', 3, 'design'), task('t3', 3, 'deck')]
  const ms = members(3)
  const g = makeMini(tasks, ms, 'wheel')
  playAll(g, ms)
  assert.ok(!miniStale(plan(tasks, g), ms))
  // 작업 시간이 바뀜
  const changed = [task('t1', 5, 'planning'), task('t2', 3, 'design'), task('t3', 3, 'deck')]
  assert.ok(miniStale(plan(changed, g), ms), '시간이 바뀌면 다시 뽑는다')
  assert.equal(miniFixed(plan(changed, g), ms), null)
  // 팀원이 늘어남
  assert.ok(miniStale(plan(tasks, g), members(4)), '팀원이 바뀌면 다시 뽑는다')
})

test('할 일이 팀원보다 적으면 빈 묶음이 생기고, 작업은 모두 배정된다', () => {
  const tasks = [task('t1', 3, 'planning'), task('t2', 3, 'design')]
  const ms = members(3)
  const g = makeMini(tasks, ms, 'wheel')
  assert.equal(g.bundles.length, 3)
  assert.equal(g.bundles.filter((b) => !b.tasks.length).length, 1, '한 묶음은 빈다')
  playAll(g, ms)
  const fixed = miniFixed(plan(tasks, g), ms)
  assert.ok(fixed)
  assert.equal(Object.keys(fixed!).length, 2, '두 작업 모두 담당이 정해진다')
  // 라벨: 빈 묶음은 '지원'으로
  const labels = astralLabels(plan(tasks, g), g)
  assert.ok(labels.includes('지원'))
})
